import { Button } from "../../../components/ui/Button";
import type { InstitutionalVehicleUsage } from "../types";
import { vehicleName } from "./mileageFormat";
import type { MileageCorrection } from "./schemas";

const badgeClass =
  "rounded-lg border border-warning-border bg-warning-surface px-3 py-1 text-sm font-semibold text-warning-text";

/** What can be done about the mileage of one trip, next to that trip. */
export function MileageTripAction({
  onCorrect,
  onOpen,
  pending,
  usage,
}: {
  /** Absent when the profile only consults the trips. */
  onCorrect?: (trigger: HTMLElement) => void;
  onOpen: (request: MileageCorrection, trigger: HTMLElement) => void;
  pending: MileageCorrection | undefined;
  usage: InstitutionalVehicleUsage;
}) {
  const trip = vehicleName(usage);

  const action = pending ? (
    <>
      <span className={badgeClass}>Correção de quilometragem em análise</span>
      <Button
        aria-label={`Ver pedido de correção de ${trip}`}
        className="border-transparent! bg-transparent! px-0! underline underline-offset-4"
        onClick={(event) => onOpen(pending, event.currentTarget)}
        variant="secondary"
      >
        Ver pedido
      </Button>
    </>
  ) : onCorrect ? (
    <Button
      aria-label={`Corrigir quilometragem de ${trip}`}
      className="border-transparent! bg-transparent! px-0! underline underline-offset-4"
      onClick={(event) => onCorrect(event.currentTarget)}
      variant="secondary"
    >
      Corrigir quilometragem
    </Button>
  ) : null;

  if (!action && !usage.mileageUnderReview) return null;

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      {usage.mileageUnderReview && (
        <span className={badgeClass}>Quilometragem em revisão</span>
      )}
      {action}
    </div>
  );
}
