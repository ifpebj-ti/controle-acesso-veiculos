/**
 * The server never replaces a stored vehicle type. This explains the difference
 * to who has just typed another one.
 */
export function describeStoredVehicleType(
  informed: string | undefined,
  stored: string | null | undefined,
) {
  if (!informed || !stored) return null;
  const same =
    informed.trim().localeCompare(stored.trim(), "pt-BR", {
      sensitivity: "accent",
    }) === 0;
  return same
    ? null
    : `O cadastro desta placa diz ${stored}, não ${informed}, e continua assim.`;
}
