import { customEntryOption } from "./entryOptions";

export interface VehicleTypeCorrectionDraft {
  option: string;
  customType: string;
  reason: string;
}

export type VehicleTypeCorrectionErrors = Partial<
  Record<"vehicleType" | "reason", string>
>;

/** What the screen knows about the vehicle whose type may be wrong. */
export interface CorrectableVehicle {
  vehicleId: number;
  plate: string;
  vehicleType?: string | null;
}

export const emptyVehicleTypeCorrection: VehicleTypeCorrectionDraft = {
  customType: "",
  option: "",
  reason: "",
};

export function chosenVehicleType(draft: VehicleTypeCorrectionDraft) {
  return (
    draft.option === customEntryOption ? draft.customType : draft.option
  ).trim();
}

export function validateVehicleTypeCorrection(
  draft: VehicleTypeCorrectionDraft,
  storedType: string | null,
): VehicleTypeCorrectionErrors {
  const vehicleType = chosenVehicleType(draft);
  // The server counts characters, not UTF-16 units.
  const reasonLength = Array.from(draft.reason.trim()).length;
  return {
    ...(!vehicleType
      ? { vehicleType: "Informe o tipo correto do veículo." }
      : vehicleType === storedType && {
          vehicleType: "Escolha um tipo diferente do que já está gravado.",
        }),
    ...((reasonLength < 10 || reasonLength > 500) && {
      reason: "Explique o motivo com 10 a 500 caracteres.",
    }),
  };
}

/** Which screen solves a refusal that this dialog cannot solve. */
export function vehicleRefusalDestination(message: string) {
  if (/acesso aberto/i.test(message))
    return { label: "Ver acesso aberto", to: "/acessos/abertos" };
  if (/frota/i.test(message))
    return { label: "Abrir cadastro da frota", to: "/frota" };
  return null;
}
