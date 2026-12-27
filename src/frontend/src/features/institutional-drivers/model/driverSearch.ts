/** Like the server, ignores letter case, accents and repeated spaces. */
function comparableName(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase("pt-BR");
}

export function filterDriversByName<T extends { name: string }>(
  drivers: T[],
  query: string,
) {
  const name = comparableName(query);
  if (!name) return drivers;
  return drivers.filter((driver) => comparableName(driver.name).includes(name));
}
