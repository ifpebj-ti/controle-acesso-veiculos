import { useCallback, useEffect, useRef, useState } from "react";
import { focusIsFree } from "../../../lib/focus";
import { plainText } from "../../../lib/plainText";
import {
  describeApiError,
  getApiValidationErrors,
} from "../../../services/api-errors";
import {
  createRequestKeys,
  wasSavedWithOtherData,
} from "../../../services/requestKey";
import { checkAfterWrite } from "../../../services/writeOutcome";
import { normalizeVehiclePlate } from "../../vehicle-plates/vehiclePlate";
import type {
  AddCampusVehicleInput,
  CampusDriver,
  CampusDriverPage,
  CampusDriverSearch,
  RegisterCampusDriverInput,
} from "../schemas/campusDriverSchemas";
import {
  addCampusDriverVehicle,
  CampusDriversContractError,
  deactivateCampusDriver,
  registerCampusDriver,
  searchCampusDrivers,
} from "../services/campusDriversService";

const initialFilters: CampusDriverSearch = {
  query: "",
  page: 1,
  pageSize: 25,
  includeInactive: false,
};
type Status = "loading" | "ready" | "error" | "denied";
const samePlate = (first: string, second: string) =>
  normalizeVehiclePlate(first) === normalizeVehiclePlate(second);
/** The key found a registration that is no longer valid. */
class InactiveRegistrationError extends Error {}
/** Refused before the server looked for an earlier attempt. */
const inconclusive = [401, 403, 429];
const formFields = [
  "name",
  "affiliation",
  "birthDate",
  "birthDateConfirmed",
  "plate",
  "vehicleType",
];

export function useCampusDriverRegistry(scope: string) {
  const [filters, setFilters] = useState(initialFilters);
  const [result, setResult] = useState<CampusDriverPage | null>(null);
  const [status, setStatus] = useState<Status>("loading");
  const [readError, setReadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [possibleDuplicate, setPossibleDuplicate] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  /** Frozen with the form, so that a new attempt is the same request. */
  const [unanswered, setUnanswered] =
    useState<RegisterCampusDriverInput | null>(null);
  /** A late result must not take the cursor from who is already typing. */
  const [keepFocus, setKeepFocus] = useState(false);
  /** Why the server refused a new attempt, for when the form is closed. */
  const [retryRefusal, setRetryRefusal] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [revision, setRevision] = useState(0);
  const readSequence = useRef(0),
    mutationSequence = useRef(0),
    sending = useRef(false),
    requestKeys = useRef(createRequestKeys());

  const [activeScope, setActiveScope] = useState(scope);
  const lifetime = useRef<() => boolean>(() => true);
  if (activeScope !== scope) {
    setActiveScope(scope);
    setFilters(initialFilters);
    setResult(null);
    setStatus("loading");
    setReadError(null);
    setNotice(null);
    setMutationError(null);
    setFieldErrors({});
    setPossibleDuplicate(false);
    setUncertain(false);
    setUnanswered(null);
    setRetryRefusal(null);
    setPending(false);
  }
  useEffect(() => {
    let active = true;
    lifetime.current = () => active;
    sending.current = false;
    requestKeys.current = createRequestKeys();
    mutationSequence.current++;
    return () => {
      active = false;
    };
  }, [scope]);

  useEffect(() => {
    const sequence = ++readSequence.current,
      controller = new AbortController();
    void searchCampusDrivers(filters, controller.signal)
      .then((page) => {
        if (controller.signal.aborted || sequence !== readSequence.current)
          return;
        const lastPage = Math.max(
          1,
          Math.ceil(page.totalCount / page.pageSize),
        );
        if (filters.page > lastPage) {
          setFilters((current) => ({ ...current, page: lastPage }));
          return;
        }
        setResult(page);
        setStatus("ready");
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || sequence !== readSequence.current)
          return;
        const description = describeApiError(error);
        setStatus(description.kind === "access-denied" ? "denied" : "error");
        setReadError(
          error instanceof CampusDriversContractError
            ? "A resposta do cadastro é incompatível. Tente consultar novamente."
            : description.message,
        );
      });
    return () => controller.abort();
  }, [filters, revision, scope]);

  const refresh = useCallback(() => {
    setStatus("loading");
    setReadError(null);
    setResult(null);
    setRevision((value) => value + 1);
  }, []);
  function clearFormErrors() {
    setFieldErrors({});
    setPossibleDuplicate(false);
    setMutationError(null);
    setRetryRefusal(null);
  }
  /** What was typed has personal data and is not kept without a reason. */
  function endDoubt() {
    setUncertain(false);
    setUnanswered(null);
  }
  /**
   * `outcome` tells how to find what was sent. Only its presence is a proof:
   * the absence leaves the result uncertain and the sending locked. So does a
   * presence that may be of somebody else, when it is not `conclusive`.
   * Only a registration has a key, so only `repeatable` can be sent again.
   */
  async function execute(
    operation: () => Promise<unknown>,
    success: string,
    outcome: {
      conclusive: boolean;
      found: string;
      matches: (items: CampusDriver[]) => boolean;
      query: string;
      repeatable?: RegisterCampusDriverInput;
    },
    repeating = false,
  ) {
    if (sending.current || uncertain !== repeating) return false;
    sending.current = true;
    setPending(true);
    setMutationError(null);
    setRetryRefusal(null);
    setNotice(null);
    setFieldErrors({});
    setPossibleDuplicate(false);
    const sequence = ++mutationSequence.current;
    const isActive = lifetime.current;
    try {
      await operation();
      if (!isActive() || sequence !== mutationSequence.current) return false;
      endDoubt();
      setNotice(success);
      refresh();
      return true;
    } catch (error) {
      if (!isActive() || sequence !== mutationSequence.current) return false;
      const description = describeApiError(error),
        errors = getApiValidationErrors(error);
      const duplicate =
        description.status === 409 &&
        typeof errors.possibleDuplicate === "string";
      setPossibleDuplicate(duplicate);
      const vehicleConflict =
        description.status === 409 ? errors.vehicle : undefined;
      setFieldErrors({
        ...Object.fromEntries(
          Object.entries(errors).filter(([field]) =>
            formFields.includes(field),
          ),
        ),
        // The text names the stored type or says why the plate is refused.
        ...(vehicleConflict && {
          [/\btipo\b/i.test(vehicleConflict) ? "vehicleType" : "plate"]:
            vehicleConflict,
        }),
      });
      const savedBefore = wasSavedWithOtherData(error);
      const inactive = error instanceof InactiveRegistrationError;
      const stillUnknown =
        repeating && inconclusive.includes(description.status ?? 0);
      const certainRejection =
        [400, 401, 403, 404, 422, 429].includes(description.status ?? 0) ||
        duplicate ||
        savedBefore ||
        inactive ||
        Boolean(vehicleConflict);
      setKeepFocus(!focusIsFree());
      if (repeating && certainRejection && !stillUnknown) {
        endDoubt();
        // These two have their own message, which says that something was saved.
        if (!savedBefore && !inactive)
          setRetryRefusal(Object.values(errors)[0] ?? null);
      }
      if (!certainRejection) {
        const page = await checkAfterWrite(() =>
          searchCampusDrivers({
            includeInactive: true,
            page: 1,
            pageSize: 100,
            query: outcome.query,
          }),
        );
        if (!isActive() || sequence !== mutationSequence.current) return false;
        setKeepFocus(!focusIsFree());
        const found = Boolean(page && outcome.matches(page.items));
        if (found && outcome.conclusive) {
          setNotice(outcome.found);
          refresh();
          return true;
        }
        setUncertain(true);
        setUnanswered(outcome.repeatable ?? null);
        setMutationError(
          found
            ? outcome.found
            : outcome.repeatable
              ? "Não foi possível confirmar se o pré-cadastro foi gravado. Tente de novo: nada será gravado duas vezes."
              : error instanceof CampusDriversContractError
                ? "A resposta do envio é incompatível; o resultado não foi confirmado. Não envie novamente. Consulte os cadastros para conferir."
                : "Não foi possível confirmar o resultado do envio. Cancelamento ou perda de resposta não significam que ele foi desfeito. Não repita; consulte os cadastros para conferir.",
        );
      } else if (inactive || savedBefore) {
        setMutationError(
          inactive
            ? "Este pré-cadastro já tinha sido gravado e depois foi desativado. Nada novo foi gravado. Antes de enviar de novo, confira por que ele foi desativado: esta tela não reativa um pré-cadastro, e o sistema vai apontar este cadastro anterior."
            : "O envio anterior foi salvo, com os dados de antes da alteração. Confira esse cadastro na lista. Se você enviar de novo com o mesmo nome e nascimento, o sistema vai apontar o cadastro anterior.",
        );
        refresh();
      } else if (duplicate) {
        setMutationError(
          "Há um possível homônimo. Confira o cadastro existente antes de confirmar que esta é outra pessoa.",
        );
      } else if (vehicleConflict) {
        setMutationError("Confira o campo destacado e tente novamente.");
      } else {
        setMutationError(description.message);
        if (description.kind === "access-denied") setStatus("denied");
      }
      return false;
    } finally {
      if (isActive() && sequence === mutationSequence.current) {
        sending.current = false;
        setPending(false);
      }
    }
  }
  function register(input: RegisterCampusDriverInput, repeating = false) {
    return execute(
      async () => {
        const saved = await requestKeys.current.send(
          input,
          registerCampusDriver,
        );
        if (!saved.active) throw new InactiveRegistrationError();
      },
      "Condutor pré-cadastrado. A entrada ainda precisa ser registrada pela portaria.",
      {
        // The list has no birth date to tell two people apart.
        conclusive: false,
        found: `Há um pré-cadastro de ${input.name} com a placa ${input.plate}. Para saber se é a mesma pessoa, tente de novo: nada será gravado duas vezes.`,
        matches: (items) =>
          items.some(
            (item) =>
              item.active &&
              samePlate(item.plate, input.plate) &&
              plainText(item.name) === plainText(input.name),
          ),
        query: input.plate,
        repeatable: input,
      },
      repeating,
    );
  }
  /** Consults the same page again and keeps it on screen meanwhile. */
  async function readVehicleType(vehicleId: number) {
    const sequence = ++readSequence.current;
    const page = await searchCampusDrivers(filters);
    if (sequence === readSequence.current) setResult(page);
    const item = page.items.find((entry) => entry.vehicleId === vehicleId);
    return item ? { vehicleType: item.vehicleType } : null;
  }
  /** One vehicle may be linked to more than one person. */
  function applyVehicleType(vehicleId: number, vehicleType: string) {
    setResult(
      (current) =>
        current && {
          ...current,
          items: current.items.map((item) =>
            item.vehicleId === vehicleId ? { ...item, vehicleType } : item,
          ),
        },
    );
  }
  return {
    applyVehicleType,
    readVehicleType,
    filters,
    result,
    status,
    readError,
    notice,
    mutationError,
    fieldErrors,
    possibleDuplicate,
    uncertain,
    pending,
    keepFocus,
    retryRefusal,
    refresh,
    clearFormErrors,
    search: (query: string, includeInactive: boolean) => {
      setStatus("loading");
      setReadError(null);
      setResult(null);
      setFilters({ ...initialFilters, query: query.trim(), includeInactive });
    },
    goToPage: (page: number) => {
      setStatus("loading");
      setReadError(null);
      setResult(null);
      setFilters((current) => ({ ...current, page }));
    },
    register: (input: RegisterCampusDriverInput) => register(input),
    /** Sends the unanswered registration again, with the same key and values. */
    retryRegistration: unanswered
      ? () => register(unanswered, true)
      : undefined,
    startRegistration: () => {
      clearFormErrors();
      requestKeys.current.startOver();
    },
    addVehicle: (personId: number, input: AddCampusVehicleInput) =>
      execute(
        () => addCampusDriverVehicle(personId, input),
        "Veículo vinculado à pessoa existente.",
        {
          conclusive: true,
          found: `O veículo ${input.plate} já está vinculado a esta pessoa. Não envie de novo.`,
          matches: (items) =>
            items.some(
              (item) =>
                item.active &&
                item.personId === personId &&
                samePlate(item.plate, input.plate),
            ),
          query: input.plate,
        },
      ),
    deactivate: (personId: number) => {
      const name =
        result?.items.find((item) => item.personId === personId)?.name ?? "";
      return execute(
        () => deactivateCampusDriver(personId),
        "Pré-cadastro desativado. Os registros históricos foram preservados.",
        {
          conclusive: true,
          found: `O pré-cadastro de ${name} já está desativado, por você ou por outra pessoa.`,
          matches: (items) => {
            const own = items.filter((item) => item.personId === personId);
            return own.length > 0 && own.every((item) => !item.active);
          },
          // The longest text that the search field accepts.
          query: name.slice(0, 80),
        },
      );
    },
  };
}
