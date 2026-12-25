import { ContentState } from "../../../components/ui/ContentState";
import { Button } from "../../../components/ui/Button";
import { Icon } from "../../../components/ui/Icon";
import type { InstitutionalDriver } from "../types";

const dateFormatter = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short" });

interface InstitutionalDriverCatalogProps {
  canManage: boolean;
  drivers: InstitutionalDriver[];
  filteredDrivers: InstitutionalDriver[];
  onDeactivate: (driver: InstitutionalDriver) => void;
  onQueryChange: (query: string) => void;
  pendingAction: string | null;
  query: string;
  status: "loading" | "ready" | "error";
}

export function InstitutionalDriverCatalog({
  canManage,
  drivers,
  filteredDrivers,
  onDeactivate,
  onQueryChange,
  pendingAction,
  query,
  status,
}: InstitutionalDriverCatalogProps) {
  return (
    <>
      <section
        aria-busy={status === "loading"}
        className="institutional-catalog mt-6"
      >
        <div className="institutional-catalog__heading flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <div>
              <h2 className="text-2xl font-bold text-ink">
                Motoristas institucionais
              </h2>
              {status === "ready" && (
                <p aria-live="polite" className="mt-1 text-sm text-ink-soft">
                  {drivers.length} motorista(s) autorizado(s)
                </p>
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
            title="Carregando motoristas autorizados…"
            variant="loading"
          />
        ) : status === "error" ? null : filteredDrivers.length === 0 ? (
          <ContentState
            className="mt-4 "
            description={
              drivers.length === 0 && canManage
                ? "Autorize o primeiro motorista institucional para iniciar o catálogo."
                : drivers.length === 0
                  ? "O setor responsável ainda não disponibilizou motoristas ativos."
                  : "Revise o nome informado ou limpe a busca."
            }
            icon="users"
            title={
              drivers.length === 0
                ? "Nenhum motorista autorizado"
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
                  driver={driver}
                  key={driver.id}
                  onDeactivate={onDeactivate}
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
  driver,
  onDeactivate,
  pendingAction,
}: {
  canManage: boolean;
  driver: InstitutionalDriver;
  onDeactivate: (driver: InstitutionalDriver) => void;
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

      {canManage ? (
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
      ) : (
        <p className="mt-auto pb-2 pt-4 text-sm text-text-muted">
          Consulta para conferência operacional
        </p>
      )}
    </article>
  );
}
