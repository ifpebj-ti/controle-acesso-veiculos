import { Button } from "../../../components/ui/Button";

interface CorrectVehicleTypeButtonProps {
  disabled?: boolean;
  /** Tells apart two buttons of the same plate on one screen. */
  driverName?: string;
  onClick: (trigger: HTMLButtonElement) => void;
  plate: string;
  vehicleType?: string | null;
}

/** Sits beside the type, where the person notices that it is wrong. */
export function CorrectVehicleTypeButton({
  disabled,
  driverName,
  onClick,
  plate,
  vehicleType,
}: CorrectVehicleTypeButtonProps) {
  const label = vehicleType?.trim() ? "Corrigir tipo" : "Informar tipo";
  return (
    <Button
      aria-label={`${label} do veículo ${plate}${driverName ? `, de ${driverName}` : ""}`}
      className="border-transparent! bg-transparent! px-0! underline underline-offset-4"
      disabled={disabled}
      onClick={(event) => onClick(event.currentTarget)}
      type="button"
      variant="secondary"
    >
      {label}
    </Button>
  );
}
