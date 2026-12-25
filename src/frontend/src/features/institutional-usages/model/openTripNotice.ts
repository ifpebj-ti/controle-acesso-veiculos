import { listOpenInstitutionalUsages } from "../services/institutionalUsagesService";
import type { InstitutionalVehicleUsage } from "../types";

const returnStillPossible =
  "O retorno ainda poderá ser registrado em Utilizações da frota.";

/**
 * Says whether a trip is open before a deactivation. The API does not prevent
 * it, so a failed query informs the person instead of stopping the action.
 */
export async function getOpenTripNotice(
  belongs: (usage: InstitutionalVehicleUsage) => boolean,
  describe: (usage: InstitutionalVehicleUsage) => string,
): Promise<string> {
  try {
    const usage = (await listOpenInstitutionalUsages()).find(belongs);
    return usage ? `${describe(usage)} ${returnStillPossible} ` : "";
  } catch {
    return `Não foi possível conferir se há viagem aberta. Se houver: ${returnStillPossible.charAt(0).toLowerCase()}${returnStillPossible.slice(1)} `;
  }
}
