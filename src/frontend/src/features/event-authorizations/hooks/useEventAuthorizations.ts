import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { useConfirmation } from "../../../components/ui/confirmationContext";
import {
  campusInstant,
  campusToday,
  parseCampusTime,
} from "../../../lib/campusTime";
import { plainText } from "../../../lib/plainText";
import {
  describeApiError,
  getApiValidationErrors,
} from "../../../services/api-errors";
import { returnFocus } from "../../../lib/focus";
import {
  createRequestKeys,
  wasSavedWithOtherData,
} from "../../../services/requestKey";
import {
  checkAfterWrite,
  type EnsureWanted,
  mayHaveBeenSaved,
  withinCheckLimit,
} from "../../../services/writeOutcome";
import {
  cancelEventAuthorization,
  createEventAuthorization,
  searchEventAuthorizations,
  updateEventAuthorization,
} from "../services/eventAuthorizationsService";
import type {
  EventAuthorization,
  EventAuthorizationFilters,
  EventAuthorizationInput,
  EventAuthorizationPage,
  EventAuthorizationServerErrors,
} from "../types";

export type EventAuthorizationRequestStatus =
  "loading" | "ready" | "error" | "denied";

function initialFilters(): EventAuthorizationFilters {
  return {
    active: "true",
    fromUtc: `${campusToday()}T00:00`,
    name: "",
    page: 1,
    pageSize: 10,
    toUtc: `${campusToday(30)}T23:59`,
  };
}

function asRequestFilters(
  filters: EventAuthorizationFilters,
): EventAuthorizationFilters {
  return {
    ...filters,
    fromUtc: filters.fromUtc ? campusInstant(filters.fromUtc) : "",
    toUtc: filters.toUtc ? campusInstant(filters.toUtc) : "",
  };
}

function hasValidPeriod(filters: EventAuthorizationFilters) {
  const from = parseCampusTime(filters.fromUtc);
  const to = parseCampusTime(filters.toUtc);
  return (
    Number.isFinite(from) &&
    Number.isFinite(to) &&
    from < to &&
    to - from <= 366 * 24 * 60 * 60 * 1000
  );
}

const halfPeriod = 183 * 24 * 60 * 60 * 1000;

/**
 * Any status, in the year around `startsAtUtc`. Undefined when it is not there.
 * Another edit may have changed the name or the dates, so `name` is optional.
 */
async function findEvent(
  ensureWanted: EnsureWanted,
  startsAtUtc: string,
  matches: (event: EventAuthorization) => boolean,
  name = "",
) {
  const reference = Date.parse(startsAtUtc);
  let found: EventAuthorization | undefined;
  let lastPage = 1;
  for (let page = 1; !found && page <= lastPage; page += 1) {
    ensureWanted();
    const result = await searchEventAuthorizations({
      active: "all",
      fromUtc: new Date(reference - halfPeriod).toISOString(),
      name,
      page,
      pageSize: 100,
      toUtc: new Date(reference + halfPeriod).toISOString(),
    });
    lastPage = result.totalPages;
    found = result.items.find(matches);
  }
  return found;
}

/** The server may change the case and the order of what was typed. */
function hasSameData(
  event: EventAuthorization,
  input: EventAuthorizationInput,
) {
  const describe = ({
    area,
    endsAtUtc,
    name,
    notes,
    overnightAllowed,
    parkingLocation,
    responsible,
    responsibleEmail,
    responsiblePhone,
    startsAtUtc,
    vehicleRules,
  }: EventAuthorization | EventAuthorizationInput) =>
    JSON.stringify([
      [area, name, notes, responsible, responsibleEmail].map(plainText),
      [startsAtUtc, endsAtUtc].map((date) => Date.parse(date)),
      overnightAllowed,
      parkingLocation,
      responsiblePhone,
      vehicleRules
        .map(({ plate, quantity, vehicleType }) =>
          [plainText(plate), quantity, plainText(vehicleType)].join("|"),
        )
        .sort(),
    ]);
  return describe(event) === describe(input);
}

export function useEventAuthorizations() {
  const confirmAction = useConfirmation();
  const [firstFilters] = useState(initialFilters);
  const requestId = useRef(0);
  const [draft, setDraft] = useState<EventAuthorizationFilters>(firstFilters);
  const [applied, setApplied] =
    useState<EventAuthorizationFilters>(firstFilters);
  const [page, setPage] = useState<EventAuthorizationPage | null>(null);
  const [status, setStatus] =
    useState<EventAuthorizationRequestStatus>("loading");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [filterError, setFilterError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<EventAuthorization | null>(
    null,
  );
  const [formOpen, setFormOpen] = useState(false);
  /** Changes when the form must start again from a newly loaded version. */
  const [formRevision, setFormRevision] = useState(0);
  const [formError, setFormError] = useState<string | null>(null);
  const [serverErrors, setServerErrors] =
    useState<EventAuthorizationServerErrors>({});
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [requestKeys] = useState(createRequestKeys);

  const loadEvents = useCallback(
    async (
      filters: EventAuthorizationFilters,
      clearNotice = true,
      refreshFailureMessage?: string,
    ) => {
      const currentRequest = ++requestId.current;
      setStatus("loading");
      setPage(null);
      setErrorMessage(null);
      if (clearNotice) setNotice(null);
      try {
        const read = () => searchEventAuthorizations(asRequestFilters(filters));
        // After a write, the buttons stay locked until this read ends.
        const result = await (refreshFailureMessage
          ? withinCheckLimit(read)
          : read());
        if (requestId.current !== currentRequest) return false;
        setPage(result);
        setStatus("ready");
        return true;
      } catch (error) {
        if (requestId.current !== currentRequest) return false;
        const description = describeApiError(error);
        setPage(null);
        setStatus(description.kind === "access-denied" ? "denied" : "error");
        setErrorMessage(
          description.kind === "access-denied"
            ? description.message
            : (refreshFailureMessage ?? description.message),
        );
        return false;
      }
    },
    [],
  );

  useEffect(() => {
    const currentRequest = ++requestId.current;
    void searchEventAuthorizations(asRequestFilters(firstFilters))
      .then((result) => {
        if (requestId.current !== currentRequest) return;
        setPage(result);
        setStatus("ready");
      })
      .catch((error: unknown) => {
        if (requestId.current !== currentRequest) return;
        const description = describeApiError(error);
        setPage(null);
        setStatus(description.kind === "access-denied" ? "denied" : "error");
        setErrorMessage(description.message);
      });
    return () => {
      requestId.current += 1;
    };
  }, [firstFilters]);

  function applyFilters() {
    if (!hasValidPeriod(draft)) {
      setFilterError(
        "O período deve ter início anterior ao fim e possuir no máximo 366 dias.",
      );
      return;
    }
    const next = { ...draft, page: 1 };
    setFilterError(null);
    setDraft(next);
    setApplied(next);
    void loadEvents(next);
  }

  function clearFilters() {
    const next = initialFilters();
    setFilterError(null);
    setDraft(next);
    setApplied(next);
    void loadEvents(next);
  }

  function openForm(event: EventAuthorization | null = null) {
    if (pendingAction) return;
    setNotice(null);
    setErrorMessage(null);
    setFormError(null);
    setServerErrors({});
    requestKeys.startOver();
    setSelectedEvent(event);
    setFormOpen(true);
  }

  function closeForm() {
    if (pendingAction) return;
    setFormOpen(false);
    setSelectedEvent(null);
  }

  /** Nothing is sent again: only what a new consultation shows is told. */
  async function checkSave(
    input: EventAuthorizationInput,
    opened: EventAuthorization | null,
  ) {
    // Absent, the event is undefined. Null means that nobody could tell.
    const findOpened = async (
      { id, startsAtUtc }: EventAuthorization,
      ensureWanted: EnsureWanted,
    ) => {
      const isOpened = (event: EventAuthorization) => event.id === id;
      const distance = Date.parse(input.startsAtUtc) - Date.parse(startsAtUtc);
      // It is at the new date if it was saved, and at the old one if it was not.
      return (
        (await findEvent(ensureWanted, input.startsAtUtc, isOpened)) ??
        (Math.abs(distance) < halfPeriod
          ? undefined
          : findEvent(ensureWanted, startsAtUtc, isOpened))
      );
    };
    const found = await checkAfterWrite((ensureWanted) =>
      opened
        ? findOpened(opened, ensureWanted)
        : findEvent(
            ensureWanted,
            input.startsAtUtc,
            (event) => event.active && hasSameData(event, input),
            input.name,
          ),
    );
    const version = (event: EventAuthorization) =>
      event.updatedAtUtc ?? event.createdAtUtc;
    const changed =
      Boolean(opened && found) && version(found!) !== version(opened!);

    if (found && (!opened || (changed && hasSameData(found, input)))) {
      if (!opened) requestKeys.forgetSaved(input);
      setFormOpen(false);
      setSelectedEvent(null);
      const message = opened
        ? `As alterações da autorização “${input.name}” estão salvas.`
        : `A autorização “${input.name}” já está cadastrada. Não cadastre de novo.`;
      if (await loadEvents(applied, false, message)) setNotice(message);
      return;
    }

    const message = opened
      ? found === null
        ? "A alteração pode ter sido salva, mas não foi possível conferir. Verifique a rede antes de salvar de novo."
        : !found
          ? "Não foi possível localizar esta autorização. Feche o formulário e consulte o evento novamente."
          : changed
            ? "Esta autorização mudou depois que você abriu o formulário, e não é o que você digitou. Carregue a versão atual para conferir."
            : "A alteração não foi salva. Confira os dados e salve de novo."
      : found === null
        ? "A autorização pode ter sido criada, mas não foi possível conferir. Verifique a rede e crie de novo: não haverá duas."
        : "A autorização ainda não consta no sistema, mas pode demorar a aparecer. Crie de novo para confirmar: não haverá duas.";
    refuseEvent(message, changed ? "version" : "event");
  }

  /** About the whole event, so the message itself receives the focus. */
  function refuseEvent(message: string, cause: "event" | "version" = "event") {
    setServerErrors({ [cause]: message });
    setFormError(message);
  }

  async function saveEvent(input: EventAuthorizationInput) {
    if (!formOpen || pendingAction) return;
    const eventBeingEdited = selectedEvent;
    setPendingAction(
      eventBeingEdited ? `update-${eventBeingEdited.id}` : "create",
    );
    setNotice(null);
    setErrorMessage(null);
    setFormError(null);
    setServerErrors({});
    try {
      if (eventBeingEdited)
        await updateEventAuthorization(eventBeingEdited.id, input);
      else {
        const created = await requestKeys.send(input, createEventAuthorization);
        const edited = created.existedBefore && !hasSameData(created, input);
        if (!created.active || edited) {
          refuseEvent(
            created.active
              ? `A autorização “${input.name}” já existia e foi alterada depois. Nada novo foi criado. Procure na lista e confira. Se este for outro evento, crie de novo.`
              : `A autorização “${input.name}” já tinha sido criada e depois foi cancelada. Nada novo foi criado. Se ainda precisar dela, crie de novo.`,
          );
          void loadEvents(applied);
          return;
        }
      }
      setFormOpen(false);
      setSelectedEvent(null);
      const successMessage = eventBeingEdited
        ? "Autorização atualizada com sucesso."
        : "Autorização criada com sucesso.";
      const refreshFailureMessage = eventBeingEdited
        ? "A autorização foi atualizada, mas não foi possível recarregar a lista. Tente novamente para atualizar a consulta; não repita a alteração."
        : "A autorização foi criada, mas não foi possível recarregar a lista. Tente novamente para atualizar a consulta; não repita o cadastro.";
      const refreshed = await loadEvents(applied, false, refreshFailureMessage);
      if (refreshed) setNotice(successMessage);
    } catch (error) {
      const description = describeApiError(error);
      const validationErrors = getApiValidationErrors(error);
      if (description.kind === "access-denied") {
        setStatus("denied");
        setErrorMessage(description.message);
      } else if (mayHaveBeenSaved(description)) {
        await checkSave(input, eventBeingEdited);
      } else if (wasSavedWithOtherData(error)) {
        refuseEvent(
          "O envio anterior foi salvo, com os dados de antes da alteração. Procure a autorização na lista e edite. Se este for outro evento, crie de novo.",
        );
        void loadEvents(applied);
      } else {
        setServerErrors(validationErrors);
        setFormError(
          validationErrors.version ??
            validationErrors.event ??
            (Object.keys(validationErrors).length > 0
              ? "Revise os campos destacados e tente novamente."
              : description.message),
        );
      }
    } finally {
      setPendingAction(null);
    }
  }

  /** Replaces what was typed, so it only runs when the person asks for it. */
  async function reloadSelectedEvent() {
    if (!selectedEvent || pendingAction) return;
    setPendingAction(`reload-${selectedEvent.id}`);
    setFormError(null);
    try {
      const current = await withinCheckLimit((ensureWanted) =>
        findEvent(
          ensureWanted,
          selectedEvent.startsAtUtc,
          (item) => item.id === selectedEvent.id,
        ),
      );
      if (!current) {
        setFormError(
          "Não foi possível localizar a versão atual. Feche o formulário e consulte o evento novamente.",
        );
        return;
      }
      setServerErrors({});
      setSelectedEvent(current);
      setFormRevision((revision) => revision + 1);
      if (!current.active)
        setFormError(
          "Esta autorização foi cancelada e não pode mais ser alterada.",
        );
      void loadEvents(applied);
    } catch (error) {
      setFormError(describeApiError(error).message);
    } finally {
      setPendingAction(null);
    }
  }

  async function checkCancellation(
    { id, name, startsAtUtc }: EventAuthorization,
    trigger: Element | null,
  ) {
    const found = await checkAfterWrite((ensureWanted) =>
      findEvent(ensureWanted, startsAtUtc, (item) => item.id === id),
    );
    if (found && !found.active) {
      const message = `A autorização “${name}” já está cancelada, por você ou por outra pessoa.`;
      if (await loadEvents(applied, false, message)) setNotice(message);
      return;
    }
    setErrorMessage(
      found
        ? `A autorização “${name}” continua ativa. Tente cancelar de novo.`
        : `A autorização “${name}” pode ter sido cancelada, mas não foi possível conferir. Verifique a rede e consulte a lista antes de tentar de novo.`,
    );
    flushSync(() => setPendingAction(null));
    returnFocus(trigger);
  }

  async function cancelAuthorization(event: EventAuthorization) {
    if (pendingAction) return;
    const trigger = document.activeElement;
    const confirmed = await confirmAction({
      confirmLabel: "Cancelar autorização",
      description: `A autorização “${event.name}” deixará de aceitar novas entradas. O histórico será preservado.`,
      title: "Cancelar autorização?",
      tone: "danger",
    });
    if (!confirmed) return;
    setPendingAction(`cancel-${event.id}`);
    setNotice(null);
    setErrorMessage(null);
    try {
      await cancelEventAuthorization(event.id);
      const refreshed = await loadEvents(
        applied,
        false,
        `A autorização “${event.name}” foi cancelada, mas não foi possível recarregar a lista. Tente novamente para atualizar a consulta; não repita o cancelamento.`,
      );
      if (refreshed)
        setNotice(`Autorização “${event.name}” cancelada com sucesso.`);
    } catch (error) {
      const description = describeApiError(error);
      if (description.kind === "access-denied") setStatus("denied");
      if (mayHaveBeenSaved(description))
        await checkCancellation(event, trigger);
      else setErrorMessage(description.message);
    } finally {
      setPendingAction(null);
    }
  }

  function goToPage(nextPage: number) {
    const next = { ...applied, page: nextPage };
    setApplied(next);
    setDraft((current) => ({ ...current, page: nextPage }));
    void loadEvents(next);
  }

  function retry() {
    void loadEvents(applied);
  }

  function updateDraft(next: EventAuthorizationFilters) {
    setFilterError(null);
    setDraft(next);
  }

  return {
    applyFilters,
    cancelAuthorization,
    clearFilters,
    closeForm,
    draft,
    errorMessage,
    filterError,
    formError,
    formOpen,
    formRevision,
    goToPage,
    notice,
    openForm,
    page,
    pendingAction,
    reloadSelectedEvent,
    retry,
    saveEvent,
    selectedEvent,
    serverErrors,
    setDraft: updateDraft,
    setNotice,
    status,
  };
}
