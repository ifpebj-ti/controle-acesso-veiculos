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
  /** Null while never edited. Absent when the API does not compare versions. */
  updatedAtUtc?: string | null;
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

export interface UpdateInstitutionalVehicleInput extends InstitutionalVehicleInput {
  /** The version the person started from. The server refuses an older one. */
  expectedVersionUtc?: string;
}

export interface CreateInstitutionalVehicleInput extends InstitutionalVehicleInput {
  /** Sent only after the person agrees to move a known plate to the fleet. */
  confirmFleetTransfer?: true;
}
