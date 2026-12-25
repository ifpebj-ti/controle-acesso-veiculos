import { zodResolver } from "@hookform/resolvers/zod";
import type { ReactNode } from "react";
import { useForm, useWatch } from "react-hook-form";

import { ActionFeedback } from "../../../components/ui/ActionFeedback";
import { Button } from "../../../components/ui/Button";
import { PlateBadge } from "../../vehicle-plates/PlateBadge";
import { Icon } from "../../../components/ui/Icon";
import { TextField } from "../../../components/ui/TextField";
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

const dateTimeFormatter = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
});

function vehicleLabel(usage: InstitutionalVehicleUsage) {
  return (
    usage.plate ?? usage.vehicleIdentification ?? `Veículo ${usage.vehicleId}`
  );
}

type RefusedReturnHandler = (
  usage: InstitutionalVehicleUsage,
  typedMileage: number,
  trigger: HTMLElement,
) => void;

interface ReturnFormProps {
  busy: boolean;
  correctionPending: boolean;
  formError: string | null;
  onCancel: () => void;
  onRefusedReturn: RefusedReturnHandler;
  onSubmit: (input: InstitutionalReturnInput) => Promise<void>;
  serverErrors: InstitutionalUsageServerErrors;
  usage: InstitutionalVehicleUsage;
}

function ReturnForm({
  busy,
  correctionPending,
  formError,
  onCancel,
  onRefusedReturn,
  onSubmit,
  serverErrors,
  usage,
}: ReturnFormProps) {
  const {
    control,
    formState: { errors, isSubmitting },
    handleSubmit,
    register,
  } = useForm<
    InstitutionalReturnFormInput,
    unknown,
    InstitutionalReturnFormValues
  >({
    defaultValues: { returnMileage: "" },
    resolver: zodResolver(
      institutionalReturnFormSchema(usage.departureMileage),
    ),
  });
  const disabled = busy || isSubmitting;
  const message = errors.returnMileage?.message ?? serverErrors.returnMileage;
  const typed = useWatch({ control, name: "returnMileage" }).trim();
  const typedMileage = Number(typed);
  const belowDeparture =
    Boolean(message) &&
    typed !== "" &&
    Number.isInteger(typedMileage) &&
    typedMileage >= 0 &&
    typedMileage < usage.departureMileage;

  return (
    <form
      className="mt-4 rounded-xl border border-line bg-surface-subtle p-4"
      noValidate
      onSubmit={handleSubmit(onSubmit)}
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
        min={usage.departureMileage}
        type="number"
        {...register("returnMileage")}
      />
      <p
        className="mt-1.5 text-sm text-text-muted"
        id={`usage-return-${usage.id}-hint`}
      >
        Na saída: {usage.departureMileage.toLocaleString("pt-BR")} km. Digite o
        que o painel mostra agora.
      </p>
      {message && (
        <p
          className="mt-1.5 text-sm text-danger-text"
          id={`usage-return-${usage.id}-error`}
        >
          {message}
        </p>
      )}
      {correctionPending ? (
        <p className="mt-4 rounded-xl border border-warning-border bg-warning-surface p-3 text-sm text-warning-text">
          {belowDeparture
            ? "A correção da saída já foi pedida. Espere a decisão para registrar este retorno."
            : "Há uma correção de quilometragem em análise. O retorno pode ser registrado agora, mas a correção terá de ser pedida de novo."}
        </p>
      ) : (
        belowDeparture && (
          <div className="mt-4 grid justify-items-start gap-3 rounded-xl border border-warning-border bg-warning-surface p-3 text-sm text-warning-text">
            <p>
              O painel mostra mesmo {typedMileage.toLocaleString("pt-BR")} km?
              Então a saída pode ter sido registrada errada.
            </p>
            <Button
              disabled={disabled}
              onClick={(event) =>
                onRefusedReturn(usage, typedMileage, event.currentTarget)
              }
              variant="secondary"
            >
              Pedir correção da saída
            </Button>
          </div>
        )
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
  onRefusedReturn: RefusedReturnHandler;
  onReturn: (input: InstitutionalReturnInput) => Promise<void>;
  pendingAction: string | null;
  /** Trips with a mileage correction waiting for a decision. */
  pendingCorrections: ReadonlySet<number>;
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
  onRefusedReturn,
  onReturn,
  pendingAction,
  pendingCorrections,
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
                          {dateTimeFormatter.format(
                            new Date(usage.departureAtUtc),
                          )}{" "}
                          · {usage.departureMileage.toLocaleString("pt-BR")} km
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
                    correctionPending={pendingCorrections.has(usage.id)}
                    formError={formError}
                    onCancel={onCloseReturn}
                    onRefusedReturn={onRefusedReturn}
                    onSubmit={onReturn}
                    serverErrors={serverErrors}
                    usage={usage}
                  />
                ) : (
                  <>
                    <Button
                      className="mt-5 w-full"
                      disabled={pendingAction !== null}
                      onClick={() => onOpenReturn(usage)}
                      type="button"
                    >
                      <Icon name="gate-open" size={20} /> Registrar retorno
                    </Button>
                    <div className="mt-2">{renderMileageAction(usage)}</div>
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
