export const vehiclePlateFormatError =
  "Informe uma placa no formato ABC-1234 ou ABC1D23.";

export const vehiclePlateFormatHint =
  "Use ABC-1234 (padrão antigo) ou ABC1D23 (Mercosul).";

/** Letters and digits in both accepted formats, without the hyphen. */
const vehiclePlateLength = 7;

const legacyPlatePattern = /^[A-Z]{3}[0-9]{4}$/;
const mercosurPlatePattern = /^[A-Z]{3}[0-9][A-Z][0-9]{2}$/;

export function normalizeVehiclePlate(value: string) {
  return value.replace(/[-\s]/gu, "").toUpperCase();
}

/** For lists filtered on the screen. A plate matches with or without the hyphen. */
export function plateIncludes(
  plate: string | null | undefined,
  search: string,
) {
  const normalized = normalizeVehiclePlate(search);
  return (
    normalized !== "" && normalizeVehiclePlate(plate ?? "").includes(normalized)
  );
}

export function isValidVehiclePlate(value: string) {
  const normalized = normalizeVehiclePlate(value);
  return (
    legacyPlatePattern.test(normalized) || mercosurPlatePattern.test(normalized)
  );
}

/**
 * For every field that takes only a plate. The limit counts after removing
 * separators, so a plate pasted with a hyphen or spaces still fits.
 */
export function formatVehiclePlateInput(value: string) {
  const normalized = normalizeVehiclePlate(value)
    .replace(/[^\p{L}\p{N}]/gu, "")
    .slice(0, vehiclePlateLength);
  return legacyPlatePattern.test(normalized)
    ? `${normalized.slice(0, 3)}-${normalized.slice(3)}`
    : normalized;
}
