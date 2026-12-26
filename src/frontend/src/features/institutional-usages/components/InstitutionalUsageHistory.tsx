import type { ReactNode } from "react";

import type { InstitutionalDriver } from "../../institutional-drivers";
import type { InstitutionalVehicle } from "../../institutional-vehicles";
import { PlateBadge } from "../../vehicle-plates/PlateBadge";
import { formatVehiclePlateInput } from "../../vehicle-plates/vehiclePlate";
import { Icon } from "../../../components/ui/Icon";
import { SelectField } from "../../../components/ui/SelectField";
import { getVehiclePresentation } from "../../access-records/model/vehicleTypePresentation";
import type {
  InstitutionalUsageHistoryFilters,
  InstitutionalUsageHistoryFilterErrors,
  InstitutionalVehicleUsage,
  InstitutionalVehicleUsagePage,
} from "../types";

const fieldClass =
  "mt-2 min-h-11 w-full rounded-xl border border-border bg-surface px-3 text-sm text-text outline-none focus:border-primary focus:ring-3 focus:ring-focus disabled:opacity-60";
const dateTimeFormatter = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
});
const timeFormatter = new Intl.DateTimeFormat("pt-BR", {
  hour: "2-digit",
  minute: "2-digit",
});

function vehicleLabel(vehicle: InstitutionalVehicle) {
  return vehicle.plate ?? vehicle.identification ?? `Veículo ${vehicle.id}`;
}

function usageVehicleLabel(usage: InstitutionalVehicleUsage) {
  return (
    usage.plate ?? usage.vehicleIdentification ?? `Veículo ${usage.vehicleId}`
  );
}

function statusClass(status: InstitutionalVehicleUsage["status"]) {
  const tone =
    status === "EmUso"
      ? "border-success-border bg-success-surface text-success-text"
      : "border-line bg-surface-subtle text-text-muted";
  return `rounded-full border px-3 py-1 text-xs font-bold ${tone}`;
}

interface InstitutionalUsageHistoryProps {
  catalogsReady: boolean;
  draft: InstitutionalUsageHistoryFilters;
  drivers: InstitutionalDriver[];
  errorMessage: string | null;
  onApply: () => void;
  onChange: (next: InstitutionalUsageHistoryFilters) => void;
  onClear: () => void;
  onPageChange: (page: number) => void;
  onRetry: () => void;
  page: InstitutionalVehicleUsagePage | null;
  periodError: string | null;
  renderMileageAction: (usage: InstitutionalVehicleUsage) => ReactNode;
  serverErrors: InstitutionalUsageHistoryFilterErrors;
  status: "idle" | "loading" | "ready" | "error" | "denied";
  vehicles: InstitutionalVehicle[];
}

export function InstitutionalUsageHistory({
  catalogsReady,
  draft,
  drivers,
  errorMessage,
  onApply,
  onChange,
  onClear,
  onPageChange,
  onRetry,
  page,
  periodError,
  renderMileageAction,
  serverErrors,
  status,
  vehicles,
}: InstitutionalUsageHistoryProps) {
  const disabled = status === "loading";
  const periodMessage = periodError ?? serverErrors.period;
  const periodDescription = periodMessage
    ? "usage-history-period-hint usage-history-period-error"
    : "usage-history-period-hint";

  return (
    <section
      aria-busy={status === "loading"}
      aria-labelledby="institutional-history-title"
      className="institutional-catalog mt-7"
    >
      <div className="usage-history-heading flex items-start gap-3 pb-4">
        <div>
          <h2 className="text-xl font-bold" id="institutional-history-title">
            Histórico de utilizações
          </h2>
          <p className="mt-1 text-sm text-text-muted">
            Consulte as saídas e os retornos registrados da frota institucional.
          </p>
        </div>
      </div>

      <form
        className="filter-panel grid gap-4 p-4 sm:grid-cols-2 sm:p-5 xl:grid-cols-4"
        onSubmit={(event) => {
          event.preventDefault();
          onApply();
        }}
      >
        <div>
          <label className="text-sm font-semibold" htmlFor="usage-history-from">
            Início do período
          </label>
          <input
            aria-describedby={periodDescription}
            aria-invalid={Boolean(periodMessage)}
            className={fieldClass}
            disabled={disabled}
            id="usage-history-from"
            onChange={(event) =>
              onChange({ ...draft, fromUtc: event.target.value })
            }
            type="datetime-local"
            value={draft.fromUtc}
          />
        </div>
        <div>
          <label className="text-sm font-semibold" htmlFor="usage-history-to">
            Fim do período
          </label>
          <input
            aria-describedby={periodDescription}
            aria-invalid={Boolean(periodMessage)}
            className={fieldClass}
            disabled={disabled}
            id="usage-history-to"
            onChange={(event) =>
              onChange({ ...draft, toUtc: event.target.value })
            }
            type="datetime-local"
            value={draft.toUtc}
          />
        </div>
        <div>
          <label
            className="text-sm font-semibold"
            htmlFor="usage-history-plate"
          >
            Placa
          </label>
          <input
            aria-describedby={
              serverErrors.plate ? "usage-history-plate-error" : undefined
            }
            aria-invalid={Boolean(serverErrors.plate)}
            className={fieldClass}
            disabled={disabled}
            id="usage-history-plate"
            onChange={(event) =>
              onChange({
                ...draft,
                plate: formatVehiclePlateInput(event.target.value),
              })
            }
            placeholder="Ex.: TST1A23"
            value={draft.plate}
          />
          {serverErrors.plate && (
            <p
              className="mt-1.5 text-sm text-danger-text"
              id="usage-history-plate-error"
              role="alert"
            >
              {serverErrors.plate}
            </p>
          )}
        </div>
        <div>
          <label
            className="text-sm font-semibold"
            htmlFor="usage-history-identification"
          >
            Identificação da frota
          </label>
          <input
            aria-describedby={
              serverErrors.vehicleIdentification
                ? "usage-history-identification-error"
                : undefined
            }
            aria-invalid={Boolean(serverErrors.vehicleIdentification)}
            className={fieldClass}
            disabled={disabled}
            id="usage-history-identification"
            maxLength={100}
            onChange={(event) =>
              onChange({
                ...draft,
                vehicleIdentification: event.target.value,
              })
            }
            placeholder="Ex.: FROTA-TESTE-01"
            value={draft.vehicleIdentification}
          />
          {serverErrors.vehicleIdentification && (
            <p
              className="mt-1.5 text-sm text-danger-text"
              id="usage-history-identification-error"
              role="alert"
            >
              {serverErrors.vehicleIdentification}
            </p>
          )}
        </div>
        <div>
          <label
            className="text-sm font-semibold"
            htmlFor="usage-history-vehicle"
          >
            Veículo ativo
          </label>
          <SelectField
            aria-describedby={
              serverErrors.vehicleId ? "usage-history-vehicle-error" : undefined
            }
            aria-invalid={Boolean(serverErrors.vehicleId)}
            className={fieldClass}
            disabled={disabled || !catalogsReady}
            id="usage-history-vehicle"
            onValueChange={(value) =>
              onChange({
                ...draft,
                vehicleId: value ? Number(value) : undefined,
              })
            }
            options={[
              { label: "Todos", value: "" },
              ...vehicles.map((vehicle) => ({
                label: vehicleLabel(vehicle),
                value: String(vehicle.id),
              })),
            ]}
            value={draft.vehicleId ? String(draft.vehicleId) : ""}
          />
          {serverErrors.vehicleId && (
            <p
              className="mt-1.5 text-sm text-danger-text"
              id="usage-history-vehicle-error"
              role="alert"
            >
              {serverErrors.vehicleId}
            </p>
          )}
        </div>
        <div>
          <label
            className="text-sm font-semibold"
            htmlFor="usage-history-driver"
          >
            Motorista ativo
          </label>
          <SelectField
            aria-describedby={
              serverErrors.driverId ? "usage-history-driver-error" : undefined
            }
            aria-invalid={Boolean(serverErrors.driverId)}
            className={fieldClass}
            disabled={disabled || !catalogsReady}
            id="usage-history-driver"
            onValueChange={(value) =>
              onChange({
                ...draft,
                driverId: value ? Number(value) : undefined,
              })
            }
            options={[
              { label: "Todos", value: "" },
              ...drivers.map((driver) => ({
                label: driver.name,
                value: String(driver.personId),
              })),
            ]}
            value={draft.driverId ? String(draft.driverId) : ""}
          />
          {serverErrors.driverId && (
            <p
              className="mt-1.5 text-sm text-danger-text"
              id="usage-history-driver-error"
              role="alert"
            >
              {serverErrors.driverId}
            </p>
          )}
        </div>
        <div>
          <label
            className="text-sm font-semibold"
            htmlFor="usage-history-mileage"
          >
            Quilometragem
          </label>
          <SelectField
            className={fieldClass}
            disabled={disabled}
            id="usage-history-mileage"
            onValueChange={(value) =>
              onChange({
                ...draft,
                mileageUnderReview: value ? true : undefined,
              })
            }
            options={[
              { label: "Todas", value: "" },
              { label: "Em revisão", value: "review" },
            ]}
            value={draft.mileageUnderReview ? "review" : ""}
          />
        </div>
        <div className="flex items-end gap-2">
          <button
            className="ui-button ui-button--primary flex-1"
            disabled={disabled}
            type="submit"
          >
            Aplicar filtros
          </button>
          <button
            className="ui-button ui-button--secondary"
            disabled={disabled}
            onClick={onClear}
            type="button"
          >
            Limpar
          </button>
        </div>
        <p
          className="text-xs text-text-muted sm:col-span-2 xl:col-span-4"
          id="usage-history-period-hint"
        >
          Informe data e hora locais em um intervalo máximo de 366 dias.
        </p>
        {periodMessage && (
          <p
            className="text-sm font-semibold text-danger-text sm:col-span-2 xl:col-span-4"
            id="usage-history-period-error"
            role="alert"
          >
            {periodMessage}
          </p>
        )}
      </form>

      <div
        aria-label="Viagens encontradas"
        className="scroll-mt-24"
        id="institutional-history-results"
        role="group"
        tabIndex={-1}
      >
        {status === "error" && errorMessage ? (
          <div
            className="mt-4 rounded-xl border border-danger-border bg-danger-surface p-5 text-sm text-danger-text"
            role="alert"
          >
            <p>{errorMessage}</p>
            <button
              className="ui-button ui-button--secondary mt-4"
              onClick={onRetry}
              type="button"
            >
              Tentar novamente
            </button>
          </div>
        ) : status === "loading" ? (
          <div className="p-10 text-center" role="status">
            Carregando histórico institucional…
          </div>
        ) : status === "ready" && page ? (
          <>
            {page.items.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-line bg-surface-subtle p-10 text-center">
                <p className="mt-4 font-bold">Nenhuma utilização encontrada</p>
                <p className="mt-1 text-sm text-text-muted">
                  Revise os filtros e consulte novamente.
                </p>
              </div>
            ) : (
              <>
                <div className="mt-4 grid gap-4 2xl:hidden">
                  {page.items.map((usage) => {
                    const distance =
                      usage.returnMileage === null
                        ? null
                        : usage.returnMileage < usage.departureMileage
                          ? "Em revisão"
                          : `${usage.returnMileage - usage.departureMileage} km`;
                    return (
                      <article
                        className="usage-history-card rounded-xl border border-line p-5"
                        key={usage.id}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <p className="text-xs font-bold text-text">
                              {usage.plate ? (
                                <PlateBadge plate={usage.plate} />
                              ) : (
                                usageVehicleLabel(usage)
                              )}
                            </p>
                            <h3 className="mt-1 text-lg font-bold">
                              {usage.driverName}
                            </h3>
                          </div>
                          <span className={statusClass(usage.status)}>
                            {usage.status === "EmUso" ? "Em uso" : "Concluído"}
                          </span>
                        </div>
                        <p className="mt-4 break-words text-sm font-semibold">
                          {usage.itinerary}
                        </p>
                        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                          <div>
                            <dt className="text-text-muted">Saída</dt>
                            <dd>
                              {dateTimeFormatter.format(
                                new Date(usage.departureAtUtc),
                              )}{" "}
                              — {usage.departureMileage} km
                            </dd>
                          </div>
                          <div>
                            <dt className="text-text-muted">Retorno</dt>
                            <dd>
                              {usage.returnAtUtc && usage.returnMileage !== null
                                ? `${dateTimeFormatter.format(new Date(usage.returnAtUtc))} — ${usage.returnMileage} km`
                                : "Ainda não registrado"}
                            </dd>
                          </div>
                          {distance !== null && (
                            <div className="sm:col-span-2">
                              <dt className="text-text-muted">
                                Distância registrada
                              </dt>
                              <dd className="font-bold">{distance}</dd>
                            </div>
                          )}
                        </dl>
                        <div className="mt-3 empty:hidden">
                          {renderMileageAction(usage)}
                        </div>
                      </article>
                    );
                  })}
                </div>
                <div className="usage-history-table-shell hidden overflow-x-auto 2xl:block">
                  <table className="w-full min-w-[70rem] border-collapse text-left text-sm">
                    <caption className="sr-only">
                      Histórico de utilizações da frota institucional
                    </caption>
                    <thead>
                      <tr className="usage-history-table-heading border-y border-line bg-surface-subtle text-xs text-text-muted">
                        <th className="px-5 py-3" scope="col">
                          Data e hora
                        </th>
                        <th className="px-4 py-3" scope="col">
                          Veículo
                        </th>
                        <th className="px-4 py-3" scope="col">
                          Motorista
                        </th>
                        <th className="px-4 py-3" scope="col">
                          Itinerário
                        </th>
                        <th className="px-4 py-3" scope="col">
                          Saída
                        </th>
                        <th className="px-4 py-3" scope="col">
                          Retorno
                        </th>
                        <th className="px-5 py-3" scope="col">
                          Situação
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {page.items.map((usage) => {
                        const vehicle = vehicles.find(
                          (item) => item.id === usage.vehicleId,
                        );
                        const presentation = getVehiclePresentation(
                          vehicle?.vehicleType,
                        );
                        return (
                          <tr
                            className="usage-history-table-row border-b border-line last:border-0"
                            key={usage.id}
                          >
                            <td className="px-5 py-4 whitespace-nowrap text-text-muted">
                              {dateTimeFormatter.format(
                                new Date(usage.departureAtUtc),
                              )}
                            </td>
                            <td className="px-4 py-4">
                              <div className="flex items-center gap-3">
                                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-surface-subtle text-primary">
                                  <Icon name={presentation.icon} size={19} />
                                </span>
                                <span>
                                  <strong className="block text-text">
                                    {usageVehicleLabel(usage)}
                                  </strong>
                                  <small className="text-text-muted">
                                    {presentation.label}
                                  </small>
                                </span>
                              </div>
                            </td>
                            <td className="px-4 py-4 text-text-muted">
                              {usage.driverName}
                            </td>
                            <td className="max-w-72 px-4 py-4 text-text-muted">
                              <span className="line-clamp-2">
                                {usage.itinerary}
                              </span>
                            </td>
                            <td className="px-4 py-4 whitespace-nowrap text-text-muted">
                              {timeFormatter.format(
                                new Date(usage.departureAtUtc),
                              )}
                              <small className="block">
                                {usage.departureMileage} km
                              </small>
                            </td>
                            <td className="px-4 py-4 whitespace-nowrap text-text-muted">
                              {usage.returnAtUtc &&
                              usage.returnMileage !== null ? (
                                <>
                                  {timeFormatter.format(
                                    new Date(usage.returnAtUtc),
                                  )}
                                  <small className="block">
                                    {usage.returnMileage} km
                                  </small>
                                </>
                              ) : (
                                "—"
                              )}
                            </td>
                            <td className="px-5 py-4">
                              <span className={statusClass(usage.status)}>
                                {usage.status === "EmUso"
                                  ? "Em uso"
                                  : "Concluído"}
                              </span>
                              <div className="mt-2 empty:hidden">
                                {renderMileageAction(usage)}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
            <div className="institutional-catalog__footer flex flex-wrap items-center justify-between gap-3 pt-4">
              <p aria-live="polite" className="text-sm text-text-muted">
                {page.totalCount} utilização(ões) encontrada(s)
              </p>
              <p className="text-xs font-semibold text-text-muted">
                Página {page.page} de {Math.max(page.totalPages, 1)}
              </p>
            </div>
            {page.totalPages > 1 && (
              <nav
                aria-label="Paginação do histórico institucional"
                className="flex items-center justify-between pt-4"
              >
                <button
                  className="ui-button ui-button--secondary"
                  disabled={page.page <= 1}
                  onClick={() => onPageChange(page.page - 1)}
                  type="button"
                >
                  Anterior
                </button>
                <button
                  className="ui-button ui-button--secondary"
                  disabled={page.page >= page.totalPages}
                  onClick={() => onPageChange(page.page + 1)}
                  type="button"
                >
                  Próxima
                </button>
              </nav>
            )}
          </>
        ) : null}
      </div>
    </section>
  );
}
