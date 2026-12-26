import { useEffect, useRef } from "react";

import { ContentState } from "../../../components/ui/ContentState";
import { Button } from "../../../components/ui/Button";
import { PlateBadge } from "../../vehicle-plates/PlateBadge";
import { Icon } from "../../../components/ui/Icon";
import { getVehiclePresentation } from "../../access-records/model/vehicleTypePresentation";
import type { InstitutionalVehicle } from "../types";

const createdAtFormatter = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
});

export type InstitutionalVehicleView = "active" | "inactive";

interface InstitutionalVehicleCatalogProps {
  canManage: boolean;
  canViewInactive: boolean;
  /** Counts the times that a message brought the person to this list. */
  focusRequest: number;
  filteredVehicles: InstitutionalVehicle[];
  onDeactivate: (vehicle: InstitutionalVehicle) => void;
  onEdit: (vehicle: InstitutionalVehicle) => void;
  onQueryChange: (query: string) => void;
  onReactivate: (vehicle: InstitutionalVehicle) => void;
  onRetryInactive: () => void;
  onViewChange: (view: InstitutionalVehicleView) => void;
  pendingAction: string | null;
  query: string;
  status: "loading" | "ready" | "error";
  /** Vehicles of the current view. */
  vehicles: InstitutionalVehicle[];
  view: InstitutionalVehicleView;
}

export function InstitutionalVehicleCatalog({
  canManage,
  canViewInactive,
  filteredVehicles,
  focusRequest,
  onDeactivate,
  onEdit,
  onQueryChange,
  onReactivate,
  onRetryInactive,
  onViewChange,
  pendingAction,
  query,
  status,
  vehicles,
  view,
}: InstitutionalVehicleCatalogProps) {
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
                {inactive ? "Veículos desativados" : "Veículos institucionais"}
              </h2>
              {status === "ready" && (
                <p className="mt-1 text-sm text-ink-soft" aria-live="polite">
                  {vehicles.length} veículo(s){" "}
                  {inactive ? "desativado(s)" : "ativo(s)"}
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

          {status === "ready" && vehicles.length > 0 && (
            <div className="institutional-catalog__search w-full max-w-md">
              <label
                className="text-sm font-semibold text-ink"
                htmlFor="fleet-search"
              >
                Buscar na frota
              </label>
              <div className="relative mt-2">
                <Icon
                  className="absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft"
                  name="search"
                />
                <input
                  className="min-h-12 w-full rounded-xl border border-border bg-surface pl-12 pr-4 text-text outline-none placeholder:text-text-muted focus:border-primary focus:ring-3 focus:ring-focus"
                  id="fleet-search"
                  onChange={(event) => onQueryChange(event.target.value)}
                  placeholder="Placa, identificação, modelo ou cor"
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
                ? "Carregando veículos desativados…"
                : "Carregando frota institucional…"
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
              title="Não foi possível carregar os veículos desativados"
              variant="error"
            />
          )
        ) : filteredVehicles.length === 0 ? (
          <ContentState
            className="mt-4 "
            description={
              vehicles.length === 0 && inactive
                ? "Os veículos que saírem da frota ativa aparecem aqui."
                : vehicles.length === 0 && canManage
                  ? "Cadastre o primeiro veículo institucional para iniciar o catálogo."
                  : vehicles.length === 0
                    ? "O setor responsável ainda não disponibilizou veículos ativos."
                    : "Revise o termo informado ou limpe a busca."
            }
            icon="car"
            title={
              vehicles.length === 0
                ? inactive
                  ? "Nenhum veículo desativado"
                  : "Nenhum veículo ativo cadastrado"
                : "Nenhum veículo corresponde à busca"
            }
            variant="empty"
          />
        ) : (
          <>
            <div className="institutional-catalog__grid grid gap-4  md:grid-cols-2 2xl:grid-cols-3">
              {filteredVehicles.map((vehicle) => (
                <InstitutionalVehicleCard
                  canManage={canManage}
                  explainsConsult={!canViewInactive}
                  inactive={inactive}
                  key={vehicle.id}
                  onDeactivate={onDeactivate}
                  onEdit={onEdit}
                  onReactivate={onReactivate}
                  pendingAction={pendingAction}
                  vehicle={vehicle}
                />
              ))}
            </div>
            <p
              aria-live="polite"
              className="institutional-catalog__footer text-sm text-ink-soft pt-4"
            >
              Mostrando {filteredVehicles.length} de {vehicles.length}{" "}
              veículo(s)
            </p>
          </>
        )}
      </section>
    </>
  );
}

interface InstitutionalVehicleCardProps {
  canManage: boolean;
  /** The gatehouse uses the record to check who or what is leaving. */
  explainsConsult: boolean;
  inactive: boolean;
  onDeactivate: (vehicle: InstitutionalVehicle) => void;
  onEdit: (vehicle: InstitutionalVehicle) => void;
  onReactivate: (vehicle: InstitutionalVehicle) => void;
  pendingAction: string | null;
  vehicle: InstitutionalVehicle;
}

function InstitutionalVehicleCard({
  canManage,
  explainsConsult,
  inactive,
  onDeactivate,
  onEdit,
  onReactivate,
  pendingAction,
  vehicle,
}: InstitutionalVehicleCardProps) {
  const primaryLabel =
    vehicle.plate ?? vehicle.identification ?? "Sem identificação";
  const description = [vehicle.brand, vehicle.model].filter(Boolean).join(" ");
  const presentation = getVehiclePresentation(vehicle.vehicleType);

  return (
    <article
      className="fleet-vehicle-card flex min-w-0 flex-col rounded-xl border border-line bg-surface p-4 sm:p-5"
      data-vehicle-kind={presentation.kind}
    >
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-4">
        <div className="min-w-0">
          <p className="fleet-vehicle-card__identifier break-words text-xl font-bold text-ink">
            {vehicle.plate ? (
              <PlateBadge plate={vehicle.plate} />
            ) : (
              primaryLabel
            )}
          </p>
          {vehicle.plate && vehicle.identification && (
            <p className="mt-2 break-words text-lg font-bold text-text">
              {vehicle.identification}
            </p>
          )}
          <p className="mt-0.5 text-text-muted">
            {description || "Marca e modelo não informados"}
          </p>
          <dl className="fact-list mt-3">
            <div>
              <Icon name={presentation.icon} size={16} />
              <dt className="sr-only">Tipo</dt>
              <dd>{presentation.label}</dd>
            </div>
            <div>
              <Icon name="car" size={16} />
              <dt className="sr-only">Cor e ano</dt>
              <dd>
                {[vehicle.color, vehicle.year].filter(Boolean).join(" · ") ||
                  "Cor e ano não informados"}
              </dd>
            </div>
            <div>
              <Icon name="calendar" size={16} />
              <dt className="sr-only">Cadastrado em</dt>
              <dd>
                Cadastrado em{" "}
                {createdAtFormatter.format(new Date(vehicle.createdAtUtc))}
              </dd>
            </div>
          </dl>
        </div>
        <Icon
          className="shrink-0 text-text-muted"
          name={presentation.icon}
          size={72}
        />
      </div>

      {canManage && inactive ? (
        <div className="record-actions">
          <Button
            aria-label={`Reativar ${primaryLabel}`}
            className="px-6"
            disabled={pendingAction !== null}
            onClick={() => onReactivate(vehicle)}
            type="button"
            variant="secondary"
          >
            {pendingAction === `reactivate-${vehicle.id}`
              ? "Reativando…"
              : "Reativar"}
          </Button>
        </div>
      ) : canManage ? (
        <div className="record-actions">
          <Button
            className="px-3"
            disabled={pendingAction !== null}
            onClick={() => onDeactivate(vehicle)}
            type="button"
            variant="danger-quiet"
          >
            {pendingAction === `check-${vehicle.id}`
              ? "Verificando…"
              : pendingAction === `deactivate-${vehicle.id}`
                ? "Desativando…"
                : "Desativar"}
          </Button>
          <Button
            className="px-6"
            disabled={pendingAction !== null}
            onClick={() => onEdit(vehicle)}
            type="button"
            variant="secondary"
          >
            Editar
          </Button>
        </div>
      ) : explainsConsult ? (
        <p className="mt-auto pt-4 text-sm text-text-muted">
          Consulta para conferência operacional
        </p>
      ) : null}
    </article>
  );
}
