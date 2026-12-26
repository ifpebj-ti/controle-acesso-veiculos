import { z } from "zod";

import { api } from "../../../services/api";
import { AccessRecordsContractError } from "./accessRecordsService";

const vehicleTypeSchema = z.object({
  vehicleId: z.number().int().positive(),
  vehicleType: z.string().min(1),
});

export interface CorrectVehicleTypeInput {
  /** Type shown on the screen. The server refuses the change if it is stale. */
  currentVehicleType: string | null;
  vehicleType: string;
  reason: string;
}

export async function correctVehicleType(
  vehicleId: number,
  input: CorrectVehicleTypeInput,
): Promise<string> {
  const response = await api.put<unknown>(`/vehicles/${vehicleId}/type`, input);
  const result = vehicleTypeSchema.safeParse(response.data);
  if (!result.success || result.data.vehicleId !== vehicleId)
    throw new AccessRecordsContractError();
  return result.data.vehicleType;
}
