import { useCallback, useEffect, useRef, useState } from "react";

import {
  useConfirmation,
  type ConfirmationOptions,
} from "../../../components/ui/confirmationContext";
import {
  describeApiError,
  getApiValidationErrors,
} from "../../../services/api-errors";
import { formatCampusDateTime } from "../../../lib/campusTime";
import { mayHaveBeenSaved } from "../../../services/writeOutcome";
import { formatVehiclePlateInput } from "../../vehicle-plates/vehiclePlate";
import { formatKilometres } from "../mileage-corrections/mileageFormat";
import {
  listOpenInstitutionalUsages,
  registerInstitutionalDeparture,
  registerInstitutionalReturn,
} from "../services/institutionalUsagesService";
import type {
  InstitutionalDepartureInput,
  InstitutionalReturnInput,
  InstitutionalUsageServerErrors,
  InstitutionalVehicleUsage,
} from "../types";

const vehicleName = (usage: InstitutionalVehicleUsage) =>
  usage.plate
    ? formatVehiclePlateInput(usage.plate)
    : (usage.vehicleIdentification ?? `veículo ${usage.vehicleId}`);

/** False when the person left `origin`, where it was, for something else. */
function focusIsFree(origin: Element | null) {
  const { activeElement, body } = document;
  return (
    activeElement === null ||
    activeElement === body ||
    activeElement === origin ||
    activeElement.matches(":disabled")
  );
}

/** One question for every return, worded for what was typed. */
function returnQuestion(
  vehicle: string,
  departureMileage: number,
  returnMileage: number,
): ConfirmationOptions {
  if (returnMileage === departureMileage)
    return {
      cancelLabel: "Corrigir o número",
      confirmLabel: "Sim, não rodou",
      description: `É a mesma quilometragem da saída do ${vehicle}. Confirme só se o veículo não rodou.`,
      title: `O painel ainda mostra ${formatKilometres(returnMileage)}?`,
      tone: "positive",
    };
  if (returnMileage < departureMileage)
    return {
      cancelLabel: "Corrigir o número",
      confirmLabel: "Sim, registrar retorno",
      description: `É menos que na saída do ${vehicle}, registrada com ${formatKilometres(departureMileage)}. Se o painel mostra isso mesmo, registre: o veículo e o motorista ficam livres e o Transporte revisa a quilometragem depois.`,
      title: `O painel mostra ${formatKilometres(returnMileage)}?`,
      tone: "positive",
    };
  return {
    cancelLabel: "Voltar e corrigir",
    confirmLabel: "Confirmar retorno",
    description: `O ${vehicle} rodou ${formatKilometres(returnMileage - departureMileage)}. Saiu com ${formatKilometres(departureMileage)} e volta com ${formatKilometres(returnMileage)}.`,
    title: "Confirmar retorno?",
    tone: "positive",
  };
}

export function useInstitutionalUsageOperations(
  enabled: boolean,
  onMovement?: () => void,
) {
  const confirmAction = useConfirmation();
  const requestId = useRef(0);
  const silentRefreshId = useRef(0);
  const actionInFlight = useRef(false);
  const [usages, setUsages] = useState<InstitutionalVehicleUsage[]>([]);
  const [status, setStatus] = useState<
    "idle" | "loading" | "ready" | "error" | "denied"
  >(enabled ? "loading" : "idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [movementRevision, setMovementRevision] = useState(0);
  const [currentNotice, setCurrentNotice] = useState<{
    message: string;
    returnedUsage?: InstitutionalVehicleUsage;
    takesFocus: boolean;
  } | null>(null);
  const [departureOpen, setDepartureOpen] = useState(false);
  const [returningUsage, setReturningUsage] =
    useState<InstitutionalVehicleUsage | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [formErrorTakesFocus, setFormErrorTakesFocus] = useState(true);
  const [serverErrors, setServerErrors] =
    useState<InstitutionalUsageServerErrors>({});
  const [pendingAction, setPendingAction] = useState<string | null>(null);

  const setNotice = useCallback(
    (message: string | null, returnedUsage?: InstitutionalVehicleUsage) =>
      setCurrentNotice(
        message ? { message, returnedUsage, takesFocus: true } : null,
      ),
    [],
  );

  const load = useCallback(
    async (clearNotice = true, refreshFailureMessage?: string) => {
      if (!enabled) return false;
      const currentRequest = ++requestId.current;
      setStatus("loading");
      setUsages([]);
      setErrorMessage(null);
      if (clearNotice) setNotice(null);
      try {
        const result = await listOpenInstitutionalUsages();
        if (requestId.current !== currentRequest) return false;
        setUsages(result);
        setStatus("ready");
        return true;
      } catch (error) {
        if (requestId.current !== currentRequest) return false;
        const description = describeApiError(error);
        setStatus(description.kind === "access-denied" ? "denied" : "error");
        setErrorMessage(
          description.kind === "access-denied"
            ? description.message
            : (refreshFailureMessage ?? description.message),
        );
        return false;
      }
    },
    [enabled, setNotice],
  );

  useEffect(() => {
    if (!enabled) return;
    const currentRequest = ++requestId.current;
    void listOpenInstitutionalUsages()
      .then((result) => {
        if (requestId.current !== currentRequest) return;
        setUsages(result);
        setStatus("ready");
      })
      .catch((error: unknown) => {
        if (requestId.current !== currentRequest) return;
        const description = describeApiError(error);
        setStatus(description.kind === "access-denied" ? "denied" : "error");
        setErrorMessage(description.message);
      });
    return () => {
      requestId.current += 1;
    };
  }, [enabled]);

  /**
   * Another gatehouse may have registered a departure or a return. The current
   * list stays on screen and usable while the new one is on its way. Returns
   * what the server answered, or null without an answer.
   */
  async function refreshSilently() {
    const currentRefresh = ++silentRefreshId.current;
    const currentRequest = requestId.current;
    try {
      const result = await listOpenInstitutionalUsages();
      if (
        silentRefreshId.current !== currentRefresh ||
        requestId.current !== currentRequest
      )
        return result;
      requestId.current += 1;
      setUsages(result);
      setStatus("ready");
      return result;
    } catch {
      // The caller tells what this means. The server decides on the departure.
      return null;
    }
  }

  function recordMovement() {
    setMovementRevision((revision) => revision + 1);
    onMovement?.();
  }

  /** Found by a consultation that may answer long after the submission. */
  function finishWithFinding(message: string, origin: Element | null) {
    recordMovement();
    setCurrentNotice({ message, takesFocus: focusIsFree(origin) });
  }

  function explainUncertainty(message: string, origin: Element | null) {
    setFormErrorTakesFocus(focusIsFree(origin));
    setFormError(message);
  }

  /** Nothing is sent again: only what the open trips show is told. */
  async function checkDeparture(
    input: InstitutionalDepartureInput,
    origin: Element | null,
  ) {
    const open = await refreshSilently();
    if (!open)
      return explainUncertainty(
        "A saída pode ter sido registrada, mas não foi possível conferir. Verifique a rede antes de tentar de novo.",
        origin,
      );
    const { departureMileage, driverId, vehicleId } = input;
    const registered = open.find(
      (usage) =>
        usage.vehicleId === vehicleId &&
        usage.driverId === driverId &&
        usage.departureMileage === departureMileage,
    );
    if (registered) {
      setDepartureOpen(false);
      return finishWithFinding(
        `A saída de ${vehicleName(registered)} com ${registered.driverName} está registrada, em ${formatCampusDateTime(registered.departureAtUtc)}.`,
        origin,
      );
    }
    const other = open.find(
      (usage) => usage.vehicleId === vehicleId || usage.driverId === driverId,
    );
    explainUncertainty(
      other
        ? `Já existe outra saída em aberto: ${vehicleName(other)} com ${other.driverName}. Confira em “Veículos em uso”.`
        : "Esta saída não consta em “Veículos em uso”. Confira os dados e tente de novo.",
      origin,
    );
  }

  /** `refusal` is what the server said, when it did answer. */
  async function checkReturn(
    usage: InstitutionalVehicleUsage,
    origin: Element | null,
    refusal?: string,
  ) {
    const open = await refreshSilently();
    const vehicle = vehicleName(usage);
    if (open && !open.some((item) => item.id === usage.id)) {
      setReturningUsage(null);
      return finishWithFinding(
        `A viagem de ${vehicle} não está mais em aberto. O retorno já está registrado, por você ou por outra pessoa.`,
        origin,
      );
    }
    setFormError(
      refusal ??
        (open
          ? `A viagem de ${vehicle} continua em aberto. Confira a quilometragem e tente de novo.`
          : `O retorno de ${vehicle} pode ter sido registrado, mas não foi possível conferir. Verifique a rede antes de tentar de novo.`),
    );
  }

  function resetFormMessages() {
    setFormErrorTakesFocus(true);
    setFormError(null);
    setServerErrors({});
  }

  function openDeparture() {
    if (actionInFlight.current) return;
    setNotice(null);
    setErrorMessage(null);
    setReturningUsage(null);
    resetFormMessages();
    setDepartureOpen(true);
    void refreshSilently();
  }

  function closeDeparture() {
    if (actionInFlight.current) return;
    setDepartureOpen(false);
  }

  function openReturn(usage: InstitutionalVehicleUsage) {
    if (actionInFlight.current) return;
    setNotice(null);
    setErrorMessage(null);
    setDepartureOpen(false);
    resetFormMessages();
    setReturningUsage(usage);
  }

  function closeReturn() {
    if (actionInFlight.current) return;
    setReturningUsage(null);
  }

  function markAccessDenied(message: string) {
    requestId.current += 1;
    setUsages([]);
    setStatus("denied");
    setErrorMessage(message);
  }

  async function saveDeparture(input: InstitutionalDepartureInput) {
    if (!departureOpen || actionInFlight.current) return;
    const origin = document.activeElement;
    actionInFlight.current = true;
    setPendingAction("departure");
    setNotice(null);
    setErrorMessage(null);
    resetFormMessages();
    try {
      await registerInstitutionalDeparture(input);
      recordMovement();
      setDepartureOpen(false);
      const refreshed = await load(
        false,
        "A saída foi registrada, mas não foi possível recarregar os veículos em uso. Tente novamente para atualizar a lista; não repita a saída.",
      );
      if (refreshed) setNotice("Saída institucional registrada com sucesso.");
    } catch (error) {
      const description = describeApiError(error);
      if (description.kind === "access-denied") {
        markAccessDenied(description.message);
      } else if (mayHaveBeenSaved(description)) {
        await checkDeparture(input, origin);
      } else {
        const validationErrors = getApiValidationErrors(error);
        setServerErrors(validationErrors);
        setFormError(
          Object.keys(validationErrors).length > 0
            ? "Revise os campos destacados e tente novamente."
            : description.message,
        );
        if (description.kind === "conflict") void refreshSilently();
      }
    } finally {
      actionInFlight.current = false;
      setPendingAction(null);
    }
  }

  async function saveReturn(input: InstitutionalReturnInput) {
    if (!returningUsage || actionInFlight.current) return;
    const origin = document.activeElement;
    actionInFlight.current = true;
    const usage = returningUsage;

    try {
      const vehicleLabel =
        usage.plate ?? usage.vehicleIdentification ?? "veículo";
      // The list may be newer than the trip that opened the form.
      const { departureMileage } =
        usages.find((item) => item.id === usage.id) ?? usage;
      const disputed = input.returnMileage < departureMileage;
      const confirmed = await confirmAction(
        returnQuestion(vehicleLabel, departureMileage, input.returnMileage),
      );
      if (!confirmed) return;

      setPendingAction(`return-${usage.id}`);
      setNotice(null);
      setErrorMessage(null);
      resetFormMessages();
      const completed = await registerInstitutionalReturn(
        usage.id,
        disputed ? { ...input, departureMileageDisputed: true } : input,
      );
      recordMovement();
      setReturningUsage(null);
      const refreshed = await load(
        false,
        "O retorno foi registrado, mas não foi possível recarregar os veículos em uso. Tente novamente para atualizar a lista; não repita o retorno.",
      );
      if (refreshed) {
        setNotice(
          `Retorno de ${vehicleName(usage)} registrado, com ${usage.driverName}. ${
            disputed
              ? "O veículo e o motorista estão livres. O Transporte revisa a quilometragem depois."
              : "A viagem ficou salva no histórico da frota."
          }`,
          completed,
        );
      }
    } catch (error) {
      const description = describeApiError(error);
      if (description.kind === "access-denied") {
        markAccessDenied(description.message);
      } else if (mayHaveBeenSaved(description)) {
        await checkReturn(usage, origin);
      } else if (description.kind === "conflict") {
        await checkReturn(usage, origin, description.message);
      } else {
        const validationErrors = getApiValidationErrors(error);
        setServerErrors(validationErrors);
        setFormError(
          Object.keys(validationErrors).length > 0
            ? "Revise a quilometragem destacada e tente novamente."
            : description.message,
        );
        // An approved correction may have changed the departure of this trip.
        if (validationErrors.returnMileage) void refreshSilently();
      }
    } finally {
      actionInFlight.current = false;
      setPendingAction(null);
    }
  }

  return {
    closeDeparture,
    closeReturn,
    departureOpen,
    errorMessage,
    formError,
    formErrorTakesFocus,
    load,
    movementRevision,
    notice: currentNotice?.message ?? null,
    noticeTakesFocus: currentNotice?.takesFocus ?? true,
    openDeparture,
    openReturn,
    pendingAction,
    refreshSilently,
    /** The trip of the return in the notice: the gatehouse has no history. */
    returnedUsage: currentNotice?.returnedUsage ?? null,
    returningUsage,
    saveDeparture,
    saveReturn,
    serverErrors,
    setNotice,
    status,
    usages,
  };
}
