export interface InstitutionalVehicle {
  id: number;
  plate: string | null;
  identification: string | null;
  vehicleType: string | null;
  brand: string | null;
  model: string | null;
  color: string | null;
  year: number | null;
  createdAtUtc: string;
  /** Mileage of the latest completed trip; absent before the first one. */
  lastReturnMileage?: number | null;
}

export interface InstitutionalVehicleInput {
  plate: string | null;
  identification: string | null;
  vehicleType: string | null;
  brand: string | null;
  model: string | null;
  color: string | null;
  year: number | null;
}

export interface CreateInstitutionalVehicleInput extends InstitutionalVehicleInput {
  /** Sent only after the person agrees to move a known plate to the fleet. */
  confirmFleetTransfer?: true;
}
