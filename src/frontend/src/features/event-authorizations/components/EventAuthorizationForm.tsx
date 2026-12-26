import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useRef, type ReactNode } from "react";
import { Controller, useForm } from "react-hook-form";

import { ActionFeedback } from "../../../components/ui/ActionFeedback";
import { Button } from "../../../components/ui/Button";
import { SelectField } from "../../../components/ui/SelectField";
import { TextArea, TextField } from "../../../components/ui/TextField";
import { campusInstant } from "../../../lib/campusTime";
import { normalizeVehiclePlate } from "../../vehicle-plates/vehiclePlate";
import { describedBy } from "../model/describedBy";
import { eventFormValues } from "../model/eventFormValues";
import {
  formatOrganizerPhone,
  legacyOrganizerContact,
  normalizeOrganizerPhone,
} from "../model/organizerContact";
import { eventParkingLocationOptions } from "../model/parkingLocations";
import {
  eventAuthorizationFormSchema,
  type EventAuthorizationFormValues,
} from "../schemas/eventAuthorizationSchemas";
import type {
  EventAuthorization,
  EventAuthorizationInput,
  EventAuthorizationServerErrors,
} from "../types";
import { EventVehicleRulesFields } from "./EventVehicleRulesFields";
import { FieldError } from "./FieldError";

interface EventAuthorizationFormProps {
  busy: boolean;
  event: EventAuthorization | null;
  formError?: string | null;
  onCancel: () => void;
  onReload: () => void;
  onSubmit: (input: EventAuthorizationInput) => Promise<void>;
  serverErrors: EventAuthorizationServerErrors;
}

function toInput(
  values: EventAuthorizationFormValues,
  event: EventAuthorization | null,
): EventAuthorizationInput {
  return {
    area: values.area.trim(),
    endsAtUtc: campusInstant(values.endsAtLocal),
    // Never through Date, which would drop the microseconds being compared.
    ...(event && {
      expectedVersionUtc: event.updatedAtUtc ?? event.createdAtUtc,
    }),
    name: values.name.trim(),
    notes: values.notes.trim() || null,
    overnightAllowed: values.overnightAllowed,
    parkingLocation: values.parkingLocation,
    responsible: values.responsible.trim(),
    responsibleEmail: values.responsibleEmail.trim() || null,
    responsiblePhone: normalizeOrganizerPhone(values.responsiblePhone),
    startsAtUtc: campusInstant(values.startsAtLocal),
    vehicleRules: values.vehicleRules.map((rule) => ({
      plate: rule.mode === "plate" ? normalizeVehiclePlate(rule.plate) : null,
      quantity: rule.mode === "plate" ? 1 : rule.quantity,
      vehicleType: rule.vehicleType.trim(),
    })),
  };
}

export function EventAuthorizationForm({
  busy,
  event,
  formError,
  onCancel,
  onReload,
  onSubmit,
  serverErrors,
}: EventAuthorizationFormProps) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const focusedErrors = useRef(serverErrors);
  const {
    clearErrors,
    control,
    formState: { errors, isSubmitting },
    getValues,
    handleSubmit,
    register,
    setValue,
  } = useForm<EventAuthorizationFormValues>({
    defaultValues: eventFormValues(event),
    mode: "onBlur",
    reValidateMode: "onChange",
    resolver: zodResolver(eventAuthorizationFormSchema),
  });
  const disabled = busy || isSubmitting;
  const outdated = Boolean(serverErrors.version);
  // These concern the whole event, so the message itself receives the focus.
  const formLevelError = outdated || Boolean(serverErrors.event);
  const legacyContact = event && legacyOrganizerContact(event);

  useEffect(() => titleRef.current?.focus(), []);

  useEffect(() => {
    // Fields only accept focus again after the request has finished.
    if (disabled || focusedErrors.current === serverErrors) return;
    focusedErrors.current = serverErrors;
    if (formLevelError) return;
    formRef.current
      ?.querySelector<HTMLElement>(
        '[data-focus-on-error], [aria-invalid="true"]:not(fieldset)',
      )
      ?.focus();
  }, [disabled, formLevelError, serverErrors]);

  const messages = {
    area: errors.area?.message ?? serverErrors.area,
    endsAtLocal: errors.endsAtLocal?.message ?? serverErrors.endsAtUtc,
    name: errors.name?.message ?? serverErrors.name,
    notes: errors.notes?.message ?? serverErrors.notes,
    parkingLocation:
      errors.parkingLocation?.message ?? serverErrors.parkingLocation,
    responsible: errors.responsible?.message ?? serverErrors.responsible,
    responsibleEmail:
      errors.responsibleEmail?.message ?? serverErrors.responsibleEmail,
    responsiblePhone:
      errors.responsiblePhone?.message ??
      serverErrors.responsiblePhone ??
      serverErrors.responsibleContact,
    startsAtLocal: errors.startsAtLocal?.message ?? serverErrors.startsAtUtc,
  };
  const periodMessage = serverErrors.period;

  function field(
    key: keyof typeof messages,
    id: string,
    label: ReactNode,
    control: ReactNode,
    hint?: string,
  ) {
    return (
      <div>
        <label className="field-label" htmlFor={id}>
          {label}
        </label>
        {control}
        {hint && (
          <p className="mt-1.5 text-sm text-text-muted" id={`${id}-hint`}>
            {hint}
          </p>
        )}
        <FieldError id={`${id}-error`} message={messages[key]} />
      </div>
    );
  }

  function textField(
    key: "name" | "responsible" | "area",
    id: string,
    label: string,
    placeholder: string,
    hint?: string,
  ) {
    return field(
      key,
      id,
      label,
      <TextField
        aria-describedby={describedBy(
          hint && `${id}-hint`,
          messages[key] && `${id}-error`,
        )}
        aria-invalid={Boolean(messages[key])}
        className="mt-2"
        disabled={disabled}
        id={id}
        maxLength={200}
        placeholder={placeholder}
        {...register(key)}
      />,
      hint,
    );
  }

  function dateField(
    key: "startsAtLocal" | "endsAtLocal",
    id: string,
    label: string,
  ) {
    return field(
      key,
      id,
      label,
      <TextField
        aria-describedby={describedBy(
          "event-period-hint",
          messages[key] && `${id}-error`,
          periodMessage && "event-period-error",
        )}
        aria-invalid={Boolean(messages[key] || periodMessage)}
        className="mt-2"
        disabled={disabled}
        id={id}
        type="datetime-local"
        {...register(key)}
      />,
    );
  }

  return (
    <section
      aria-labelledby="event-form-title"
      className="mt-6 rounded-xl border border-line bg-surface p-4 sm:p-6"
    >
      <h2
        className="text-2xl font-bold text-text"
        id="event-form-title"
        ref={titleRef}
        tabIndex={-1}
      >
        {event ? "Editar autorização" : "Nova autorização de evento"}
      </h2>
      <p className="mt-1 max-w-3xl text-text-muted">
        A autorização apoia a conferência. Cada entrada continua sendo
        registrada na portaria. Só a observação é opcional.
      </p>
      <form
        className="mt-5 space-y-6"
        noValidate
        onSubmit={handleSubmit((values) => onSubmit(toInput(values, event)))}
        ref={formRef}
      >
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
          <div className="md:col-span-2">
            {textField(
              "name",
              "event-name",
              "Nome do evento",
              "Ex.: Semana Acadêmica de TI",
              "Use o nome oficial ou mais conhecido do evento.",
            )}
          </div>
          {textField(
            "area",
            "event-area",
            "Local ou área",
            "Ex.: Auditório ou quadra",
          )}
          {field(
            "parkingLocation",
            "event-parking-location",
            "Estacionamento",
            <>
              <Controller
                control={control}
                name="parkingLocation"
                render={({ field: parking }) => (
                  <SelectField
                    aria-describedby={describedBy(
                      "event-parking-hint",
                      messages.parkingLocation &&
                        "event-parking-location-error",
                    )}
                    aria-invalid={Boolean(messages.parkingLocation)}
                    className="mt-2"
                    disabled={disabled}
                    id="event-parking-location"
                    name={parking.name}
                    onBlur={parking.onBlur}
                    onValueChange={parking.onChange}
                    options={eventParkingLocationOptions}
                    value={parking.value}
                  />
                )}
              />
              <p
                className="mt-1.5 text-sm text-text-muted"
                id="event-parking-hint"
              >
                Orienta a portaria, mas não libera a entrada.
              </p>
            </>,
          )}
          <div className="md:col-span-2 xl:col-span-4">
            <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
              {dateField("startsAtLocal", "event-start", "Início")}
              {dateField("endsAtLocal", "event-end", "Fim")}
              <label className="flex min-h-12 items-start gap-3 text-text md:col-span-2 xl:pt-8">
                <input
                  className="mt-0.5 size-5 shrink-0 accent-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
                  disabled={disabled}
                  type="checkbox"
                  {...register("overnightAllowed")}
                />
                <span>
                  <strong className="font-semibold">Permitir pernoite</strong>
                  <span className="block text-sm text-text-muted">
                    Os veículos podem permanecer após o horário do evento.
                  </span>
                </span>
              </label>
            </div>
            <p
              className="mt-1.5 text-sm text-text-muted"
              id="event-period-hint"
            >
              Use a data e a hora do campus. Depois do fim, a portaria não
              registra novas entradas pelo evento.
            </p>
            <FieldError id="event-period-error" message={periodMessage} />
          </div>
        </div>

        <fieldset
          aria-describedby="event-contact-hint"
          className="border-t border-line pt-5"
        >
          <legend className="float-left w-full text-xl font-bold text-text">
            Organizador
          </legend>
          <p className="clear-both text-text-muted" id="event-contact-hint">
            Informe ao menos um contato, o e-mail ou o telefone. Quem consulta o
            evento vê os dois.
          </p>
          {legacyContact && (
            <p
              className="mt-3 rounded-xl border border-warning-border bg-warning-surface px-4 py-3 text-warning-text"
              id="event-legacy-contact"
            >
              Contato atual: <strong>{legacyContact}</strong>. Não é um e-mail
              nem um telefone com DDD. Informe um contato válido para salvar.
            </p>
          )}
          <div className="mt-4 grid gap-5 md:grid-cols-3">
            {textField(
              "responsible",
              "event-responsible",
              "Responsável",
              "Ex.: Coordenação de Tecnologia",
              "Pessoa ou setor.",
            )}
            {field(
              "responsibleEmail",
              "event-responsible-email",
              "E-mail do organizador",
              <TextField
                aria-describedby={describedBy(
                  "event-contact-hint",
                  legacyContact && "event-legacy-contact",
                  messages.responsibleEmail && "event-responsible-email-error",
                )}
                aria-invalid={Boolean(messages.responsibleEmail)}
                autoCapitalize="none"
                autoComplete="off"
                className="mt-2"
                disabled={disabled}
                id="event-responsible-email"
                inputMode="email"
                maxLength={254}
                placeholder="nome@dominio.com"
                spellCheck={false}
                {...register("responsibleEmail", {
                  onChange: () => {
                    // The e-mail alone is enough, so the phone is not missing.
                    if (!getValues("responsiblePhone").trim())
                      clearErrors("responsiblePhone");
                  },
                })}
              />,
            )}
            {field(
              "responsiblePhone",
              "event-responsible-phone",
              "Telefone do organizador",
              <TextField
                aria-describedby={describedBy(
                  "event-responsible-phone-hint",
                  legacyContact && "event-legacy-contact",
                  messages.responsiblePhone && "event-responsible-phone-error",
                )}
                aria-invalid={Boolean(messages.responsiblePhone)}
                autoComplete="off"
                className="mt-2"
                disabled={disabled}
                id="event-responsible-phone"
                maxLength={30}
                placeholder="(81) 99999-0000"
                type="tel"
                {...register("responsiblePhone", {
                  onBlur: (blur: { target: { value: string } }) =>
                    setValue(
                      "responsiblePhone",
                      formatOrganizerPhone(blur.target.value),
                    ),
                })}
              />,
              "Fixo ou celular, com DDD.",
            )}
          </div>
        </fieldset>

        <EventVehicleRulesFields
          control={control}
          disabled={disabled}
          errors={errors}
          register={register}
          savedRules={event?.vehicleRules ?? []}
          serverErrors={serverErrors}
          setValue={setValue}
        />

        <div className="border-t border-line pt-5">
          {field(
            "notes",
            "event-notes",
            <>
              Observação{" "}
              <span className="font-normal text-text-muted">(opcional)</span>
            </>,
            <TextArea
              aria-describedby={describedBy(
                messages.notes && "event-notes-error",
              )}
              aria-invalid={Boolean(messages.notes)}
              className="mt-2"
              disabled={disabled}
              id="event-notes"
              maxLength={1000}
              placeholder="Orientações para a portaria."
              {...register("notes")}
            />,
          )}
        </div>

        <ActionFeedback
          focusOnChange={formLevelError}
          message={formError}
          tone="error"
        />
        {outdated && (
          <div>
            <Button disabled={disabled} onClick={onReload} variant="secondary">
              Carregar versão atual
            </Button>
            <p className="mt-1.5 text-text-muted">
              Ao carregar, o que você digitou neste formulário será descartado.
            </p>
          </div>
        )}
        <div className="flex flex-col-reverse gap-3 border-t border-line pt-5 sm:flex-row sm:justify-end">
          <Button disabled={disabled} onClick={onCancel} variant="secondary">
            Fechar formulário
          </Button>
          <Button className="px-7" disabled={disabled} type="submit">
            {disabled
              ? "Salvando…"
              : event
                ? "Salvar alterações"
                : "Criar autorização"}
          </Button>
        </div>
      </form>
    </section>
  );
}
