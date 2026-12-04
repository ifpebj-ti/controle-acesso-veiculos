import type { ProfileName } from "../../authentication/types";

export function monitorsMotorcycleTaxis(profile: ProfileName) {
  return profile === "Porteiro" || profile === "Vigilante";
}
