import { vehicleTypeOptions } from "../../access-records/model/entryOptions";
import { formatVehiclePlateInput } from "../../vehicle-plates/vehiclePlate";
import type { EventVehicleRule } from "../types";

const quotaExceededMessage = "A cota de veículos do evento foi atingida.";

/** The server stores the type in capitals. Known types get their usual name. */
export function vehicleTypeLabel(value: string) {
  const key = value.trim().toLocaleUpperCase("pt-BR");
  return (
    vehicleTypeOptions.find(
      (option) => option.toLocaleUpperCase("pt-BR") === key,
    ) ?? value
  );
}

export function vehicleRuleName(
  rule: Pick<EventVehicleRule, "plate" | "vehicleType">,
) {
  const type = vehicleTypeLabel(rule.vehicleType);
  return rule.plate
    ? `Placa ${formatVehiclePlateInput(rule.plate)} · ${type}`
    : type;
}

export function sumOccupancy(rules: EventVehicleRule[]) {
  return rules.reduce(
    (total, rule) => ({
      entries: total.entries + rule.totalEntries,
      free: total.free + rule.remainingQuantity,
      limit: total.limit + rule.quantity,
      present: total.present + rule.presentQuantity,
    }),
    { entries: 0, free: 0, limit: 0, present: 0 },
  );
}

/** A paper import can leave more vehicles present than the current limit. */
export function occupancyText(present: number, limit: number) {
  return present > limit
    ? `${present}, acima do limite de ${limit}`
    : `${present} de ${limit}`;
}

export function entriesText(total: number) {
  if (total === 0) return "nenhuma entrada";
  return total === 1 ? "1 entrada" : `${total} entradas`;
}

/** The slot is freed when a vehicle leaves, so the refusal is about now. */
export function explainEventConflict(message: string) {
  return message === quotaExceededMessage
    ? "O limite de veículos deste evento está no campus agora. Quando um deles sair, a vaga fica livre."
    : message;
}
