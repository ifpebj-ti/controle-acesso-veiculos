import { Button } from "../../../components/ui/Button";
import { Icon } from "../../../components/ui/Icon";
import { StatusBadge } from "../../../components/ui/StatusBadge";
import { eventParkingLocationLabel } from "../model/parkingLocations";
import { sumOccupancy, vehicleRuleName } from "../model/vehicleRules";
import {
  formatCampusDateTime,
  formatCampusTime,
} from "../../../lib/campusTime";
import type { EventAuthorization } from "../types";
import type { CurrentEventAuthorizationsStatus } from "../hooks/useCurrentEventAuthorizations";
import { EventOrganizerContact } from "./EventOrganizerContact";

interface EventAuthorizationSelectorProps {
  errorMessage: string | null;
  events: EventAuthorization[];
  isRefreshing?: boolean;
  onRetry: () => void;
  onSelect: (event: EventAuthorization | null) => void;
  /** When the free slots were read. Absent for a sheet of paper of the past. */
  readAt?: number | null;
  selectedId: number | null;
  selectionError?: string;
  status: CurrentEventAuthorizationsStatus;
}

type VehicleRule = EventAuthorization["vehicleRules"][number];

function slotsText(free: number, limit: number) {
  if (free === 0) return "Sem vagas agora";
  return `${free} de ${limit} ${limit === 1 ? "vaga livre" : "vagas livres"} agora`;
}

function fullRuleReason(rule: VehicleRule) {
  if (rule.plate) return "Sem vaga: este veículo já está no campus.";
  return rule.quantity === 1
    ? "Sem vaga: o único veículo permitido está no campus agora."
    : `Sem vaga: os ${rule.quantity} veículos permitidos estão no campus agora.`;
}

export function EventAuthorizationSelector({
  errorMessage,
  events,
  isRefreshing = false,
  onRetry,
  onSelect,
  readAt = null,
  selectedId,
  selectionError,
  status,
}: EventAuthorizationSelectorProps) {
  const selectionDescription = [
    "event-authorization-guidance",
    selectionError ? "eventAuthorizationId-error" : null,
  ]
    .filter(Boolean)
    .join(" ");

  if (status === "loading" || status === "idle") {
    return (
      <div
        aria-busy="true"
        className="rounded-xl border border-line bg-surface-subtle p-5"
        role="status"
      >
        Consultando autorizações vigentes…
      </div>
    );
  }

  if (status === "error" || status === "contract-error") {
    return (
      <div
        className="rounded-xl border border-danger-border bg-danger-surface p-4 text-sm text-danger-text"
        role="alert"
      >
        <p>{errorMessage}</p>
        <p className="mt-2">
          Você ainda pode registrar uma entrada comum sem vincular um evento.
        </p>
        <Button
          className="mt-3"
          onClick={onRetry}
          type="button"
          variant="secondary"
        >
          Tentar novamente
        </Button>
      </div>
    );
  }

  if (status === "denied") {
    return (
      <div
        className="rounded-xl border border-warning-border bg-warning-surface p-4 text-sm text-warning-text"
        role="alert"
      >
        <p>{errorMessage}</p>
        <p className="mt-2">
          A entrada comum continua disponível sem associação de evento.
        </p>
      </div>
    );
  }

  const reading = readAt !== null && (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <p className="text-sm text-text-muted">
        Vagas conferidas às {formatCampusTime(readAt)}
      </p>
      <Button
        onClick={() => {
          if (!isRefreshing) onRetry();
        }}
        variant="secondary"
      >
        <Icon
          className={
            isRefreshing ? "animate-spin motion-reduce:animate-none" : ""
          }
          name="refresh"
          size={18}
        />
        {isRefreshing ? "Atualizando…" : "Atualizar autorizações"}
      </Button>
      {errorMessage && (
        <p
          className="basis-full text-sm font-semibold text-danger-text"
          role="alert"
        >
          {errorMessage} O que aparece aqui é da última conferência.
        </p>
      )}
    </div>
  );

  // With one chosen, the list stays, because that is where the choice is undone.
  if (status === "empty" && selectedId === null) {
    return (
      <div className="rounded-xl border border-dashed border-line bg-surface-subtle p-5 text-sm text-text-muted">
        <p className="font-bold text-text">
          Nenhuma autorização vigente disponível
        </p>
        <p className="mb-3 mt-1">
          Registre a entrada normalmente ou atualize a consulta.
        </p>
        {reading || (
          <Button onClick={onRetry} type="button" variant="secondary">
            Atualizar autorizações
          </Button>
        )}
      </div>
    );
  }

  return (
    <fieldset
      aria-describedby={selectionDescription}
      aria-invalid={Boolean(selectionError)}
      className="space-y-3"
    >
      <legend className="sr-only">Autorizações vigentes</legend>
      <p className="sr-only" id="event-authorization-guidance">
        Nenhuma autorização é selecionada automaticamente. O sistema confere a
        autorização escolhida no momento do registro.
      </p>
      {reading}
      {selectionError && (
        <p className="text-sm text-danger-text" id="eventAuthorizationId-error">
          {selectionError}
        </p>
      )}

      <label
        className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-focus ${
          selectedId === null
            ? "border-border-strong bg-surface"
            : "border-border bg-surface hover:bg-surface-subtle"
        }`}
      >
        <input
          className="mt-1 size-5 shrink-0 accent-primary"
          checked={selectedId === null}
          name="event-authorization"
          onChange={() => onSelect(null)}
          type="radio"
        />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center justify-between gap-2">
            <strong className="block text-text">
              Sem autorização de evento
            </strong>
            <span className="rounded-full border border-line bg-surface-subtle px-2.5 py-1 text-xs font-bold text-text-muted">
              Padrão
            </span>
          </span>
          <span className="mt-1 block text-sm text-text-muted">
            Use para uma entrada comum, sem vínculo com evento.
          </span>
        </span>
      </label>

      {events.map((event) => {
        const { free, limit } = sumOccupancy(event.vehicleRules);
        return (
          <div
            className={`rounded-xl border bg-surface ${
              selectedId === event.id ? "border-border-strong" : "border-border"
            }`}
            key={event.id}
          >
            <label className="flex cursor-pointer items-start gap-3 rounded-xl p-4 focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-focus hover:bg-surface-subtle">
              <input
                className="mt-1 size-5 shrink-0 accent-primary"
                checked={selectedId === event.id}
                name="event-authorization"
                onChange={() => onSelect(event)}
                type="radio"
              />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center justify-between gap-2">
                  <strong className="text-lg text-text">{event.name}</strong>
                  <StatusBadge
                    label={slotsText(free, limit)}
                    tone={free === 0 ? "warning" : "neutral"}
                  />
                </span>
                <span className="mt-1 block text-text-muted">
                  {formatCampusDateTime(event.startsAtUtc)} até{" "}
                  {formatCampusDateTime(event.endsAtUtc)}
                </span>
              </span>
            </label>

            <div className="space-y-4 px-4 pb-4 sm:pl-12">
              <div>
                <p className="font-semibold text-text">Veículos autorizados</p>
                <ul className="mt-1 divide-y divide-line">
                  {event.vehicleRules.map((rule) => {
                    const full = rule.remainingQuantity === 0;
                    return (
                      <li
                        className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2"
                        data-full={full || undefined}
                        key={rule.id}
                      >
                        <span
                          className={
                            full ? "text-text-muted" : "font-semibold text-text"
                          }
                        >
                          {vehicleRuleName(rule)}
                        </span>
                        {full ? (
                          <span className="inline-flex items-start gap-1.5 font-semibold text-warning-text">
                            <Icon
                              className="mt-0.5 shrink-0"
                              name="lock"
                              size={18}
                            />
                            {fullRuleReason(rule)}
                          </span>
                        ) : (
                          <span className="text-text-muted">
                            {slotsText(rule.remainingQuantity, rule.quantity)}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
              <div className="fact-list sm:grid-cols-2">
                <p>
                  <Icon name="dashboard" size={18} />
                  <span>Área: {event.area}</span>
                </p>
                <p>
                  <Icon name="car" size={18} />
                  <span>
                    Estacionamento:{" "}
                    {eventParkingLocationLabel(event.parkingLocation)}
                  </span>
                </p>
                <p>
                  <Icon name="user" size={18} />
                  <span>Responsável: {event.responsible}</span>
                </p>
              </div>
              <EventOrganizerContact event={event} />
              <p className="text-sm text-text-muted">
                O estacionamento informado não libera a entrada automaticamente.
                Confira e registre este acesso normalmente.
              </p>
            </div>
          </div>
        );
      })}
    </fieldset>
  );
}
