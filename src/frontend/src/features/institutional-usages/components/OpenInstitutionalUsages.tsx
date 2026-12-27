import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useRef, type ReactNode } from "react";
import { useForm } from "react-hook-form";

import { ActionFeedback } from "../../../components/ui/ActionFeedback";
import { Button } from "../../../components/ui/Button";
import { PlateBadge } from "../../vehicle-plates/PlateBadge";
import { Icon } from "../../../components/ui/Icon";
import { TextField } from "../../../components/ui/TextField";
import { formatCampusDateTime } from "../../../lib/campusTime";
import type { InstitutionalVehicle } from "../../institutional-vehicles";
import { getVehiclePresentation } from "../../access-records/model/vehicleTypePresentation";
import {
  institutionalReturnFormSchema,
  type InstitutionalReturnFormInput,
  type InstitutionalReturnFormValues,
} from "../schemas/institutionalUsageSchemas";
import type {
  InstitutionalReturnInput,
  InstitutionalUsageServerErrors,
  InstitutionalVehicleUsage,
} from "../types";

function vehicleLabel(usage: InstitutionalVehicleUsage) {
  return (
    usage.plate ?? usage.vehicleIdentification ?? `Veículo ${usage.vehicleId}`
  );
}

interface ReturnFormProps {
  busy: boolean;
  formError: string | null;
  onCancel: () => void;
  onSubmit: (input: InstitutionalReturnInput) => Promise<void>;
  serverErrors: InstitutionalUsageServerErrors;
  usage: InstitutionalVehicleUsage;
}

function ReturnForm({
  busy,
  formError,
  onCancel,
  onSubmit,
  serverErrors,
  usage,
}: ReturnFormProps) {
  const {
    formState: { errors, isSubmitting },
    handleSubmit,
    register,
  } = useForm<
    InstitutionalReturnFormInput,
    unknown,
    InstitutionalReturnFormValues
  >({
    defaultValues: { returnMileage: String(usage.departureMileage) },
    resolver: zodResolver(institutionalReturnFormSchema),
  });
  const disabled = busy || isSubmitting;
  const message = errors.returnMileage?.message ?? serverErrors.returnMileage;
  const fieldId = `usage-return-${usage.id}`;
  const formRef = useRef<HTMLFormElement>(null);
  const wasDisabled = useRef(false);

  useEffect(() => {
    // Back from the question or from a refusal, the number is what to fix.
    if (wasDisabled.current && !disabled)
      window.requestAnimationFrame(() => {
        const { activeElement, body } = document;
        // A late answer does not take the focus from another field.
        if (
          activeElement === null ||
          activeElement === body ||
          formRef.current?.contains(activeElement)
        )
          document.getElementById(fieldId)?.focus();
      });
    wasDisabled.current = disabled;
  }, [disabled, fieldId]);

  return (
    <form
      className="mt-4 rounded-xl border border-line bg-surface-subtle p-4"
      noValidate
      onSubmit={handleSubmit(onSubmit)}
      ref={formRef}
    >
      <label className="field-label" htmlFor={`usage-return-${usage.id}`}>
        Quilometragem no retorno <span className="text-danger-text">*</span>
      </label>
      <TextField
        aria-describedby={
          message
            ? `usage-return-${usage.id}-hint usage-return-${usage.id}-error`
            : `usage-return-${usage.id}-hint`
        }
        aria-invalid={Boolean(message)}
        autoFocus
        className="mt-2"
        disabled={disabled}
        id={`usage-return-${usage.id}`}
        inputMode="numeric"
        // A number field cannot place the caret.
        onFocus={({ currentTarget: field }) =>
          window.requestAnimationFrame(() =>
            field.setSelectionRange(field.value.length, field.value.length),
          )
        }
        type="text"
        {...register("returnMileage")}
      />
      <p
        className="mt-1.5 text-sm text-text-muted"
        id={`usage-return-${usage.id}-hint`}
      >
        Na saída: {usage.departureMileage.toLocaleString("pt-BR")} km, já
        preenchida. Troque os últimos dígitos pelos do painel.
      </p>
      {message && (
        <p
          className="mt-1.5 text-sm text-danger-text"
          id={`usage-return-${usage.id}-error`}
        >
          {message}
        </p>
      )}
      <ActionFeedback
        className="mt-4 font-semibold"
        message={formError}
        tone="error"
      />
      <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button
          disabled={disabled}
          onClick={onCancel}
          type="button"
          variant="secondary"
        >
          Cancelar
        </Button>
        <Button disabled={disabled} type="submit">
          {busy ? "Registrando…" : "Confirmar retorno"}
        </Button>
      </div>
    </form>
  );
}

interface OpenInstitutionalUsagesProps {
  formError: string | null;
  onCloseReturn: () => void;
  onOpenReturn: (usage: InstitutionalVehicleUsage) => void;
  onReturn: (input: InstitutionalReturnInput) => Promise<void>;
  pendingAction: string | null;
  readOnly: boolean;
  renderMileageAction: (usage: InstitutionalVehicleUsage) => ReactNode;
  returningUsage: InstitutionalVehicleUsage | null;
  serverErrors: InstitutionalUsageServerErrors;
  status: "idle" | "loading" | "ready" | "error" | "denied";
  usages: InstitutionalVehicleUsage[];
  vehicles: InstitutionalVehicle[];
}

export function OpenInstitutionalUsages({
  formError,
  onCloseReturn,
  onOpenReturn,
  onReturn,
  pendingAction,
  readOnly,
  renderMileageAction,
  returningUsage,
  serverErrors,
  status,
  usages,
  vehicles,
}: OpenInstitutionalUsagesProps) {
  return (
    <section
      aria-busy={status === "loading"}
      aria-labelledby="open-institutional-title"
      className="institutional-catalog mt-7"
    >
      <div className="usage-active-heading flex flex-wrap items-start gap-3 pb-4">
        <div>
          <h2 className="text-xl font-bold" id="open-institutional-title">
            Veículos em uso
          </h2>
          <p className="mt-1 text-sm text-text-muted">
            Veículos que estão com saída registrada e ainda não retornaram.
          </p>
        </div>
        {status === "ready" && (
          <p
            aria-live="polite"
            className="ml-auto rounded-full bg-success-surface px-3 py-1 text-xs font-bold text-success-text"
          >
            {usages.length} veículo(s) aguardando retorno
          </p>
        )}
      </div>

      {status === "loading" ? (
        <div className="p-10 text-center" role="status">
          Carregando veículos em uso…
        </div>
      ) : status !== "ready" ? null : usages.length === 0 ? (
        <div className="mt-4 rounded-xl border border-dashed border-line bg-surface-subtle p-10 text-center">
          <p className="mt-4 font-bold">Nenhum veículo institucional em uso</p>
          <p className="mt-1 text-sm text-text-muted">
            Uma saída registrada aparecerá aqui até a confirmação do retorno.
          </p>
        </div>
      ) : (
        <div className="usage-active-grid grid gap-4  xl:grid-cols-2">
          {usages.map((usage) => {
            const vehicle = vehicles.find(
              (item) => item.id === usage.vehicleId,
            );
            const presentation = getVehiclePresentation(vehicle?.vehicleType);

            return (
              <article
                className="usage-active-card rounded-xl border border-line bg-surface p-5"
                data-vehicle-kind={presentation.kind}
                key={usage.id}
              >
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="break-words text-lg font-bold text-text">
                        {usage.plate ? (
                          <PlateBadge plate={usage.plate} />
                        ) : (
                          vehicleLabel(usage)
                        )}
                      </h3>
                    </div>
                    <p className="mt-1 text-xs font-semibold text-text-muted">
                      {presentation.label}
                    </p>
                    <dl className="usage-active-card__details mt-3 grid gap-2 text-sm text-text-muted">
                      <div className="flex items-start gap-2">
                        <Icon
                          className="mt-0.5 shrink-0 text-primary"
                          name="user"
                          size={16}
                        />
                        <dt className="sr-only">Motorista</dt>
                        <dd className="break-words text-base font-bold text-text">
                          {usage.driverName}
                        </dd>
                      </div>
                      <div className="flex items-start gap-2">
                        <Icon
                          className="mt-0.5 shrink-0 text-primary"
                          name="calendar"
                          size={16}
                        />
                        <dt className="sr-only">Saída</dt>
                        <dd className="font-semibold tabular-nums text-text">
                          {formatCampusDateTime(usage.departureAtUtc)} ·{" "}
                          {usage.departureMileage.toLocaleString("pt-BR")} km
                        </dd>
                      </div>
                      <div className="flex items-start gap-2">
                        <Icon
                          className="mt-0.5 shrink-0 text-primary"
                          name="history"
                          size={16}
                        />
                        <dt className="sr-only">Itinerário</dt>
                        <dd className="break-words">{usage.itinerary}</dd>
                      </div>
                    </dl>
                  </div>
                  <Icon
                    className="shrink-0 text-text-muted"
                    name={presentation.icon}
                    size={72}
                  />
                </div>
                {returningUsage?.id === usage.id ? (
                  <ReturnForm
                    busy={pendingAction !== null}
                    formError={formError}
                    onCancel={onCloseReturn}
                    onSubmit={onReturn}
                    serverErrors={serverErrors}
                    usage={usage}
                  />
                ) : (
                  <>
                    {!readOnly && (
                      <Button
                        className="mt-5 w-full"
                        disabled={pendingAction !== null}
                        onClick={() => onOpenReturn(usage)}
                        type="button"
                      >
                        <Icon name="gate-open" size={20} /> Registrar retorno
                      </Button>
                    )}
                    <div className="mt-2 empty:hidden">
                      {renderMileageAction(usage)}
                    </div>
                  </>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
