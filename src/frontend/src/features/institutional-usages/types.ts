export interface InstitutionalVehicleUsage {
  id: number;
  vehicleId: number;
  plate: string | null;
  vehicleIdentification: string | null;
  driverId: number;
  driverName: string;
  departureAtUtc: string;
  departureMileage: number;
  itinerary: string;
  returnAtUtc: string | null;
  returnMileage: number | null;
  /** The return is below the departure and Transporte has to check it. */
  mileageUnderReview?: boolean;
  status: "EmUso" | "Concluido";
  createdById: number;
  updatedById: number | null;
}

export interface InstitutionalVehicleUsagePage {
  items: InstitutionalVehicleUsage[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
}

export interface InstitutionalDepartureInput {
  vehicleId: number;
  driverId: number;
  departureMileage: number;
  itinerary: string;
}

export interface InstitutionalReturnInput {
  /** Sent only with a return below the registered departure. */
  departureMileageDisputed?: true;
  returnMileage: number;
}

export interface InstitutionalUsageHistoryFilters {
  vehicleId?: number;
  driverId?: number;
  mileageUnderReview?: true;
  plate: string;
  vehicleIdentification: string;
  fromUtc: string;
  toUtc: string;
  page: number;
  pageSize: number;
}

export type InstitutionalUsageServerErrors = Record<string, string>;

export type InstitutionalUsageHistoryFilterErrors = Partial<
  Record<
    "driverId" | "period" | "plate" | "vehicleId" | "vehicleIdentification",
    string
  >
>;
