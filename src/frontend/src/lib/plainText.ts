/** For comparing what was typed with what was saved: no case, no extra space. */
export const plainText = (value: string | number | null) =>
  String(value ?? "")
    .trim()
    .replace(/\s+/gu, " ")
    .toLocaleLowerCase("pt-BR");
