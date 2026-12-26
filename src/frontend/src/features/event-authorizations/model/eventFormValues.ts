import type { EventAuthorizationFormValues } from "../schemas/eventAuthorizationSchemas";
import type { EventAuthorization, EventVehicleRule } from "../types";
import { formatVehiclePlateInput } from "../../vehicle-plates/vehiclePlate";
import { formatOrganizerPhone } from "./organizerContact";
import { vehicleTypeLabel } from "./vehicleRules";

type VehicleRow = EventAuthorizationFormValues["vehicleRules"][number];

export function newVehicleRow(): VehicleRow {
  return {
    locked: false,
    minimumQuantity: 1,
    mode: "plate",
    plate: "",
    quantity: 1,
    ruleId: null,
    vehicleType: "",
  };
}

export function savedVehicleRow(rule: EventVehicleRule): VehicleRow {
  return {
    locked: rule.totalEntries > 0,
    // The quantity already saved is always accepted, even below the presence.
    minimumQuantity: Math.max(1, Math.min(rule.presentQuantity, rule.quantity)),
    mode: rule.plate ? "plate" : "quota",
    plate: rule.plate ? formatVehiclePlateInput(rule.plate) : "",
    quantity: rule.quantity,
    ruleId: rule.id,
    vehicleType: vehicleTypeLabel(rule.vehicleType),
  };
}

function toLocalInput(value: string) {
  const date = new Date(value);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

export function eventFormValues(
  event: EventAuthorization | null,
): EventAuthorizationFormValues {
  return {
    area: event?.area ?? "",
    endsAtLocal: event ? toLocalInput(event.endsAtUtc) : "",
    name: event?.name ?? "",
    notes: event?.notes ?? "",
    overnightAllowed: event?.overnightAllowed ?? false,
    parkingLocation: event?.parkingLocation ?? "ADefinir",
    responsible: event?.responsible ?? "",
    responsibleEmail: event?.responsibleEmail ?? "",
    responsiblePhone: event?.responsiblePhone
      ? formatOrganizerPhone(event.responsiblePhone)
      : "",
    startsAtLocal: event ? toLocalInput(event.startsAtUtc) : "",
    vehicleRules: event?.vehicleRules.map(savedVehicleRow) ?? [newVehicleRow()],
  };
}
