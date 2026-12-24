import { generalAccessCategoryOptions } from "../features/access-records/model/accessCategories";
import { isEntrySuggestionCurrent } from "../features/person-preregistration/model/entrySuggestionExpiry";
import { useAuthenticatedSession } from "../features/authentication";
import type { EntrySuggestion as AccessEntryCandidate } from "../features/person-preregistration/schemas/campusDriverSchemas";
import { useInstitutionalDay } from "../features/person-preregistration/model/institutionalDay";
import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { Link, useNavigate } from "react-router-dom";

import { Button } from "../components/ui/Button";
import { ActionFeedback } from "../components/ui/ActionFeedback";
import { Icon } from "../components/ui/Icon";
import { PageHeader } from "../components/ui/PageHeader";
import { SectionPanel } from "../components/ui/SectionPanel";
import { SelectField } from "../components/ui/SelectField";
import { TextField } from "../components/ui/TextField";
import {
  accessEntryFormSchema,
  customEntryOption,
  EntryAdditionalDetails,
  EntryCandidateSearch,
  EntryObjectiveFieldset,
  EntryVehicleTypeField,
  generalAccessCategories,
  registerAccessEntry,
  quickAccessObjectives,
  type AccessEntryFormValues,
  type RegisterAccessEntryInput,
  vehicleTypeOptions,
} from "../features/access-records";
import {
  EventAuthorizationSelector,
  useCurrentEventAuthorizations,
  type EventAuthorization,
} from "../features/event-authorizations";
import {
  formatVehiclePlateInput,
  normalizeVehiclePlate,
  vehiclePlateFormatHint,
} from "../features/vehicle-plates/vehiclePlate";
import {
  describeApiError,
  getApiValidationErrors,
} from "../services/api-errors";

const fieldNames: Record<string, keyof AccessEntryFormValues> = {
  eventAuthorizationId: "eventAuthorizationId",
  plate: "plate",
  driverName: "driverName",
  categoryName: "categoryName",
  observation: "observation",
};

const defaultValues: AccessEntryFormValues = {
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

type SubmitIntent = "continue" | "review";

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p className="mt-1.5 text-sm text-danger-text" id={id}>
      {message}
    </p>
  );
}

export function NewAccessPage() {
  const { user } = useAuthenticatedSession();
  const day = useInstitutionalDay();
  return <NewAccessWorkspace key={`${user.id}:${user.profileName}:${day}`} />;
}

function NewAccessWorkspace() {
  const navigate = useNavigate();
  const [manualObjective, setManualObjective] = useState(false);
  const [manualCategory, setManualCategory] = useState(false);
  const [driverConfirmed, setDriverConfirmed] = useState(false);
  const [objectiveConfirmed, setObjectiveConfirmed] = useState(false);
  const [eventSectionOpen, setEventSectionOpen] = useState(false);
  const [additionalDetailsOpen, setAdditionalDetailsOpen] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [searchGeneration, setSearchGeneration] = useState(0);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);
  const [pendingIntent, setPendingIntent] = useState<SubmitIntent | null>(null);
  const [selectedCandidate, setSelectedCandidate] =
    useState<AccessEntryCandidate | null>(null);
  const {
    formState: { errors, isSubmitting },
    control,
    handleSubmit,
    register,
    reset,
    clearErrors,
    setError,
    setFocus,
    setValue,
  } = useForm<AccessEntryFormValues>({
    defaultValues,
    mode: "onBlur",
    reValidateMode: "onChange",
    resolver: zodResolver(accessEntryFormSchema),
  });
  const eventAuthorizations = useCurrentEventAuthorizations(eventSectionOpen);
  const selectedEventAuthorizationId = useWatch({
    control,
    name: "eventAuthorizationId",
  });
  const currentPlate = useWatch({ control, name: "plate" });
  const selectedVehicleType = useWatch({ control, name: "vehicleType" });
  const selectedEvent = eventAuthorizations.events.find(
    (event) => String(event.id) === selectedEventAuthorizationId,
  );

  const categorySuggested =
    !manualCategory && Boolean(selectedCandidate?.affiliation);

  function clearSuggestedObjective() {
    setObjectiveConfirmed(false);
    if (manualObjective || !selectedCandidate?.previousObjective) return;
    setValue("objective", "");
    setValue("objectiveOther", "");
    clearErrors(["objective", "objectiveOther"]);
  }

  // The affiliation only suggests a category. The operator's choice always wins.
  function suggestCategory(affiliation: AccessEntryCandidate["affiliation"]) {
    if (manualCategory) return;
    setValue("categoryName", affiliation ?? defaultValues.categoryName, {
      shouldValidate: true,
    });
  }

  function resetEntry() {
    reset(defaultValues);
    setManualObjective(false);
    setManualCategory(false);
    setSelectedCandidate(null);
    setEventSectionOpen(false);
  }

  function markManualObjective() {
    setManualObjective(true);
    setObjectiveConfirmed(false);
  }

  function clearSelectedCandidateAfterEdit(
    editedField: "plate" | "driverName",
  ) {
    if (!selectedCandidate) return;
    clearSuggestedObjective();
    suggestCategory(null);
    setSelectedCandidate(null);
    // Another driver may be using the same vehicle. Keep its plate and type.
    if (editedField === "driverName") return;
    setValue("driverName", "", {
      shouldDirty: true,
      shouldValidate: false,
    });
    setValue("vehicleType", "", {
      shouldDirty: true,
      shouldValidate: false,
    });
    setValue("vehicleTypeOther", "", {
      shouldDirty: true,
      shouldValidate: false,
    });
  }

  function useManualEntry() {
    clearSuggestedObjective();
    suggestCategory(null);
    setSelectedCandidate(null);
    setValue("plate", "", { shouldDirty: true, shouldValidate: false });
    setValue("driverName", "", { shouldDirty: true, shouldValidate: false });
    setValue("vehicleType", "", {
      shouldDirty: true,
      shouldValidate: false,
    });
    setValue("vehicleTypeOther", "", {
      shouldDirty: true,
      shouldValidate: false,
    });
    clearErrors(["plate", "driverName", "vehicleType", "vehicleTypeOther"]);
    window.requestAnimationFrame(() =>
      document.getElementById("plate")?.focus(),
    );
  }

  function selectCandidate(candidate: AccessEntryCandidate) {
    clearSuggestedObjective();
    suggestCategory(candidate.affiliation);
    setSelectedCandidate(candidate);
    setDriverConfirmed(false);
    setValue("eventAuthorizationId", "", {
      shouldDirty: true,
      shouldValidate: false,
    });
    setEventSectionOpen(false);
    if (candidate.previousObjective && !manualObjective) {
      const known = quickAccessObjectives.find(
        (item) => item === candidate.previousObjective,
      );
      setValue("objective", known ?? customEntryOption, {
        shouldDirty: true,
        shouldValidate: false,
      });
      setValue("objectiveOther", known ? "" : candidate.previousObjective, {
        shouldDirty: true,
        shouldValidate: false,
      });
    }
    clearErrors(["plate", "driverName", "vehicleType", "vehicleTypeOther"]);
    setValue("plate", candidate.plate, {
      shouldDirty: true,
      shouldValidate: true,
    });
    setValue("driverName", candidate.driverName, {
      shouldDirty: true,
      shouldValidate: true,
    });

    setValue("vehicleType", "", {
      shouldDirty: true,
      shouldValidate: false,
    });
    setValue("vehicleTypeOther", "", {
      shouldDirty: true,
      shouldValidate: false,
    });
    if (!candidate.vehicleType) return;
    const knownVehicleType = vehicleTypeOptions.find(
      (option) =>
        option !== customEntryOption && option === candidate.vehicleType,
    );
    setValue("vehicleType", knownVehicleType ?? customEntryOption, {
      shouldDirty: true,
      shouldValidate: true,
    });
    setValue(
      "vehicleTypeOther",
      knownVehicleType ? "" : candidate.vehicleType,
      {
        shouldDirty: true,
        shouldValidate: true,
      },
    );
  }

  function selectEventAuthorization(event: EventAuthorization | null) {
    clearErrors("eventAuthorizationId");
    setValue("eventAuthorizationId", event ? String(event.id) : "", {
      shouldDirty: true,
      shouldValidate: true,
    });
  }

  async function submit(values: AccessEntryFormValues, intent: SubmitIntent) {
    setRequestError(null);
    setSuccessNotice(null);
    if (selectedCandidate) {
      const objective =
        values.objective === customEntryOption
          ? values.objectiveOther
          : values.objective;
      const expired = !isEntrySuggestionCurrent(selectedCandidate);
      if (expired) {
        resetEntry();
        setRequestError("A sugestão diária expirou. Faça uma nova busca.");
        return;
      }
      if (selectedCandidate.hasOpenAccess) {
        setRequestError(
          "Este veículo já tem acesso em aberto. Confira o registro existente antes de registrar outra entrada.",
        );
        return;
      }
      if (
        !driverConfirmed ||
        (!objectiveConfirmed &&
          objective === selectedCandidate.previousObjective)
      ) {
        setRequestError(
          "Confirme quem está dirigindo agora e confira o objetivo antes de registrar.",
        );
        document
          .getElementById(
            !driverConfirmed
              ? "current-driver-confirmation"
              : "objective-confirmation",
          )
          ?.focus();
        return;
      }
    }
    setPendingIntent(intent);

    try {
      const entryFields = {
        categoryName: values.categoryName,
        driverName: values.driverName,
        objective:
          values.objective === customEntryOption
            ? values.objectiveOther
            : values.objective,
        observation: values.observation || undefined,
        plate: normalizeVehiclePlate(values.plate),
        vehicleType:
          values.vehicleType === customEntryOption
            ? values.vehicleTypeOther
            : values.vehicleType || undefined,
      };
      const input: RegisterAccessEntryInput = selectedCandidate
        ? {
            ...entryFields,
            personId: selectedCandidate.personId,
            vehicleId: selectedCandidate.vehicleId,
          }
        : entryFields;
      if (values.eventAuthorizationId) {
        input.eventAuthorizationId = Number(values.eventAuthorizationId);
      }
      await registerAccessEntry(input);
      if (intent === "review") {
        navigate("/acessos/abertos", {
          state: { notice: "Entrada registrada com sucesso." },
        });
        return;
      }

      resetEntry();
      setAdditionalDetailsOpen(false);
      setSearchGeneration((current) => current + 1);
      setSuccessNotice(
        "Entrada registrada. O formulário está pronto para o próximo veículo.",
      );
      window.requestAnimationFrame(() =>
        document.getElementById("plate")?.focus(),
      );
    } catch (error) {
      const validationErrors = getApiValidationErrors(error);
      const accessRecordError = validationErrors.accessRecord;
      let hasFieldError = false;

      for (const [apiField, message] of Object.entries(validationErrors)) {
        if (apiField === "accessRecord") continue;
        const formField =
          apiField === "objective"
            ? values.objective === customEntryOption
              ? "objectiveOther"
              : "objective"
            : apiField === "vehicleType"
              ? values.vehicleType === customEntryOption
                ? "vehicleTypeOther"
                : "vehicleType"
              : fieldNames[apiField];
        if (!formField) continue;
        if (formField === "observation") setAdditionalDetailsOpen(true);
        setError(formField, { message, type: "server" });
        hasFieldError = true;
      }

      const description = describeApiError(error);
      setRequestError(
        accessRecordError ??
          (hasFieldError
            ? "Revise os campos destacados e tente novamente."
            : description.message),
      );
    } finally {
      setPendingIntent(null);
    }
  }

  function handleInvalidSubmission() {
    setRequestError(null);
    setSuccessNotice(null);
  }

  const submitAndContinue = handleSubmit(
    (values) => submit(values, "continue"),
    handleInvalidSubmission,
  );
  const submitAndReview = handleSubmit(
    (values) => submit(values, "review"),
    handleInvalidSubmission,
  );

  return (
    <div>
      <PageHeader
        description="Registre o veículo, o condutor e a finalidade do acesso geral. O horário oficial é definido pelo servidor."
        eyebrow="Operação da portaria"
        title="Registrar entrada"
        variant="prominent"
      />

      {successNotice && (
        <ActionFeedback
          className="mt-6 font-semibold"
          floating
          message={successNotice}
          tone="success"
        />
      )}

      {requestError && (
        <ActionFeedback
          className="mt-6"
          floating
          message={requestError}
          tone="error"
        />
      )}

      <form
        className="mt-8 grid gap-6 xl:grid-cols-[minmax(0,1fr)_21rem]"
        noValidate
        onSubmit={submitAndContinue}
      >
        <section
          aria-labelledby="entry-form-title"
          className="institutional-catalog overflow-hidden rounded-[2rem] border border-border bg-surface shadow-sm"
        >
          <div className="entry-form-heading grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3 border-b border-border px-5 py-4 sm:flex sm:flex-wrap sm:items-center sm:px-7">
            <span
              aria-hidden="true"
              className="grid size-11 shrink-0 place-items-center rounded-xl rounded-bl-md bg-success-surface text-primary"
            >
              <Icon name="vehicle" size={23} />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-bold text-text" id="entry-form-title">
                Dados do acesso
              </h2>
              <p className="mt-0.5 text-sm text-text-muted">
                Identifique o veículo, o condutor e a finalidade da entrada.
              </p>
            </div>
            <p className="col-start-2 justify-self-start rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-text-muted">
              <span className="font-bold text-danger-text">*</span> Campos
              obrigatórios
            </p>
          </div>
          <div className="space-y-7 p-5 sm:p-7">
            <EntryCandidateSearch
              key={searchGeneration}
              autoFocus={searchGeneration === 0}
              onClear={useManualEntry}
              onReusePlate={
                currentPlate || isSubmitting
                  ? undefined
                  : (plate) => {
                      setValue("plate", plate, {
                        shouldDirty: true,
                        shouldValidate: true,
                      });
                      setFocus("driverName");
                    }
              }
              onExpire={resetEntry}
              onSelect={selectCandidate}
              selectedCandidate={selectedCandidate}
            />
            {selectedCandidate && (
              <div className="mt-4 grid gap-3 rounded-xl border border-border bg-surface p-4 text-sm leading-6">
                <label className="flex items-start gap-3">
                  <input
                    checked={driverConfirmed}
                    className="mt-1 size-5 shrink-0 accent-primary"
                    id="current-driver-confirmation"
                    onChange={(event) =>
                      setDriverConfirmed(event.target.checked)
                    }
                    type="checkbox"
                  />
                  Confirmei quem está dirigindo agora.
                </label>
                {selectedCandidate.previousObjective && (
                  <label className="flex items-start gap-3">
                    <input
                      checked={objectiveConfirmed}
                      className="mt-1 size-5 shrink-0 accent-primary"
                      id="objective-confirmation"
                      onChange={(event) =>
                        setObjectiveConfirmed(event.target.checked)
                      }
                      type="checkbox"
                    />
                    Conferi o objetivo anterior para esta nova entrada; também
                    posso alterá-lo abaixo.
                  </label>
                )}
                {selectedCandidate.hasOpenAccess && (
                  <p role="status">
                    Este veículo já tem acesso em aberto.{" "}
                    <Link
                      className="font-semibold underline"
                      to="/acessos/abertos"
                    >
                      Conferir acesso existente
                    </Link>
                    .
                  </p>
                )}
              </div>
            )}

            <div className="grid gap-5 md:grid-cols-2">
              <div>
                <label
                  className="flex items-center gap-2 text-sm font-semibold text-ink"
                  htmlFor="plate"
                >
                  <Icon name="car" size={18} />
                  <span>
                    Placa do veículo <span className="text-danger-text">*</span>
                  </span>
                </label>
                <TextField
                  aria-describedby={
                    errors.plate
                      ? "plate-format-hint plate-error"
                      : "plate-format-hint"
                  }
                  aria-invalid={Boolean(errors.plate)}
                  autoCapitalize="characters"
                  className="mt-2"
                  id="plate"
                  placeholder="Ex.: ABC-1234 ou ABC1D23"
                  onInput={(event) => {
                    event.currentTarget.value = formatVehiclePlateInput(
                      event.currentTarget.value,
                    );
                  }}
                  {...register("plate", {
                    onChange: () => clearSelectedCandidateAfterEdit("plate"),
                  })}
                />
                <p
                  className="mt-1.5 text-xs text-ink-soft"
                  id="plate-format-hint"
                >
                  {vehiclePlateFormatHint}
                </p>
                <FieldError id="plate-error" message={errors.plate?.message} />
              </div>

              <div>
                <label
                  className="flex items-center gap-2 text-sm font-semibold text-ink"
                  htmlFor="driverName"
                >
                  <Icon name="user" size={18} />
                  <span>
                    Nome do condutor <span className="text-danger-text">*</span>
                  </span>
                </label>
                <TextField
                  aria-describedby={
                    errors.driverName ? "driverName-error" : undefined
                  }
                  aria-invalid={Boolean(errors.driverName)}
                  autoComplete="off"
                  className="mt-2"
                  id="driverName"
                  maxLength={200}
                  placeholder="Ex.: Pessoa de demonstração"
                  {...register("driverName", {
                    onChange: () =>
                      clearSelectedCandidateAfterEdit("driverName"),
                  })}
                />
                <FieldError
                  id="driverName-error"
                  message={errors.driverName?.message}
                />
              </div>

              <div>
                <label
                  className="flex items-center gap-2 text-sm font-semibold text-ink"
                  htmlFor="categoryName"
                >
                  <Icon name="users" size={18} />
                  <span>
                    Categoria do acesso{" "}
                    <span className="text-danger-text">*</span>
                  </span>
                </label>
                <Controller
                  control={control}
                  name="categoryName"
                  render={({ field }) => (
                    <SelectField
                      aria-describedby={
                        errors.categoryName
                          ? "categoryName-error"
                          : categorySuggested
                            ? "categoryName-origin"
                            : undefined
                      }
                      aria-invalid={Boolean(errors.categoryName)}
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
                    className="mt-1.5 text-xs text-ink-soft"
                    id="categoryName-origin"
                  >
                    Sugerida pelo pré-cadastro. Altere se for outro acesso.
                  </p>
                )}
                <FieldError
                  id="categoryName-error"
                  message={errors.categoryName?.message}
                />
              </div>

              <EntryVehicleTypeField
                clearErrors={clearErrors}
                control={control}
                errors={errors}
                register={register}
                selectedVehicleType={selectedVehicleType}
                setFocus={setFocus}
              />

              <Controller
                control={control}
                name="objective"
                render={({ field }) => (
                  <EntryObjectiveFieldset
                    clearErrors={clearErrors}
                    errors={errors}
                    fieldRef={field.ref}
                    onBlur={field.onBlur}
                    onSelect={(objective) => {
                      if (objective !== customEntryOption) {
                        clearSuggestedObjective();
                        markManualObjective();
                      }
                      field.onChange(objective);
                    }}
                    onEditOther={markManualObjective}
                    register={register}
                    selectedObjective={field.value}
                  />
                )}
              />

              <EntryAdditionalDetails
                errors={errors}
                onOpenChange={setAdditionalDetailsOpen}
                open={additionalDetailsOpen}
                register={register}
              />
            </div>

            <SectionPanel
              action={
                <Button
                  aria-label={
                    eventSectionOpen
                      ? "Ocultar autorizações de evento"
                      : selectedEvent
                        ? "Alterar autorização vinculada"
                        : "Vincular uma autorização de evento"
                  }
                  aria-controls="event-authorization-options"
                  aria-expanded={eventSectionOpen}
                  onClick={() => setEventSectionOpen((current) => !current)}
                  type="button"
                  variant="secondary"
                >
                  {eventSectionOpen
                    ? "Ocultar"
                    : selectedEvent
                      ? "Alterar"
                      : "Vincular a evento"}
                </Button>
              }
              badge={
                <span className="rounded-full border border-success-border bg-success-surface px-2.5 py-1 text-xs font-bold text-success-text">
                  Opcional
                </span>
              }
              className="entry-event-panel"
              description="Escolha uma autorização vigente ou mantenha a entrada sem vínculo."
              icon="calendar"
              title="Autorização de evento"
            >
              {selectedEvent && !eventSectionOpen && (
                <p className="border-b border-border px-5 py-3 text-sm font-bold text-brand-dark">
                  Evento vinculado: {selectedEvent.name}
                </p>
              )}

              {eventSectionOpen && (
                <div className="p-5" id="event-authorization-options">
                  <EventAuthorizationSelector
                    errorMessage={eventAuthorizations.errorMessage}
                    events={eventAuthorizations.events}
                    onRetry={() => void eventAuthorizations.retry()}
                    onSelect={selectEventAuthorization}
                    selectedId={
                      selectedEventAuthorizationId
                        ? Number(selectedEventAuthorizationId)
                        : null
                    }
                    selectionError={errors.eventAuthorizationId?.message}
                    status={eventAuthorizations.status}
                  />
                </div>
              )}
            </SectionPanel>

            <div className="entry-form-actions -mx-5 -mb-5 flex flex-col gap-3 border-t border-border px-5 py-5 sm:-mx-7 sm:-mb-7 sm:flex-row sm:flex-wrap sm:justify-end sm:px-7">
              <Button
                disabled={isSubmitting}
                onClick={() => navigate("/visao-geral")}
                type="button"
                variant="secondary"
              >
                Cancelar
              </Button>
              <Button disabled={isSubmitting} type="submit">
                {isSubmitting && pendingIntent === "continue"
                  ? "Registrando…"
                  : "Registrar e continuar"}
              </Button>
              <Button
                disabled={isSubmitting}
                onClick={() => void submitAndReview()}
                type="button"
                variant="secondary"
              >
                {isSubmitting && pendingIntent === "review"
                  ? "Registrando…"
                  : "Registrar e ver acessos"}
              </Button>
            </div>
          </div>
        </section>

        <aside className="h-fit space-y-4 xl:sticky xl:top-8">
          <section className="institutional-guide rounded-2xl border border-success-border bg-success-surface p-6 text-text shadow-sm">
            <div className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary text-primary-text"
              >
                <Icon name="clipboard" size={22} />
              </span>
              <div>
                <h2 className="text-lg font-bold">Conferência rápida</h2>
                <p className="mt-0.5 text-sm text-text-muted">
                  Antes de registrar a entrada, verifique:
                </p>
              </div>
            </div>
            <ol className="mt-5 space-y-4 text-sm leading-6">
              <li className="flex gap-3">
                <strong className="grid size-7 shrink-0 place-items-center rounded-full bg-surface text-success-text">
                  1
                </strong>
                <span>Confirme a placa com o veículo.</span>
              </li>
              <li className="flex gap-3">
                <strong className="grid size-7 shrink-0 place-items-center rounded-full bg-surface text-success-text">
                  2
                </strong>
                <span>Confirme o nome do condutor.</span>
              </li>
              <li className="flex gap-3">
                <strong className="grid size-7 shrink-0 place-items-center rounded-full bg-surface text-success-text">
                  3
                </strong>
                <span>Registre apenas os dados necessários.</span>
              </li>
            </ol>
          </section>

          <section className="institutional-catalog rounded-2xl border border-border bg-surface-subtle p-5 shadow-sm">
            <div className="flex items-start gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-surface text-primary">
                <Icon name="bus" size={20} />
              </span>
              <div>
                <p className="text-sm font-bold text-ink">
                  Veículo institucional
                </p>
                <p className="mt-1 text-xs leading-5 text-ink-soft">
                  Saída, quilometragem, motorista e retorno são registrados em
                  <Link
                    className="ml-1 inline rounded font-bold text-ink underline decoration-ink/45 underline-offset-2 hover:decoration-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-ink"
                    to="/utilizacoes-institucionais"
                  >
                    Utilizações da frota
                  </Link>
                  .
                </p>
              </div>
            </div>
          </section>
        </aside>
      </form>
    </div>
  );
}
