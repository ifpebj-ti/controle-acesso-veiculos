import { generalAccessCategoryOptions } from "../features/access-records/model/accessCategories";
import { describeStoredVehicleType } from "../features/access-records/model/storedVehicleType";
import { isEntrySuggestionCurrent } from "../features/person-preregistration/model/entrySuggestionExpiry";
import { useAuthenticatedSession } from "../features/authentication";
import type { EntrySuggestion as AccessEntryCandidate } from "../features/person-preregistration/schemas/campusDriverSchemas";
import { useInstitutionalDay } from "../features/person-preregistration/model/institutionalDay";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Fragment,
  useCallback,
  useEffect,
  useRef,
  useState,
  type SyntheticEvent,
} from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { Link, useNavigate } from "react-router-dom";

import { Button } from "../components/ui/Button";
import { ActionFeedback } from "../components/ui/ActionFeedback";
import { Icon } from "../components/ui/Icon";
import { PageHeader } from "../components/ui/PageHeader";
import { SelectField } from "../components/ui/SelectField";
import {
  accessEntryFormSchema,
  customEntryOption,
  EntryAdditionalDetails,
  EntryCandidateSearch,
  EntryDriverField,
  EntryExitDeadlineFieldset,
  EntryObjectiveFieldset,
  EntryPlateField,
  EntryVehicleTypeField,
  exitDeadlineMinutes,
  ForgottenExitAnnouncement,
  ForgottenExitDialog,
  ForgottenExitNotice,
  forgottenExitNoticeId,
  GateScene,
  generalAccessCategories,
  registerAccessEntry,
  quickAccessObjectives,
  searchAccessHistory,
  suggestExitDeadline,
  type AccessEntryFormValues,
  type ExitDeadlineOption,
  type RegisterAccessEntryInput,
  useForgottenExit,
  vehicleTypeOptions,
} from "../features/access-records";
import {
  EventAuthorizationSelector,
  explainEventConflict,
  useCurrentEventAuthorizations,
  type EventAuthorization,
} from "../features/event-authorizations";
import {
  formatVehiclePlateInput,
  isValidVehiclePlate,
  normalizeVehiclePlate,
} from "../features/vehicle-plates/vehiclePlate";
import { useMediaQuery } from "../lib/useMediaQuery";
import {
  describeApiError,
  getApiValidationErrors,
} from "../services/api-errors";
import { formatCampusDateTime } from "../lib/campusTime";
import { focusIsFree } from "../lib/focus";
import { plainText } from "../lib/plainText";
import { currentInstant } from "../services/serverTime";
import { checkAfterWrite, mayHaveBeenSaved } from "../services/writeOutcome";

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

/**
 * Off campus, but the exit may have been registered already. The time goes on
 * screen because the clock of the device cannot tell which visit that was.
 */
async function describeAbsentEntry(plate: string, driverName: string) {
  const history = await checkAfterWrite(() =>
    searchAccessHistory({
      page: 1,
      pageSize: 10,
      plate: normalizeVehiclePlate(plate),
    }),
  );
  if (!history)
    return `A entrada de ${plate} não consta nos acessos em aberto, mas não foi possível conferir o Histórico. Confira lá antes de registrar de novo.`;
  const last = history.items.find(
    (item) => plainText(item.driverName) === plainText(driverName),
  );
  if (!last)
    return `A entrada de ${plate} ainda não consta no sistema, mas pode demorar a aparecer. Espere um instante e confira em Acessos em aberto antes de registrar de novo.`;
  return last.exitAtUtc
    ? `A entrada de ${plate} não está em aberto. A última com este condutor foi em ${formatCampusDateTime(last.entryAtUtc)} e já tem saída. Se for esta, não registre de novo.`
    : `A entrada de ${plate} pode ter acabado de ser registrada. Confira em Acessos em aberto antes de registrar de novo.`;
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
  const [chosenExitDeadline, setChosenExitDeadline] =
    useState<ExitDeadlineOption | null>(null);
  const [driverConfirmed, setDriverConfirmed] = useState(false);
  const [objectiveConfirmed, setObjectiveConfirmed] = useState(false);
  const [eventSectionOpen, setEventSectionOpen] = useState(false);
  const [additionalDetailsOpen, setAdditionalDetailsOpen] = useState(false);
  /** A submission found something missing. The marks go away as it is solved. */
  const [confirmationAsked, setConfirmationAsked] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const [refusedSubmissions, setRefusedSubmissions] = useState(0);
  /** Submissions stopped because the vehicle still has an open access. */
  const [warnings, setWarnings] = useState(0);
  const [requestError, setRequestError] = useState<string | null>(null);
  /** Only after a long wait, and never from who is already typing. */
  const [errorTakesFocus, setErrorTakesFocus] = useState(false);
  const [keptVehicle, setKeptVehicle] = useState(false);
  const [searchGeneration, setSearchGeneration] = useState(0);
  const [registered, setRegistered] = useState<{
    plate: string;
    typeWarning: string | null;
    vehicleType?: string | null;
  } | null>(null);
  const [pendingIntent, setPendingIntent] = useState<SubmitIntent | null>(null);
  const [selectedCandidate, setSelectedCandidate] =
    useState<AccessEntryCandidate | null>(null);
  const {
    formState: { errors, isSubmitting },
    control,
    getValues,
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
    // The confirmations are outside this form and may come first on screen.
    shouldFocusError: false,
  });
  const eventAuthorizations = useCurrentEventAuthorizations(eventSectionOpen);
  const selectedEventAuthorizationId = useWatch({
    control,
    name: "eventAuthorizationId",
  });
  const currentPlate = useWatch({ control, name: "plate" });
  const currentDriver = useWatch({ control, name: "driverName" });
  const selectedVehicleType = useWatch({ control, name: "vehicleType" });
  const [categoryName, objective, objectiveOther] = useWatch({
    control,
    name: ["categoryName", "objective", "objectiveOther"],
  });
  const exitDeadline =
    chosenExitDeadline ?? suggestExitDeadline(categoryName, objective);
  const missing = missingConfirmations({ objective, objectiveOther });
  const driverUnconfirmed = confirmationAsked && missing.driver;
  const objectiveUnconfirmed = confirmationAsked && missing.objective;

  useEffect(() => {
    if (refusedSubmissions > 0)
      formRef.current
        ?.querySelector<HTMLElement>('[aria-invalid="true"]')
        ?.focus();
  }, [refusedSubmissions]);

  useEffect(() => {
    if (warnings > 0) document.getElementById(forgottenExitNoticeId)?.focus();
  }, [warnings]);

  // The fields after the plate share its row from this width on.
  const plateSharesRow = useMediaQuery("(min-width: 768px)");
  const [releasedByPerson, setReleasedByPerson] = useState(0);
  const releaseEntry = useCallback((plate: string, acted: boolean) => {
    setSelectedCandidate((current) =>
      current?.hasOpenAccess && normalizeVehiclePlate(current.plate) === plate
        ? { ...current, hasOpenAccess: false }
        : current,
    );
    if (acted) setReleasedByPerson((current) => current + 1);
  }, []);
  const forgottenExit = useForgottenExit({
    knownOpen: selectedCandidate?.hasOpenAccess,
    onReleased: releaseEntry,
    plate: isValidVehiclePlate(currentPlate)
      ? normalizeVehiclePlate(currentPlate)
      : "",
    submitting: isSubmitting,
  });

  // The warning is gone, so the entry goes on from what is still missing.
  useEffect(() => {
    if (releasedByPerson === 0) return;
    // A late answer must not take the cursor from who is already typing.
    const active = document.activeElement;
    if (
      active?.matches("input, textarea") &&
      !active.closest('[role="dialog"]')
    )
      return;
    const next = formRef.current?.querySelector<HTMLElement>(
      "#current-driver-confirmation:not(:checked)",
    );
    const { driverName, objective } = getValues();
    if (!getValues("plate")) document.getElementById("entry-search")?.focus();
    else if (next) next.focus();
    else if (!driverName) setFocus("driverName");
    else if (!objective) setFocus("objective");
    else
      formRef.current
        ?.querySelector<HTMLElement>('button[type="submit"]')
        ?.focus();
  }, [getValues, releasedByPerson, setFocus]);

  function missingConfirmations(
    values: Pick<AccessEntryFormValues, "objective" | "objectiveOther">,
  ) {
    const chosen =
      values.objective === customEntryOption
        ? values.objectiveOther
        : values.objective;
    const previous = selectedCandidate?.previousObjective;
    return {
      driver: Boolean(selectedCandidate) && !driverConfirmed,
      objective:
        Boolean(previous) && !objectiveConfirmed && chosen === previous,
    };
  }

  const selectedEvent = eventAuthorizations.events.find(
    (event) => String(event.id) === selectedEventAuthorizationId,
  );
  // The choice is kept, so an entry never loses its event without a warning.
  const endedEventMessage =
    selectedEventAuthorizationId &&
    !selectedEvent &&
    (eventAuthorizations.status === "ready" ||
      eventAuthorizations.status === "empty")
      ? "A autorização escolhida não está mais em vigor. Escolha outra ou marque “Sem autorização de evento”."
      : undefined;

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
    setChosenExitDeadline(null);
    setSelectedCandidate(null);
    setKeptVehicle(false);
    setEventSectionOpen(false);
  }

  function startNextEntry() {
    // Leave the field while its value is valid. Its blur validation would
    // otherwise show an error on the cleared form.
    document.getElementById("entry-search")?.focus();
    resetEntry();
    setAdditionalDetailsOpen(false);
    setSearchGeneration((current) => current + 1);
  }

  function leaveRegisteredEntry() {
    forgottenExit.forgetAttempt(forgottenExit.plate);
    setRequestError(null);
    startNextEntry();
  }

  function markManualObjective() {
    setManualObjective(true);
    setObjectiveConfirmed(false);
  }

  function clearSelectedCandidateAfterEdit(
    editedField: "plate" | "driverName",
  ) {
    if (editedField === "plate") setKeptVehicle(false);
    if (!selectedCandidate) return;
    clearSuggestedObjective();
    suggestCategory(null);
    setSelectedCandidate(null);
    // Another driver may be using the same vehicle. Keep its plate and type.
    if (editedField === "driverName") {
      setKeptVehicle(true);
      return;
    }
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

  // Everything typed before an empty search is kept, never asked again.
  function reuseSearchText(field: "plate" | "driverName", value: string) {
    setValue(field, value, { shouldDirty: true, shouldValidate: true });
    const other = field === "plate" ? "driverName" : "plate";
    // With both filled, stop at a control where Enter does not submit.
    if (field === "plate" ? currentDriver : currentPlate)
      document.getElementById("categoryName")?.focus();
    else setFocus(other);
  }

  function clearSelection() {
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
      document.getElementById("entry-search")?.focus(),
    );
  }

  function selectCandidate(candidate: AccessEntryCandidate) {
    clearSuggestedObjective();
    suggestCategory(candidate.affiliation);
    setSelectedCandidate(candidate);
    setKeptVehicle(false);
    setDriverConfirmed(false);
    setConfirmationAsked(false);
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
    setRegistered(null);
    if (selectedCandidate) {
      const expired = !isEntrySuggestionCurrent(selectedCandidate);
      if (expired) {
        resetEntry();
        setRequestError("A sugestão diária expirou. Faça uma nova busca.");
        return;
      }
      const { driver, objective } = missingConfirmations(values);
      if (driver || objective) {
        refuse();
        return;
      }
    }
    setPendingIntent(intent);
    const startedAt = currentInstant();

    try {
      const entryFields = {
        categoryName: values.categoryName,
        driverName: values.driverName,
        exitDeadlineMinutes: exitDeadlineMinutes[exitDeadline],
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
      const entry = await registerAccessEntry(input);
      forgottenExit.forgetAttempt(input.plate);
      const typeWarning = describeStoredVehicleType(
        input.vehicleType,
        entry.vehicleType,
      );
      const vehicleType = entry.vehicleType ?? input.vehicleType;
      if (intent === "review") {
        navigate("/acessos/abertos", {
          state: {
            notice: [
              `Entrada do veículo ${formatVehiclePlateInput(input.plate)} registrada com sucesso.`,
              typeWarning,
            ]
              .filter(Boolean)
              .join(" "),
            passage: { vehicleType },
          },
        });
        return;
      }

      startNextEntry();
      // This entry took one of the free slots.
      if (input.eventAuthorizationId) void eventAuthorizations.retry();
      setRegistered({
        plate: formatVehiclePlateInput(input.plate),
        typeWarning,
        vehicleType,
      });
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
      // The plate may have been changed while this answer was on its way.
      const samePlate = () =>
        normalizeVehiclePlate(getValues("plate")) ===
        normalizeVehiclePlate(values.plate);
      // Without a refusal, the entry may be registered already.
      const uncertain = mayHaveBeenSaved(description);
      if (
        values.eventAuthorizationId &&
        (uncertain || description.kind === "conflict")
      )
        void eventAuthorizations.retry();
      if (uncertain)
        forgottenExit.rememberAttempt(values.driverName, startedAt);
      const found =
        (uncertain || description.kind === "conflict") && samePlate()
          ? await forgottenExit.consult()
          : undefined;
      if (found && samePlate()) {
        setWarnings((current) => current + 1);
        return;
      }
      if (uncertain) {
        const plate = formatVehiclePlateInput(values.plate);
        // Undefined without an answer, null when the vehicle is not on campus.
        const message = !samePlate()
          ? `A entrada de ${plate} pode ter sido registrada. Confira em Acessos em aberto e no Histórico antes de registrar ${plate} de novo.`
          : found === null
            ? await describeAbsentEntry(plate, values.driverName)
            : `A entrada de ${plate} pode ter sido registrada, mas não foi possível conferir. Verifique a rede e confira os acessos em aberto antes de registrar de novo.`;
        setErrorTakesFocus(focusIsFree());
        setRequestError(message);
        return;
      }
      setErrorTakesFocus(false);
      setRequestError(
        accessRecordError ??
          (hasFieldError
            ? "Revise os campos destacados e tente novamente."
            : explainEventConflict(description.message)),
      );
    } finally {
      setPendingIntent(null);
    }
  }

  /** Marks everything missing at once. The first one on screen gets the focus. */
  function refuse() {
    setConfirmationAsked(true);
    setRefusedSubmissions((current) => current + 1);
  }

  async function trySubmit(intent: SubmitIntent, event?: SyntheticEvent) {
    if (forgottenExit.isOpen) {
      event?.preventDefault();
      setRequestError(null);
      setRegistered(null);
      setWarnings((current) => current + 1);
      return;
    }
    let invalid = false;
    await handleSubmit(
      (values) => submit(values, intent),
      () => {
        invalid = true;
        setRequestError(null);
        setRegistered(null);
      },
    )(event);
    // Only now are the marks of the fields on their way to the screen.
    if (invalid) refuse();
  }

  const plateNotice = !selectedCandidate && (
    <ForgottenExitNotice
      className="col-span-full"
      forgottenExit={forgottenExit}
      onNextVehicle={leaveRegisteredEntry}
    />
  );

  // A known person only needs the objective, so it comes before filled fields.
  const visitFields = (
    <Fragment key="visit">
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
      <EntryExitDeadlineFieldset
        onSelect={setChosenExitDeadline}
        suggested={chosenExitDeadline === null}
        value={exitDeadline}
      />
    </Fragment>
  );

  return (
    <div>
      <PageHeader
        icon="gate-open"
        description="Busque quem já veio ou preencha os dados abaixo."
        title="Registrar entrada"
      />

      {registered && (
        <ActionFeedback
          className="mt-4 text-lg! font-semibold"
          message={[
            `Entrada de ${registered.plate} registrada.`,
            registered.typeWarning,
            "Pronto para o próximo veículo.",
          ]
            .filter(Boolean)
            .join(" ")}
          scene={
            <GateScene
              key={searchGeneration}
              vehicleType={registered.vehicleType}
            />
          }
          tone="success"
        />
      )}

      <form
        aria-label="Dados do acesso"
        className="entry-form mt-4 rounded-xl border border-line bg-surface p-4 sm:p-6"
        noValidate
        onKeyDown={(event) => {
          // A key held down must never submit or run through the steps.
          if (
            event.key === "Enter" &&
            event.repeat &&
            !(event.target instanceof HTMLTextAreaElement)
          )
            event.preventDefault();
        }}
        onSubmit={(event) => void trySubmit("continue", event)}
        ref={formRef}
      >
        <div className="space-y-6">
          <EntryCandidateSearch
            key={searchGeneration}
            onClear={clearSelection}
            onExpire={resetEntry}
            onReuse={isSubmitting ? undefined : reuseSearchText}
            onSelect={selectCandidate}
            reusableFields={[
              ...(currentPlate ? [] : (["plate"] as const)),
              ...(currentDriver ? [] : (["driverName"] as const)),
            ]}
            selectedCandidate={selectedCandidate}
          >
            {selectedCandidate && (
              <div className="mt-4 grid gap-3 border-t border-line pt-4 text-sm leading-6">
                <label className="flex items-start gap-3 text-base font-semibold text-text">
                  <input
                    aria-describedby={
                      driverUnconfirmed
                        ? "current-driver-confirmation-error"
                        : undefined
                    }
                    aria-invalid={driverUnconfirmed}
                    aria-required
                    checked={driverConfirmed}
                    className="mt-0.5 size-5 shrink-0 accent-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
                    id="current-driver-confirmation"
                    onChange={(event) => {
                      setDriverConfirmed(event.target.checked);
                      setRequestError(null);
                    }}
                    type="checkbox"
                  />
                  <span>
                    Confirmei quem está dirigindo agora.
                    <span aria-hidden="true" className="text-danger-text">
                      {" "}
                      *
                    </span>
                  </span>
                </label>
                {driverUnconfirmed && (
                  <FieldError
                    id="current-driver-confirmation-error"
                    message="Confirme quem está dirigindo agora."
                  />
                )}
                {selectedCandidate.previousObjective && (
                  <label className="flex items-start gap-3">
                    <input
                      aria-describedby={
                        objectiveUnconfirmed
                          ? "objective-confirmation-error"
                          : undefined
                      }
                      aria-invalid={objectiveUnconfirmed}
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
                {objectiveUnconfirmed && (
                  <FieldError
                    id="objective-confirmation-error"
                    message="Confira o objetivo anterior ou escolha outro."
                  />
                )}
                <ForgottenExitNotice
                  forgottenExit={forgottenExit}
                  onNextVehicle={leaveRegisteredEntry}
                />
              </div>
            )}
          </EntryCandidateSearch>

          <div className="entry-fields">
            <p className="col-span-full text-sm text-text-muted">
              <span className="font-bold text-danger-text">*</span> Campo
              obrigatório
            </p>
            {selectedCandidate && visitFields}
            <EntryPlateField
              key="plate"
              currentPlate={currentPlate}
              error={errors.plate?.message}
              onEdit={() => clearSelectedCandidateAfterEdit("plate")}
              register={register}
            >
              {keptVehicle && (
                <p
                  className="mt-1.5 text-sm font-semibold text-warning-text"
                  role="status"
                >
                  Você trocou o condutor e a placa foi mantida. Confira se é o
                  mesmo veículo.
                </p>
              )}
            </EntryPlateField>
            {!plateSharesRow && plateNotice}

            <EntryDriverField
              error={errors.driverName?.message}
              onEdit={() => clearSelectedCandidateAfterEdit("driverName")}
              register={register}
            />

            <div>
              <label className="field-label" htmlFor="categoryName">
                Categoria do acesso <span className="text-danger-text">*</span>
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
                  className="mt-1.5 text-sm text-text-muted"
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

            {plateSharesRow && plateNotice}
            {!selectedCandidate && visitFields}
            <EntryVehicleTypeField
              clearErrors={clearErrors}
              control={control}
              errors={errors}
              register={register}
              selectedVehicleType={selectedVehicleType}
              setFocus={setFocus}
            />
          </div>

          <div className="entry-extras">
            <EntryAdditionalDetails
              errors={errors}
              onOpenChange={setAdditionalDetailsOpen}
              open={additionalDetailsOpen}
              register={register}
            />
            <section
              className="entry-extra"
              data-open={eventSectionOpen || undefined}
            >
              <div className="flex min-h-14 items-center justify-between gap-3">
                <h2 className="font-semibold text-text">
                  Autorização de evento{" "}
                  <span className="font-normal text-text-muted">
                    (opcional)
                  </span>
                </h2>
                <button
                  aria-label={
                    eventSectionOpen
                      ? "Ocultar autorizações de evento"
                      : selectedEventAuthorizationId
                        ? "Alterar autorização vinculada"
                        : "Vincular uma autorização de evento"
                  }
                  aria-controls="event-authorization-options"
                  aria-expanded={eventSectionOpen}
                  className="entry-extra__action"
                  onClick={() => setEventSectionOpen((current) => !current)}
                  type="button"
                >
                  {eventSectionOpen
                    ? "Ocultar"
                    : selectedEventAuthorizationId
                      ? "Alterar"
                      : "Vincular"}
                </button>
              </div>
              {selectedEvent && !eventSectionOpen && (
                <p className="pb-4 font-semibold text-primary">
                  Evento vinculado: {selectedEvent.name}
                </p>
              )}
              {/* Always on the page, so a screen reader says it once. */}
              <p
                className={
                  endedEventMessage ? "pb-4 font-semibold text-danger-text" : ""
                }
                role="status"
              >
                {endedEventMessage}
              </p>

              {eventSectionOpen && (
                <div className="reveal pb-4" id="event-authorization-options">
                  <EventAuthorizationSelector
                    errorMessage={eventAuthorizations.errorMessage}
                    events={eventAuthorizations.events}
                    isRefreshing={eventAuthorizations.isRefreshing}
                    onRetry={() => void eventAuthorizations.retry()}
                    onSelect={selectEventAuthorization}
                    readAt={eventAuthorizations.readAt}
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
            </section>
          </div>

          {/* On phones only the main action stays pinned to the screen. */}
          <div className="contents sm:sticky sm:bottom-0 sm:z-10 sm:-mx-6 sm:-mb-6 sm:flex sm:flex-wrap sm:gap-3 sm:rounded-b-xl sm:border-t sm:border-line sm:bg-surface sm:px-6 sm:py-4">
            <div className="sticky bottom-0 z-10 -mx-4 border-t border-line bg-surface px-4 py-3 sm:contents">
              {requestError && (
                <ActionFeedback
                  className="mb-3 sm:mb-0 sm:basis-full"
                  focusOnChange={errorTakesFocus}
                  message={requestError}
                  tone="error"
                />
              )}
              <Button
                className="ui-button--large w-full sm:w-auto"
                disabled={isSubmitting}
                type="submit"
              >
                <Icon name="gate-open" size={24} />
                {isSubmitting && pendingIntent === "continue"
                  ? "Registrando…"
                  : "Registrar e continuar"}
              </Button>
            </div>
            <Button
              className="ui-button--large mt-3 w-full sm:mt-0 sm:w-auto"
              disabled={isSubmitting}
              onClick={() => void trySubmit("review")}
              type="button"
              variant="secondary"
            >
              {isSubmitting && pendingIntent === "review"
                ? "Registrando…"
                : "Registrar e ver acessos"}
            </Button>
            <Button
              className="ui-button--large mt-3 w-full border-transparent! bg-transparent! underline underline-offset-4 sm:ml-auto sm:mt-0 sm:w-auto"
              disabled={isSubmitting}
              onClick={() => navigate("/visao-geral")}
              type="button"
              variant="secondary"
            >
              Cancelar
            </Button>
          </div>
        </div>
      </form>

      <ForgottenExitAnnouncement forgottenExit={forgottenExit} />
      <ForgottenExitDialog forgottenExit={forgottenExit} />

      <p className="mt-4 text-sm text-text-muted">
        Veículo do campus? Registre a saída e o retorno em{" "}
        <Link
          className="font-bold text-ink underline underline-offset-2"
          to="/utilizacoes-institucionais"
        >
          Utilizações da frota
        </Link>
        .
      </p>
    </div>
  );
}
