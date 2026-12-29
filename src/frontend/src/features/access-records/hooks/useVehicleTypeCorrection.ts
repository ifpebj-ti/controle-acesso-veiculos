import { useRef, useState } from "react";

import {
  describeApiError,
  getApiValidationErrors,
} from "../../../services/api-errors";
import { withinCheckLimit } from "../../../services/writeOutcome";
import {
  chosenVehicleType,
  emptyVehicleTypeCorrection,
  validateVehicleTypeCorrection,
  vehicleRefusalDestination,
  type CorrectableVehicle,
  type VehicleTypeCorrectionDraft,
  type VehicleTypeCorrectionErrors,
} from "../model/vehicleTypeCorrection";
import { correctVehicleType } from "../services/vehicleTypesService";

interface Options {
  onCorrected: (vehicleType: string) => void;
  /** Consults the list again. Returns null if the vehicle is not there. */
  onReload: () => Promise<{ vehicleType: string | null } | null>;
  vehicle: CorrectableVehicle;
}

interface Problem {
  /** The stored type is unknown until somebody consults it again. */
  canReload: boolean;
  destination: ReturnType<typeof vehicleRefusalDestination>;
  message: string;
}

export function useVehicleTypeCorrection({
  onCorrected,
  onReload,
  vehicle,
}: Options) {
  const [storedType, setStoredType] = useState(
    vehicle.vehicleType?.trim() || null,
  );
  const [draft, setDraft] = useState(emptyVehicleTypeCorrection);
  const [errors, setErrors] = useState<VehicleTypeCorrectionErrors>({});
  /** Counts the refusals, so the screen can go to the first wrong field. */
  const [reviewRequest, setReviewRequest] = useState(0);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [comparison, setComparison] = useState<string | null>(null);
  const [pending, setPending] = useState<"reload" | "submit" | null>(null);
  const working = useRef(false);

  function report(message: string, details: Partial<Problem> = {}) {
    setProblem({ canReload: false, destination: null, message, ...details });
  }

  function requestReview(found: VehicleTypeCorrectionErrors) {
    setErrors(found);
    setReviewRequest((current) => current + 1);
  }

  function change(changes: Partial<VehicleTypeCorrectionDraft>) {
    setDraft((current) => ({ ...current, ...changes }));
    setErrors((current) => ({
      ...current,
      ...("reason" in changes
        ? { reason: undefined }
        : { vehicleType: undefined }),
    }));
  }

  async function run(name: "reload" | "submit", task: () => Promise<void>) {
    if (working.current) return;
    working.current = true;
    setPending(name);
    setProblem(null);
    setComparison(null);
    try {
      await task();
    } finally {
      working.current = false;
      setPending(null);
    }
  }

  function explainRefusal(error: unknown) {
    const { message, status } = describeApiError(error);
    const refusals = getApiValidationErrors(error);
    const fields: VehicleTypeCorrectionErrors = {
      ...(refusals.vehicleType && { vehicleType: refusals.vehicleType }),
      ...(refusals.reason && { reason: refusals.reason }),
    };
    if (Object.keys(fields).length > 0) {
      requestReview(fields);
      return;
    }
    if (status === 409 && refusals.vehicle) {
      report(refusals.vehicle, {
        destination: vehicleRefusalDestination(refusals.vehicle),
      });
      return;
    }
    if (status === 409) {
      report(refusals.currentVehicleType ?? message, { canReload: true });
      return;
    }
    if (status === 404) {
      report("Este veículo não foi encontrado. Feche e consulte a lista.");
      return;
    }
    if (status && status < 500) {
      report(message);
      return;
    }
    report(
      "Não foi possível confirmar se o tipo foi corrigido. Confira o tipo gravado antes de enviar de novo.",
      { canReload: true },
    );
  }

  async function submit() {
    const found = validateVehicleTypeCorrection(draft, storedType);
    if (Object.keys(found).length > 0) {
      requestReview(found);
      return;
    }

    await run("submit", async () => {
      try {
        const corrected = await correctVehicleType(vehicle.vehicleId, {
          currentVehicleType: storedType,
          reason: draft.reason.trim(),
          vehicleType: chosenVehicleType(draft),
        });
        onCorrected(corrected);
      } catch (error) {
        explainRefusal(error);
      }
    });
  }

  /** Only reads. The correction is sent again by the person, never here. */
  async function reload() {
    await run("reload", async () => {
      try {
        const found = await withinCheckLimit(() => onReload());
        if (!found) {
          report(
            "O veículo não aparece mais nesta lista. Feche e consulte de novo.",
          );
          return;
        }
        const type = found.vehicleType?.trim() || null;
        const label = type ?? "não informado";
        setStoredType(type);
        setComparison(
          type !== null && type === chosenVehicleType(draft)
            ? `O tipo gravado já é ${label}. Não é preciso enviar de novo.`
            : type === storedType
              ? `O tipo gravado continua ${label}. Confira e envie se ainda estiver errado.`
              : `O tipo gravado agora é ${label}. A tela mostrava ${storedType ?? "não informado"}. Confira sua escolha antes de enviar.`,
        );
      } catch (error) {
        report(describeApiError(error).message, { canReload: true });
      }
    });
  }

  return {
    change,
    comparison,
    draft,
    errors,
    pending,
    problem,
    reload,
    reviewRequest,
    storedType,
    submit,
  };
}
