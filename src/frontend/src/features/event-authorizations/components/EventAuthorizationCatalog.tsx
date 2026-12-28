import { ContentState } from "../../../components/ui/ContentState";
import { Button } from "../../../components/ui/Button";
import { Icon } from "../../../components/ui/Icon";
import { StatusBadge } from "../../../components/ui/StatusBadge";
import { eventParkingLocationLabel } from "../model/parkingLocations";
import {
  entriesText,
  occupancyText,
  sumOccupancy,
  vehicleRuleName,
} from "../model/vehicleRules";
import {
  campusDay,
  campusTimeZone,
  formatCampusDateTime,
} from "../../../lib/campusTime";
import { currentInstant } from "../../../services/serverTime";
import type { EventAuthorization, EventAuthorizationPage } from "../types";
import { EventOrganizerContact } from "./EventOrganizerContact";

const monthFormatter = new Intl.DateTimeFormat("pt-BR", {
  month: "short",
  timeZone: campusTimeZone,
});

function eventStatus(event: EventAuthorization) {
  if (!event.active)
    return {
      key: "cancelled",
      label: "Cancelado",
      tone: "danger" as const,
    };
  const now = currentInstant();
  if (Date.parse(event.startsAtUtc) > now)
    return {
      key: "scheduled",
      label: "Agendado",
      tone: "neutral" as const,
    };
  if (Date.parse(event.endsAtUtc) >= now)
    return {
      key: "active",
      label: "Em vigor",
      tone: "success" as const,
    };
  return { key: "ended", label: "Encerrado", tone: "warning" as const };
}

interface EventAuthorizationCatalogProps {
  canManage: boolean;
  onCancel: (event: EventAuthorization) => void;
  onEdit: (event: EventAuthorization) => void;
  onPageChange: (page: number) => void;
  page: EventAuthorizationPage | null;
  pendingAction: string | null;
  status: "loading" | "ready" | "error";
}

export function EventAuthorizationCatalog({
  canManage,
  onCancel,
  onEdit,
  onPageChange,
  page,
  pendingAction,
  status,
}: EventAuthorizationCatalogProps) {
  return (
    <div aria-busy={status === "loading"}>
      {status === "loading" ? (
        <ContentState
          className="mt-4 "
          title="Carregando autorizações de eventos…"
          variant="loading"
        />
      ) : status === "error" ? null : page && page.items.length === 0 ? (
        <>
          <ContentState
            className="mt-4 "
            description={
              canManage
                ? "Revise os filtros ou cadastre uma nova autorização."
                : "Revise os filtros."
            }
            icon="calendar"
            title="Nenhuma autorização encontrada"
            variant="empty"
          />
          <EventCatalogFooter page={page} />
        </>
      ) : page ? (
        <>
          <div className="event-catalog-grid grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
            {page.items.map((event) => {
              const statusInfo = eventStatus(event);
              const { entries, free, limit, present } = sumOccupancy(
                event.vehicleRules,
              );
              return (
                <article
                  className="event-authorization-card flex min-w-0 flex-col rounded-xl border border-line bg-surface p-4 sm:p-5"
                  data-event-status={statusInfo.key}
                  key={event.id}
                >
                  <div className="flex gap-4">
                    <CalendarLeaf startsAtUtc={event.startsAtUtc} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <h3 className="break-words text-xl font-bold leading-snug text-text">
                          {event.name}
                        </h3>
                        <StatusBadge
                          label={statusInfo.label}
                          tone={statusInfo.tone}
                        />
                      </div>
                      <p className="mt-1 font-semibold tabular-nums text-text">
                        {formatCampusDateTime(event.startsAtUtc)} até{" "}
                        {formatCampusDateTime(event.endsAtUtc)}
                      </p>
                    </div>
                  </div>
                  <div className="fact-list mt-4 sm:grid-cols-2">
                    <p>
                      <Icon name="dashboard" size={18} />
                      {event.area}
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
                      {event.responsible}
                    </p>
                  </div>
                  <div className="mt-2 text-text-muted">
                    <EventOrganizerContact event={event} />
                  </div>
                  <div className="capacity">
                    <dl>
                      <div>
                        <dt>No campus agora</dt>
                        <dd>{occupancyText(present, limit)}</dd>
                      </div>
                      <div>
                        <dt>Vagas livres</dt>
                        <dd>{free}</dd>
                      </div>
                      <div>
                        <dt>Total de entradas</dt>
                        <dd>{entries}</dd>
                      </div>
                    </dl>
                    <div aria-hidden="true" className="track mt-2">
                      <span
                        style={{
                          width: `${limit > 0 ? Math.min(100, (present / limit) * 100) : 0}%`,
                        }}
                      />
                    </div>
                  </div>
                  <details className="group mt-2">
                    <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-md font-semibold text-primary focus:outline-3 focus:outline-offset-2 focus:outline-focus [&::-webkit-details-marker]:hidden">
                      Ver veículos autorizados
                      <Icon
                        className="transition-transform group-open:rotate-180"
                        name="chevron-down"
                        size={16}
                      />
                    </summary>
                    <ul className="divide-y divide-line">
                      {event.vehicleRules.map((rule) => (
                        <li
                          className="flex flex-wrap justify-between gap-2 py-2"
                          key={rule.id}
                        >
                          <span className="font-semibold">
                            {vehicleRuleName(rule)}
                          </span>
                          <span className="text-text-muted">
                            {rule.plate
                              ? rule.presentQuantity > 0
                                ? "No campus agora"
                                : "Fora do campus"
                              : `${occupancyText(rule.presentQuantity, rule.quantity)} no campus`}
                            {" · "}
                            {entriesText(rule.totalEntries)}
                          </span>
                        </li>
                      ))}
                    </ul>
                    <p className="mt-2 text-sm font-semibold text-text">
                      {event.overnightAllowed
                        ? "Pernoite permitido"
                        : "Pernoite não permitido"}
                    </p>
                    <p className="mt-2 text-sm leading-6 text-text-muted">
                      A indicação de estacionamento não libera a entrada
                      automaticamente; cada acesso deve ser conferido e
                      registrado.
                    </p>
                    {event.notes && (
                      <p className="mt-2 text-sm leading-6 text-text-muted">
                        {event.notes}
                      </p>
                    )}
                  </details>
                  {canManage && event.active && (
                    <div className="record-actions">
                      <Button
                        className="px-3"
                        disabled={pendingAction !== null}
                        onClick={() => onCancel(event)}
                        variant="danger-quiet"
                      >
                        {pendingAction === `cancel-${event.id}`
                          ? "Cancelando…"
                          : "Cancelar autorização"}
                      </Button>
                      <Button
                        className="px-6"
                        disabled={pendingAction !== null}
                        onClick={() => onEdit(event)}
                        variant="secondary"
                      >
                        Editar
                      </Button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
          <EventCatalogFooter page={page} />
          {page.totalPages > 1 && (
            <nav
              aria-label="Paginação de autorizações"
              className="flex flex-wrap items-center justify-between gap-3 pt-4"
            >
              <Button
                disabled={page.page <= 1 || pendingAction !== null}
                onClick={() => onPageChange(page.page - 1)}
                variant="secondary"
              >
                Anterior
              </Button>
              <Button
                disabled={
                  page.page >= page.totalPages || pendingAction !== null
                }
                onClick={() => onPageChange(page.page + 1)}
                variant="secondary"
              >
                Próxima
              </Button>
            </nav>
          )}
        </>
      ) : null}
    </div>
  );
}

/** The day the event starts. The full period is written beside it. */
function CalendarLeaf({ startsAtUtc }: { startsAtUtc: string }) {
  return (
    <span aria-hidden="true" className="calendar-leaf">
      <span className="calendar-leaf__month">
        {monthFormatter.format(new Date(startsAtUtc))}
      </span>
      <span className="calendar-leaf__day">
        {Number(campusDay(startsAtUtc).slice(-2))}
      </span>
    </span>
  );
}

function EventCatalogFooter({ page }: { page: EventAuthorizationPage }) {
  return (
    <div className="institutional-catalog__footer flex flex-wrap items-center justify-between gap-3 pt-4">
      <p aria-live="polite" className="text-sm text-text-muted">
        Mostrando {page.items.length} de {page.totalCount} autorização(ões)
      </p>
      <p className="text-xs font-semibold text-text-muted">
        Página {page.page} de {Math.max(page.totalPages, 1)}
      </p>
    </div>
  );
}
