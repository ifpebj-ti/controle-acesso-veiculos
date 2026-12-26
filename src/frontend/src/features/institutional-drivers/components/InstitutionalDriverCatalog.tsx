import { useEffect, useRef } from "react";

import { ContentState } from "../../../components/ui/ContentState";
import { Button } from "../../../components/ui/Button";
import { Icon } from "../../../components/ui/Icon";
import type { InstitutionalDriver } from "../types";

const dateFormatter = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short" });

export type InstitutionalDriverView = "active" | "inactive";

interface InstitutionalDriverCatalogProps {
  canManage: boolean;
  canViewInactive: boolean;
  /** Drivers of the current view. */
  drivers: InstitutionalDriver[];
  filteredDrivers: InstitutionalDriver[];
  /** Counts the times that a message brought the person to this list. */
  focusRequest: number;
  onDeactivate: (driver: InstitutionalDriver) => void;
  onQueryChange: (query: string) => void;
  onReactivate: (driver: InstitutionalDriver) => void;
  onRetryInactive: () => void;
  onViewChange: (view: InstitutionalDriverView) => void;
  pendingAction: string | null;
  query: string;
  status: "loading" | "ready" | "error";
  view: InstitutionalDriverView;
}

export function InstitutionalDriverCatalog({
  canManage,
  canViewInactive,
  drivers,
  filteredDrivers,
  focusRequest,
  onDeactivate,
  onQueryChange,
  onReactivate,
  onRetryInactive,
  onViewChange,
  pendingAction,
  query,
  status,
  view,
}: InstitutionalDriverCatalogProps) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const inactive = view === "inactive";

  useEffect(() => {
    if (focusRequest) titleRef.current?.focus();
  }, [focusRequest]);

  return (
    <>
      <section
        aria-busy={status === "loading"}
        className="institutional-catalog mt-6"
      >
        <div className="institutional-catalog__heading flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <div>
              <h2
                className="text-2xl font-bold text-ink"
                ref={titleRef}
                tabIndex={-1}
              >
                {inactive
                  ? "Motoristas desativados"
                  : "Motoristas institucionais"}
              </h2>
              {status === "ready" && (
                <p aria-live="polite" className="mt-1 text-sm text-ink-soft">
                  {drivers.length} motorista(s){" "}
                  {inactive ? "desativado(s)" : "autorizado(s)"}
                </p>
              )}
              {canViewInactive && (inactive || status === "ready") && (
                <Button
                  className="mt-3"
                  disabled={pendingAction !== null}
                  onClick={() => onViewChange(inactive ? "active" : "inactive")}
                  type="button"
                  variant="secondary"
                >
                  {inactive ? "Voltar aos ativos" : "Ver desativados"}
                </Button>
              )}
            </div>
          </div>
          {status === "ready" && drivers.length > 0 && (
            <div className="institutional-catalog__search w-full max-w-md">
              <label
                className="text-sm font-semibold text-ink"
                htmlFor="driver-search"
              >
                Buscar motorista
              </label>
              <div className="relative mt-2">
                <Icon
                  className="absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft"
                  name="search"
                />
                <input
                  className="min-h-12 w-full rounded-xl border border-border bg-surface pl-12 pr-4 text-text outline-none placeholder:text-text-muted focus:border-primary focus:ring-3 focus:ring-focus"
                  id="driver-search"
                  onChange={(event) => onQueryChange(event.target.value)}
                  placeholder="Nome do motorista"
                  type="search"
                  value={query}
                />
              </div>
            </div>
          )}
        </div>

        {status === "loading" ? (
          <ContentState
            className="mt-4 "
            title={
              inactive
                ? "Carregando motoristas desativados…"
                : "Carregando motoristas autorizados…"
            }
            variant="loading"
          />
        ) : status === "error" ? (
          inactive && (
            <ContentState
              action={
                <Button
                  onClick={onRetryInactive}
                  type="button"
                  variant="secondary"
                >
                  Tentar novamente
                </Button>
              }
              className="mt-4"
              title="Não foi possível carregar os motoristas desativados"
              variant="error"
            />
          )
        ) : filteredDrivers.length === 0 ? (
          <ContentState
            className="mt-4 "
            description={
              drivers.length === 0 && inactive
                ? "As autorizações que forem desativadas aparecem aqui."
                : drivers.length === 0 && canManage
                  ? "Autorize o primeiro motorista institucional para iniciar o catálogo."
                  : drivers.length === 0
                    ? "O setor responsável ainda não disponibilizou motoristas ativos."
                    : "Revise o nome informado ou limpe a busca."
            }
            icon="users"
            title={
              drivers.length === 0
                ? inactive
                  ? "Nenhum motorista desativado"
                  : "Nenhum motorista autorizado"
                : "Nenhum motorista corresponde à busca"
            }
            variant="empty"
          />
        ) : (
          <>
            <div className="institutional-catalog__grid grid gap-4  md:grid-cols-2 xl:grid-cols-3">
              {filteredDrivers.map((driver) => (
                <InstitutionalDriverCard
                  canManage={canManage}
                  explainsConsult={!canViewInactive}
                  driver={driver}
                  inactive={inactive}
                  key={driver.id}
                  onDeactivate={onDeactivate}
                  onReactivate={onReactivate}
                  pendingAction={pendingAction}
                />
              ))}
            </div>
            <p
              aria-live="polite"
              className="institutional-catalog__footer text-sm text-ink-soft pt-4"
            >
              Mostrando {filteredDrivers.length} de {drivers.length}{" "}
              motorista(s)
            </p>
          </>
        )}
      </section>
    </>
  );
}

function InstitutionalDriverCard({
  canManage,
  explainsConsult,
  driver,
  inactive,
  onDeactivate,
  onReactivate,
  pendingAction,
}: {
  canManage: boolean;
  /** The gatehouse uses the record to check who or what is leaving. */
  explainsConsult: boolean;
  driver: InstitutionalDriver;
  inactive: boolean;
  onDeactivate: (driver: InstitutionalDriver) => void;
  onReactivate: (driver: InstitutionalDriver) => void;
  pendingAction: string | null;
}) {
  const initials = driver.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toLocaleUpperCase("pt-BR"))
    .join("");

  return (
    <article className="driver-authorization-card flex min-w-0 flex-col overflow-hidden border border-line bg-surface px-5 pb-3">
      <div className="flex items-center gap-4">
        <span aria-hidden="true" className="person-mark">
          {initials || <Icon name="user" size={24} />}
        </span>
        <h3 className="min-w-0 break-words text-xl font-bold leading-snug text-ink">
          {driver.name}
        </h3>
      </div>
      <dl className="fact-list mt-4">
        <div>
          <Icon name="calendar" size={18} />
          <dt>Autorizado em</dt>
          <dd className="font-semibold tabular-nums text-text">
            {dateFormatter.format(new Date(driver.authorizedAtUtc))}
          </dd>
        </div>
      </dl>

      {canManage && inactive ? (
        <div className="record-actions">
          <Button
            aria-label={`Reativar ${driver.name}`}
            className="px-6"
            disabled={pendingAction !== null}
            onClick={() => onReactivate(driver)}
            type="button"
            variant="secondary"
          >
            {pendingAction === `reactivate-${driver.id}`
              ? "Reativando…"
              : "Reativar"}
          </Button>
        </div>
      ) : canManage ? (
        <div className="record-actions">
          <Button
            className="px-3"
            disabled={pendingAction !== null}
            onClick={() => onDeactivate(driver)}
            type="button"
            variant="danger-quiet"
          >
            {pendingAction === `check-${driver.id}`
              ? "Verificando…"
              : pendingAction === `deactivate-${driver.id}`
                ? "Desativando…"
                : "Desativar autorização"}
          </Button>
        </div>
      ) : explainsConsult ? (
        <p className="mt-auto pb-2 pt-4 text-sm text-text-muted">
          Consulta para conferência operacional
        </p>
      ) : null}
    </article>
  );
}
