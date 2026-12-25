import { ContentState } from "../../../components/ui/ContentState";
import { Button } from "../../../components/ui/Button";
import { PlateBadge } from "../../vehicle-plates/PlateBadge";
import { Icon } from "../../../components/ui/Icon";
import { getVehiclePresentation } from "../../access-records/model/vehicleTypePresentation";
import type { InstitutionalVehicle } from "../types";

const createdAtFormatter = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
});

interface InstitutionalVehicleCatalogProps {
  canManage: boolean;
  filteredVehicles: InstitutionalVehicle[];
  onDeactivate: (vehicle: InstitutionalVehicle) => void;
  onEdit: (vehicle: InstitutionalVehicle) => void;
  onQueryChange: (query: string) => void;
  pendingAction: string | null;
  query: string;
  status: "loading" | "ready" | "error";
  vehicles: InstitutionalVehicle[];
}

export function InstitutionalVehicleCatalog({
  canManage,
  filteredVehicles,
  onDeactivate,
  onEdit,
  onQueryChange,
  pendingAction,
  query,
  status,
  vehicles,
}: InstitutionalVehicleCatalogProps) {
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
                Veículos institucionais
              </h2>
              {status === "ready" && (
                <p className="mt-1 text-sm text-ink-soft" aria-live="polite">
                  {vehicles.length} veículo(s) ativo(s)
                </p>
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
            title="Carregando frota institucional…"
            variant="loading"
          />
        ) : status === "error" ? null : filteredVehicles.length === 0 ? (
          <ContentState
            className="mt-4 "
            description={
              vehicles.length === 0 && canManage
                ? "Cadastre o primeiro veículo institucional para iniciar o catálogo."
                : vehicles.length === 0
                  ? "O setor responsável ainda não disponibilizou veículos ativos."
                  : "Revise o termo informado ou limpe a busca."
            }
            icon="car"
            title={
              vehicles.length === 0
                ? "Nenhum veículo ativo cadastrado"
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
                  key={vehicle.id}
                  onDeactivate={onDeactivate}
                  onEdit={onEdit}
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
  onDeactivate: (vehicle: InstitutionalVehicle) => void;
  onEdit: (vehicle: InstitutionalVehicle) => void;
  pendingAction: string | null;
  vehicle: InstitutionalVehicle;
}

function InstitutionalVehicleCard({
  canManage,
  onDeactivate,
  onEdit,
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

      {canManage ? (
        <div className="record-actions">
          <Button
            className="-mr-1 px-3"
            disabled={pendingAction !== null}
            onClick={() => onDeactivate(vehicle)}
            type="button"
            variant="danger-quiet"
          >
            {pendingAction === `deactivate-${vehicle.id}`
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
      ) : (
        <p className="mt-auto pt-4 text-sm text-text-muted">
          Consulta para conferência operacional
        </p>
      )}
    </article>
  );
}
