export interface EventVehicleRule {
  id: number;
  vehicleType: string;
  quantity: number;
  plate: string | null;
  /** Vehicles of this rule on campus now. A vehicle that leaves frees its slot. */
  presentQuantity: number;
  remainingQuantity: number;
  /** Every registered entry, including returns. It can exceed `quantity`. */
  totalEntries: number;
}

export type EventParkingLocation = "ADefinir" | "Interno" | "Externo";

export interface EventAuthorization {
  id: number;
  name: string;
  responsible: string;
  /** Only for older contacts; prefer the two channels below. */
  responsibleContact: string | null;
  responsibleEmail: string | null;
  responsiblePhone: string | null;
  startsAtUtc: string;
  endsAtUtc: string;
  area: string;
  overnightAllowed: boolean;
  parkingLocation: EventParkingLocation;
  notes: string | null;
  active: boolean;
  createdById: number;
  createdAtUtc: string;
  updatedById: number | null;
  updatedAtUtc: string | null;
  vehicleRules: EventVehicleRule[];
}

export interface EventAuthorizationPage {
  items: EventAuthorization[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
}

export interface EventVehicleRuleInput {
  vehicleType: string;
  quantity: number;
  plate: string | null;
}

export interface EventAuthorizationInput {
  name: string;
  responsible: string;
  /** The channels are a pair: the server clears the one sent as null. */
  responsibleEmail: string | null;
  responsiblePhone: string | null;
  startsAtUtc: string;
  endsAtUtc: string;
  area: string;
  overnightAllowed: boolean;
  parkingLocation: EventParkingLocation;
  vehicleRules: EventVehicleRuleInput[];
  notes: string | null;
  /** Edits only. The date string exactly as it was received, not reformatted. */
  expectedVersionUtc?: string;
}

export interface EventAuthorizationFilters {
  fromUtc: string;
  toUtc: string;
  name: string;
  active: "true" | "false" | "all";
  page: number;
  pageSize: number;
}

export type EventAuthorizationServerErrors = Record<string, string>;
