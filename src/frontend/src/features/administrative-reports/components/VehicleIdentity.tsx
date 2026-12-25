import { Icon } from "../../../components/ui/Icon";
import { getVehiclePresentation } from "../../access-records/model/vehicleTypePresentation";
import { PlateBadge } from "../../vehicle-plates/PlateBadge";

export function VehicleIdentity({
  plate,
  vehicleIdentification,
  vehicleType,
}: {
  plate: string | null;
  vehicleIdentification: string | null;
  /** Only the reports that carry the type show the silhouette. */
  vehicleType?: string | null;
}) {
  const vehicle = getVehiclePresentation(vehicleType);

  return (
    <dl className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <div className="flex items-center gap-2">
        <dt className={plate ? "sr-only" : "text-text-muted"}>Placa</dt>
        <dd className="font-semibold">
          {plate ? <PlateBadge plate={plate} /> : "Não informada"}
        </dd>
      </div>
      {vehicleType !== undefined && (
        <div>
          <dt className="sr-only">Tipo de veículo</dt>
          <dd className="flex items-center gap-2 text-text-muted">
            <Icon name={vehicle.icon} size={40} />
            {vehicle.label}
          </dd>
        </div>
      )}
      {(vehicleIdentification || !plate) && (
        <div className="flex flex-wrap gap-x-2">
          <dt className="text-text-muted">Identificação interna</dt>
          <dd className="break-words font-semibold">
            {vehicleIdentification ?? "Não informada"}
          </dd>
        </div>
      )}
    </dl>
  );
}
