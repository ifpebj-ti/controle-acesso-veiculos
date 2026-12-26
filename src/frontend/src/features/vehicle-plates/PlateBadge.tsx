import { normalizeVehiclePlate } from "./vehiclePlate";

interface PlateBadgeProps {
  plate: string;
}

/** Drawn like the real plate, so it can be compared with the vehicle. */
export function PlateBadge({ plate }: PlateBadgeProps) {
  const isMercosur = /^[A-Z]{3}\d[A-Z]\d{2}$/.test(
    normalizeVehiclePlate(plate),
  );
  return (
    <strong
      className="vehicle-plate"
      data-format={isMercosur ? "mercosur" : "previous"}
    >
      {plate}
    </strong>
  );
}
