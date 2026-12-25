import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";

import { ActionFeedback } from "../../../components/ui/ActionFeedback";
import { Button } from "../../../components/ui/Button";
import { PlateBadge } from "../../vehicle-plates/PlateBadge";
import { Icon } from "../../../components/ui/Icon";
import type { InstitutionalVehicle } from "../../institutional-vehicles";
import { getVehiclePresentation } from "../../access-records/model/vehicleTypePresentation";
import {
  institutionalReturnFormSchema,
  type InstitutionalReturnFormValues,
} from "../schemas/institutionalUsageSchemas";
import type {
  InstitutionalReturnInput,
  InstitutionalUsageServerErrors,
  InstitutionalVehicleUsage,
} from "../types";

const dateTimeFormatter = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
});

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
  } = useForm<InstitutionalReturnFormValues>({
    defaultValues: { returnMileage: usage.departureMileage },
    resolver: zodResolver(
      institutionalReturnFormSchema(usage.departureMileage),
    ),
  });
  const disabled = busy || isSubmitting;
  const message = errors.returnMileage?.message ?? serverErrors.returnMileage;

  return (
    <form
      className="mt-4 rounded-xl border border-brand-dark/15 bg-brand-soft/20 p-4"
      noValidate
      onSubmit={handleSubmit(onSubmit)}
    >
      <label
        className="text-sm font-semibold text-ink"
        htmlFor={`usage-return-${usage.id}`}
      >
        Quilometragem no retorno
      </label>
      <input
        aria-describedby={
          message
            ? `usage-return-${usage.id}-hint usage-return-${usage.id}-error`
            : `usage-return-${usage.id}-hint`
        }
        aria-invalid={Boolean(message)}
        autoFocus
        className="mt-2 min-h-12 w-full rounded-xl border border-border bg-surface px-4 outline-none focus:border-primary focus:ring-3 focus:ring-focus disabled:opacity-60"
        disabled={disabled}
        id={`usage-return-${usage.id}`}
        min={usage.departureMileage}
        type="number"
        {...register("returnMileage")}
      />
      <p
        className="mt-1.5 text-xs text-ink-soft"
        id={`usage-return-${usage.id}-hint`}
      >
        Deve ser igual ou superior aos {usage.departureMileage} km registrados
        na saída.
      </p>
      {message && (
        <p
          className="mt-1.5 text-sm text-red-800"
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
          {disabled ? "Registrando…" : "Confirmar retorno"}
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
          <p className="mt-1 text-sm text-ink-soft">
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
        <div className="mt-4 rounded-xl border border-dashed border-line bg-cream/40 p-10 text-center">
          <p className="mt-4 font-bold">Nenhum veículo institucional em uso</p>
          <p className="mt-1 text-sm text-ink-soft">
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
                      <h3 className="break-words text-lg font-bold text-ink">
                        {usage.plate ? (
                          <PlateBadge plate={usage.plate} />
                        ) : (
                          vehicleLabel(usage)
                        )}
                      </h3>
                    </div>
                    <p className="mt-1 text-xs font-semibold text-ink-soft">
                      {presentation.label}
                    </p>
                    <dl className="usage-active-card__details mt-3 grid gap-2 text-sm text-ink-soft">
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
                          {dateTimeFormatter.format(
                            new Date(usage.departureAtUtc),
                          )}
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
                  <Button
                    className="mt-5 w-full"
                    disabled={pendingAction !== null}
                    onClick={() => onOpenReturn(usage)}
                    type="button"
                  >
                    <Icon name="gate-open" size={20} /> Registrar retorno
                  </Button>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
