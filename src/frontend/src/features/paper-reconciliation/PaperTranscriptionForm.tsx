import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { Controller, useForm, useWatch, type Path } from "react-hook-form";
import { Link } from "react-router-dom";

import { ActionFeedback } from "../../components/ui/ActionFeedback";
import { Button } from "../../components/ui/Button";
import { SelectField } from "../../components/ui/SelectField";
import {
  accessEntryFormSchema,
  customEntryOption,
  EntryAdditionalDetails,
  EntryCandidateSearch,
  EntryDriverField,
  EntryObjectiveFieldset,
  EntryPlateField,
  EntryVehicleTypeField,
  generalAccessCategories,
  vehicleTypeOptions,
  type AccessEntryFormValues,
} from "../access-records";
import { generalAccessCategoryOptions } from "../access-records/model/accessCategories";
import { EventAuthorizationSelector } from "../event-authorizations";
import type { EntrySuggestion } from "../person-preregistration/schemas/campusDriverSchemas";
import { formatVehiclePlateInput } from "../vehicle-plates/vehiclePlate";
import type { PaperFailure } from "./paperFailure";
import { PaperIntentFeedback } from "./PaperIntentFeedback";
import {
  emptyPaperLine,
  missingDay,
  nextLineOf,
  nextPaperLine,
  paperLineSchema,
  readObservedTimes,
  reasonOf,
  toPaperLineInput,
  type PaperLineValues,
} from "./paperLine";
import {
  importPaperLine,
  type PaperIncident,
  type PaperLineInput,
  type PaperReceipt,
} from "./paperReconciliationService";
import { PaperLineFields, PaperSheetFields } from "./PaperSheetFields";
import { describePeriod, onlyDayOf, paperInstant } from "./paperTime";
import { usePaperAuthors } from "./usePaperAuthors";
import { usePaperEvents } from "./usePaperEvents";
import { usePaperIntent } from "./usePaperIntent";

const emptyEntry: AccessEntryFormValues = {
  categoryName: generalAccessCategories[0],
  driverName: "",
  eventAuthorizationId: "",
  objective: "",
  objectiveOther: "",
  observation: "",
  plate: "",
  vehicleType: "",
  vehicleTypeOther: "",
};

interface PaperLineDraft {
  entry: AccessEntryFormValues;
  line: PaperLineValues;
  selected: EntrySuggestion | null;
}

const lineFieldOf: Record<string, Path<PaperLineValues>> = {
  incidentId: "incidentId",
  justification: "reason",
  lineNumber: "lineNumber",
  observedEntryAt: "entryTime",
  observedExitAt: "exitTime",
  observedTime: "entryTime",
  paper_exit_before_entry: "entryTime",
  paper_incident_not_found: "incidentId",
  paper_line_already_imported: "lineNumber",
  paper_outside_incident: "entryTime",
  paperAuthorReference: "author",
};
const entryFieldOf: Record<string, Path<AccessEntryFormValues>> = {
  categoryName: "categoryName",
  driverName: "driverName",
  eventAuthorizationId: "eventAuthorizationId",
  objective: "objective",
  observation: "observation",
  plate: "plate",
  vehicleType: "vehicleType",
};
const sheetFields: Path<PaperLineValues>[] = [
  "incidentId",
  "author",
  "reason",
  "reasonOther",
];
const lineFieldIds: Record<Path<PaperLineValues>, string> = {
  author: "paper-author",
  authorIsOther: "paper-author",
  entryDay: "paper-entry-day",
  entryTime: "paper-entry-time",
  exitDay: "paper-exit-day",
  exitTime: "paper-exit-time",
  incidentId: "paper-sheet",
  lineNumber: "paper-line",
  reason: "paper-reason",
  reasonOther: "paper-reason-other",
};

function receiptMessage(
  receipt: PaperReceipt,
  draft: PaperLineDraft,
  exitNotRecorded?: boolean,
) {
  const review =
    receipt.reviewStatus === "Pendente"
      ? "Outra pessoa vai conferir."
      : `Conferência: ${receipt.reviewStatus}.`;
  const exit = draft.line.exitTime.trim()
    ? ""
    : exitNotRecorded
      ? " Saída não anotada: o acesso foi encerrado sem hora."
      : " Sem saída na folha: o acesso ficou em aberto.";
  return `Linha ${draft.line.lineNumber} salva, ${formatVehiclePlateInput(draft.entry.plate)}. ${review}${exit}`;
}

/** The choice that stands for a registered type. */
function typeOption(vehicleType: string | null | undefined) {
  const known = vehicleTypeOptions.find(
    (option) => option !== customEntryOption && option === vehicleType,
  );
  return known ?? (vehicleType ? customEntryOption : "");
}

function startingLine(incidents: PaperIncident[], requested: string | null) {
  const incident =
    incidents.find(({ incidentId }) => incidentId === requested) ??
    (incidents.length === 1 ? incidents[0] : null);
  return incident
    ? {
        ...emptyPaperLine,
        incidentId: incident.incidentId,
        lineNumber: nextLineOf(incident),
      }
    : emptyPaperLine;
}

export function PaperTranscriptionForm({
  incidents,
  onSaved,
  requestedIncidentId,
  userId,
}: {
  incidents: PaperIncident[];
  onSaved: (incidentId: string, line: number) => void;
  requestedIncidentId: string | null;
  userId: number;
}) {
  const intent = usePaperIntent<PaperLineInput, PaperLineDraft, PaperReceipt>({
    action: "line",
    owner: String(userId),
    send: importPaperLine,
  });
  const line = useForm<PaperLineValues>({
    defaultValues:
      intent.draft?.line ?? startingLine(incidents, requestedIncidentId),
    mode: "onBlur",
    reValidateMode: "onChange",
    resolver: zodResolver(paperLineSchema),
  });
  const entry = useForm<AccessEntryFormValues>({
    defaultValues: intent.draft?.entry ?? emptyEntry,
    mode: "onBlur",
    reValidateMode: "onChange",
    resolver: zodResolver(accessEntryFormSchema),
  });
  const authors = usePaperAuthors();
  const [selected, setSelected] = useState<EntrySuggestion | null>(
    intent.draft?.selected ?? null,
  );
  // A recovered line had been compared with the sheet before it was sent.
  const [confirmed, setConfirmed] = useState(Boolean(intent.draft));
  const [confirmedType, setConfirmedType] = useState(
    intent.draft?.selected?.vehicleType ?? "",
  );
  // The line keeps the type of the sheet, so a value from the register says so.
  const [registeredType, setRegisteredType] = useState(
    () => intent.draft?.selected?.vehicleType ?? "",
  );
  const [confirmationError, setConfirmationError] = useState(false);
  const [keptVehicle, setKeptVehicle] = useState(false);
  const [manualCategory, setManualCategory] = useState(Boolean(intent.draft));
  const [sheetOpen, setSheetOpen] = useState(true);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [eventsOpen, setEventsOpen] = useState(false);
  const [saved, setSaved] = useState<{ lines: string[]; message: string }>({
    lines: [],
    message: "",
  });
  /** Remounts the search for the next line. */
  const [generation, setGeneration] = useState(0);
  // Fields cannot take focus while the line is being sent, so it waits.
  const [focusRequest, setFocusRequest] = useState<{
    id: string;
    /** Shown together with the field, such as the receipt above it. */
    startAt?: string;
  } | null>(null);

  const { errors: lineErrors } = line.formState;
  const { errors: entryErrors } = entry.formState;
  const sheet = useWatch({ control: line.control });
  const plate = useWatch({ control: entry.control, name: "plate" });
  const driver = useWatch({ control: entry.control, name: "driverName" });
  const vehicleType = useWatch({ control: entry.control, name: "vehicleType" });
  const vehicleTypeOther = useWatch({
    control: entry.control,
    name: "vehicleTypeOther",
  });
  const currentType =
    vehicleType === customEntryOption
      ? (vehicleTypeOther ?? "").trim()
      : vehicleType;
  const typeFromRegister =
    Boolean(currentType) && currentType === registeredType;
  // The sentence names a type of the register, so it only holds for that type.
  const sheetConfirmed =
    confirmed && (!typeFromRegister || confirmedType === currentType);
  const eventId = useWatch({
    control: entry.control,
    name: "eventAuthorizationId",
  });
  const incident = incidents.find(
    ({ incidentId }) => incidentId === sheet.incidentId,
  );
  const entryInstant = incident
    ? paperInstant(
        onlyDayOf(incident) ?? sheet.entryDay ?? "",
        sheet.entryTime ?? "",
      )
    : null;
  const events = usePaperEvents(entryInstant, eventsOpen);
  const frozen = intent.phase === "uncertain";
  const sending = intent.phase === "sending";

  useEffect(() => {
    if (!focusRequest) return;
    const { id, startAt } = focusRequest;
    const field = document.getElementById(id);
    field?.focus({ preventScroll: startAt !== undefined });
    if (startAt)
      document.getElementById(startAt)?.scrollIntoView({ block: "start" });
  }, [focusRequest]);

  // The first field to fill, unless the person already went somewhere else.
  useEffect(() => {
    const current = document.activeElement;
    if (!current || current.matches("body, h1, main"))
      document
        .getElementById(
          line.getValues("incidentId") ? "paper-author" : "paper-sheet",
        )
        ?.focus();
  }, [line]);

  function setEntry(values: Partial<AccessEntryFormValues>) {
    for (const [field, value] of Object.entries(values)) {
      entry.setValue(field as Path<AccessEntryFormValues>, value);
      entry.clearErrors(field as Path<AccessEntryFormValues>);
    }
  }

  function suggestCategory(affiliation: EntrySuggestion["affiliation"]) {
    if (!manualCategory)
      setEntry({ categoryName: affiliation ?? emptyEntry.categoryName });
  }

  // The register only fills fields. The sheet says who was driving.
  function select(candidate: EntrySuggestion) {
    const type = typeOption(candidate.vehicleType);
    // A type marked by hand was read from the sheet, so the register never replaces it.
    const keepsType = Boolean(currentType) && !typeFromRegister;
    suggestCategory(candidate.affiliation);
    setEntry({
      driverName: candidate.driverName,
      plate: candidate.plate,
      ...(!keepsType && {
        vehicleType: type,
        vehicleTypeOther:
          type === customEntryOption ? (candidate.vehicleType ?? "") : "",
      }),
    });
    setRegisteredType(keepsType ? "" : (candidate.vehicleType ?? ""));
    setSelected(candidate);
    setConfirmed(false);
    setConfirmationError(false);
    setKeptVehicle(false);
  }

  function clearSelection() {
    suggestCategory(null);
    setSelected(null);
    setRegisteredType("");
    setEntry({
      driverName: "",
      plate: "",
      ...(typeFromRegister && { vehicleType: "", vehicleTypeOther: "" }),
    });
    window.requestAnimationFrame(() =>
      document.getElementById("entry-search")?.focus(),
    );
  }

  function dropSelectionAfterEdit(field: "driverName" | "plate") {
    if (field === "plate") setKeptVehicle(false);
    if (!selected) return;
    suggestCategory(null);
    setSelected(null);
    if (field === "driverName") setKeptVehicle(true);
    else {
      setRegisteredType("");
      setEntry({
        driverName: "",
        ...(typeFromRegister && { vehicleType: "", vehicleTypeOther: "" }),
      });
    }
  }

  function reuseSearchText(field: "driverName" | "plate", value: string) {
    entry.setValue(field, value, { shouldValidate: true });
    if (field === "plate" ? driver : plate)
      document.getElementById("categoryName")?.focus();
    else entry.setFocus(field === "plate" ? "driverName" : "plate");
  }

  function goToLineField(field: Path<PaperLineValues>) {
    if (sheetFields.includes(field)) setSheetOpen(true);
    setFocusRequest({ id: lineFieldIds[field] });
  }

  function markLineError(field: Path<PaperLineValues>, message: string) {
    line.setError(field, { message, type: "server" });
    goToLineField(field);
  }

  function markFailure(failure: PaperFailure) {
    setFocusRequest({ id: "paper-save" });
    const objective = entry.getValues("objective");
    const type = entry.getValues("vehicleType");
    for (const [name, message] of Object.entries(failure.fields)) {
      const lineField = lineFieldOf[name];
      const entryField = entryFieldOf[name];
      if (lineField) markLineError(lineField, message);
      else if (entryField) {
        setFocusRequest({ id: entryField });
        if (entryField === "observation") setDetailsOpen(true);
        if (entryField === "eventAuthorizationId") setEventsOpen(true);
        entry.setError(
          entryField === "objective" && objective === customEntryOption
            ? "objectiveOther"
            : entryField === "vehicleType" && type === customEntryOption
              ? "vehicleTypeOther"
              : entryField,
          { message, type: "server" },
        );
      }
    }
    const conflict = lineFieldOf[failure.code ?? ""];
    if (conflict) markLineError(conflict, failure.message);
  }

  /** @param confirmsMissingExit Only counts for the line the server refused. */
  async function save(confirmsMissingExit = false) {
    if (sending) return;
    setSaved((current) => ({ ...current, message: "" }));
    let input = intent.body;
    if (!frozen || !input) {
      const lineValid = await line.trigger(undefined, { shouldFocus: true });
      const entryValid = await entry.trigger(undefined, {
        shouldFocus: lineValid,
      });
      const missing = sheetFields.find(
        (field) => line.getFieldState(field).invalid,
      );
      if (missing) goToLineField(missing);
      else if (incident && !onlyDayOf(incident) && !line.getValues("entryDay"))
        markLineError("entryDay", missingDay);
      else if (
        !line.getValues("authorIsOther") &&
        authors.options.length > 0 &&
        !authors.options.some(({ value }) => value === line.getValues("author"))
      ) {
        markLineError("author", "Escolha um nome da lista ou “Outra pessoa”.");
        return;
      }
      if (!lineValid || !entryValid || !incident) return;
      const times = readObservedTimes(line.getValues(), incident);
      if ("error" in times) {
        markLineError(times.field, times.error);
        return;
      }
      if (selected && !sheetConfirmed) {
        setConfirmationError(true);
        document.getElementById("current-driver-confirmation")?.focus();
        return;
      }
      input = toPaperLineInput(
        paperLineSchema.parse(line.getValues()),
        accessEntryFormSchema.parse(entry.getValues()),
        incident,
        times,
        selected,
      );
      // Something changed after the question, so the server has to ask again.
      if (
        confirmsMissingExit &&
        JSON.stringify(input) === JSON.stringify(intent.body)
      )
        input = { ...input, exitNotRecorded: true };
    }
    const draft = {
      entry: entry.getValues(),
      line: line.getValues(),
      selected,
    };
    const result = await intent.submit(input, draft);
    if (!result) return;
    if ("failure" in result) {
      markFailure(result.failure);
      return;
    }
    onSaved(draft.line.incidentId, Number(draft.line.lineNumber));
    line.reset(nextPaperLine(draft.line));
    entry.reset(emptyEntry);
    setSelected(null);
    setRegisteredType("");
    setKeptVehicle(false);
    setManualCategory(false);
    setSheetOpen(false);
    setDetailsOpen(false);
    setEventsOpen(false);
    setSaved((current) => ({
      lines: [...current.lines, draft.line.lineNumber],
      message: receiptMessage(result.receipt, draft, input.exitNotRecorded),
    }));
    setGeneration((current) => current + 1);
    setFocusRequest({ id: "paper-entry-time", startAt: "paper-saved" });
  }

  const categorySuggested = !manualCategory && Boolean(selected?.affiliation);
  const eventError = entryErrors.eventAuthorizationId?.message;

  return (
    <>
      <div className="scroll-mt-20" id="paper-saved">
        <ActionFeedback
          className="mt-4 font-semibold"
          message={saved.message}
          tone="success"
        />
      </div>
      <form
        aria-label="Digitar linha"
        className="entry-form mt-4 space-y-4"
        noValidate
        onKeyDown={(event) => {
          // A key held down must never save the line or run through the steps.
          if (
            event.key === "Enter" &&
            event.repeat &&
            !(event.target instanceof HTMLTextAreaElement)
          )
            event.preventDefault();
        }}
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <fieldset className="space-y-4" disabled={frozen} inert={sending}>
          <legend className="sr-only">Dados da folha</legend>
          <section
            aria-label="Papel e horários"
            className="space-y-5 rounded-xl border border-line bg-surface p-4 sm:p-6"
          >
            {sheetOpen || !incident ? (
              <PaperSheetFields
                authors={authors}
                errors={lineErrors}
                incidents={incidents}
                onSheetChange={() => {
                  setEntry({ eventAuthorizationId: "" });
                  setSaved({ lines: [], message: "" });
                }}
                register={line.register}
                setValue={line.setValue}
                values={{ ...emptyPaperLine, ...sheet }}
              />
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <div className="min-w-0 flex-1 basis-64 [overflow-wrap:anywhere]">
                  <p className="text-text">
                    <strong>{incident.paperReference}</strong> · Anotada por{" "}
                    {sheet.author} · {reasonOf({ ...emptyPaperLine, ...sheet })}
                  </p>
                  <p className="text-sm text-text-muted">
                    {describePeriod(incident)} · Linhas salvas agora:{" "}
                    {saved.lines.join(", ")}
                  </p>
                </div>
                <Button
                  onClick={() => {
                    setSheetOpen(true);
                    setFocusRequest({ id: "paper-sheet" });
                  }}
                  variant="secondary"
                >
                  Alterar{" "}
                  <span className="sr-only">folha, quem anotou ou motivo</span>
                </Button>
              </div>
            )}
            <div className="border-t border-line pt-5">
              <PaperLineFields
                errors={lineErrors}
                exitTyped={Boolean(sheet.exitTime?.trim())}
                incident={incident}
                onEntryChange={() => {
                  // The authorization was chosen for the time typed before.
                  if (eventId) setEntry({ eventAuthorizationId: "" });
                }}
                register={line.register}
              />
            </div>
          </section>

          <section
            aria-label="Veículo e condutor"
            className="space-y-6 rounded-xl border border-line bg-surface p-4 sm:p-6"
          >
            <EntryCandidateSearch
              autoFocus={false}
              key={generation}
              onClear={clearSelection}
              onReuse={reuseSearchText}
              onSelect={select}
              reusableFields={[
                ...(plate ? [] : (["plate"] as const)),
                ...(driver ? [] : (["driverName"] as const)),
              ]}
              selectedCandidate={selected}
            >
              {selected && (
                <div className="mt-4 grid gap-3 border-t border-line pt-4">
                  <label className="flex items-start gap-3 text-base font-semibold text-text">
                    <input
                      aria-describedby={
                        confirmationError ? "paper-driver-error" : undefined
                      }
                      aria-invalid={confirmationError}
                      aria-required
                      checked={sheetConfirmed}
                      className="mt-0.5 size-5 shrink-0 accent-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
                      id="current-driver-confirmation"
                      onChange={(event) => {
                        setConfirmed(event.target.checked);
                        setConfirmedType(typeFromRegister ? currentType : "");
                        setConfirmationError(false);
                      }}
                      type="checkbox"
                    />
                    <span>
                      {typeFromRegister
                        ? `A folha mostra este condutor e esta placa, e não indica tipo diferente de ${currentType}.`
                        : "A folha mostra este condutor e esta placa."}
                      <span aria-hidden="true" className="text-danger-text">
                        {" "}
                        *
                      </span>
                    </span>
                  </label>
                  {confirmationError && (
                    <p
                      className="text-sm text-danger-text"
                      id="paper-driver-error"
                      role="alert"
                    >
                      Compare com a folha e marque antes de salvar.
                    </p>
                  )}
                  {selected.hasOpenAccess && !sheet.exitTime?.trim() && (
                    <p className="text-sm text-text" role="status">
                      Este veículo já tem um acesso em aberto. Se a folha mostra
                      a saída, preencha acima.
                    </p>
                  )}
                </div>
              )}
            </EntryCandidateSearch>

            <div className="entry-fields">
              <EntryPlateField
                currentPlate={plate}
                error={entryErrors.plate?.message}
                onEdit={() => dropSelectionAfterEdit("plate")}
                register={entry.register}
              >
                {keptVehicle && (
                  <p
                    className="mt-1.5 text-sm font-semibold text-warning-text"
                    role="status"
                  >
                    Você trocou o condutor e a placa foi mantida. Confira na
                    folha.
                  </p>
                )}
              </EntryPlateField>
              <EntryDriverField
                error={entryErrors.driverName?.message}
                onEdit={() => dropSelectionAfterEdit("driverName")}
                register={entry.register}
              />
              <div>
                <label className="field-label" htmlFor="categoryName">
                  Categoria do acesso{" "}
                  <span className="text-danger-text">*</span>
                </label>
                <Controller
                  control={entry.control}
                  name="categoryName"
                  render={({ field }) => (
                    <SelectField
                      aria-describedby={
                        entryErrors.categoryName
                          ? "categoryName-error"
                          : categorySuggested
                            ? "categoryName-origin"
                            : undefined
                      }
                      aria-invalid={Boolean(entryErrors.categoryName)}
                      className="mt-2"
                      id="categoryName"
                      name={field.name}
                      onBlur={field.onBlur}
                      onValueChange={(value) => {
                        setManualCategory(true);
                        field.onChange(value);
                      }}
                      options={generalAccessCategoryOptions}
                      required
                      value={field.value}
                    />
                  )}
                />
                {categorySuggested && (
                  <p
                    className="mt-1.5 text-sm text-text-muted"
                    id="categoryName-origin"
                  >
                    Sugerida pelo pré-cadastro. Altere se a folha mostra outra.
                  </p>
                )}
                {entryErrors.categoryName && (
                  <p
                    className="mt-1.5 text-sm text-danger-text"
                    id="categoryName-error"
                  >
                    {entryErrors.categoryName.message}
                  </p>
                )}
              </div>
              <Controller
                control={entry.control}
                name="objective"
                render={({ field }) => (
                  <EntryObjectiveFieldset
                    clearErrors={entry.clearErrors}
                    errors={entryErrors}
                    fieldRef={field.ref}
                    onBlur={field.onBlur}
                    onEditOther={() => undefined}
                    onSelect={field.onChange}
                    register={entry.register}
                    selectedObjective={field.value}
                  />
                )}
              />
              <EntryVehicleTypeField
                clearErrors={entry.clearErrors}
                control={entry.control}
                errors={entryErrors}
                origin={
                  typeFromRegister
                    ? "Preenchido pelo cadastro. Mude se a folha mostra outro tipo."
                    : undefined
                }
                register={entry.register}
                selectedVehicleType={vehicleType}
                setFocus={entry.setFocus}
              />
            </div>

            <div className="entry-extras">
              <EntryAdditionalDetails
                errors={entryErrors}
                onOpenChange={setDetailsOpen}
                open={detailsOpen}
                register={entry.register}
              />
              <section
                className="entry-extra"
                data-open={eventsOpen || undefined}
              >
                <div className="flex min-h-14 items-center justify-between gap-3">
                  <h2 className="font-semibold text-text">
                    Autorização de evento{" "}
                    <span className="font-normal text-text-muted">
                      {eventId ? "(vinculada)" : "(opcional)"}
                    </span>
                  </h2>
                  <button
                    aria-controls="paper-events"
                    aria-expanded={eventsOpen}
                    className="entry-extra__action"
                    onClick={() => setEventsOpen((open) => !open)}
                    type="button"
                  >
                    {eventsOpen ? "Ocultar" : eventId ? "Alterar" : "Vincular"}{" "}
                    <span className="sr-only">autorização de evento</span>
                  </button>
                </div>
                {eventsOpen && (
                  <div className="pb-4" id="paper-events">
                    {entryInstant ? (
                      <EventAuthorizationSelector
                        errorMessage={events.errorMessage}
                        events={events.events}
                        onRetry={events.retry}
                        onSelect={(event) =>
                          setEntry({
                            eventAuthorizationId: event ? String(event.id) : "",
                          })
                        }
                        selectedId={eventId ? Number(eventId) : null}
                        selectionError={eventError}
                        status={events.status}
                      />
                    ) : (
                      <p className="text-sm text-text">
                        Preencha antes a folha e a hora da entrada.
                      </p>
                    )}
                  </div>
                )}
              </section>
            </div>
          </section>
        </fieldset>

        <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center gap-3 border-t border-line bg-surface px-4 py-3 sm:mx-0 sm:rounded-xl sm:border sm:px-6 sm:py-4">
          <PaperIntentFeedback
            failure={intent.failure}
            recovered={intent.recovered}
          />
          <Button
            className="ui-button--large w-full sm:w-auto"
            disabled={sending}
            id="paper-save"
            type="submit"
          >
            {sending
              ? "Salvando…"
              : frozen
                ? "Tentar de novo"
                : "Salvar e ir para a próxima linha"}
          </Button>
          {intent.failure?.code === "paper_exit_not_recorded" && (
            <Button
              className="ui-button--large w-full sm:w-auto"
              onClick={() => void save(true)}
              variant="secondary"
            >
              Salvar sem hora de saída
            </Button>
          )}
        </div>
      </form>
      <Link
        className="mt-3 inline-flex min-h-11 items-center font-semibold text-text underline underline-offset-4"
        to="/contingencia/transcricoes"
      >
        Ver registros digitados
      </Link>
    </>
  );
}
