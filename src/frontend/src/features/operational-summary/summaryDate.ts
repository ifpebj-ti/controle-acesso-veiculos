import { z } from "zod";

const isoDate = z.iso.date();

export function formatSummaryDate(value: string) {
  const [year, month, day] = value.split("-");
  return `${day}/${month}/${year}`;
}

export function parseSummaryDate(value: string) {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (!match) return undefined;

  const [, day, month, year] = match;
  const result = isoDate.safeParse(`${year}-${month}-${day}`);
  return result.success && year !== "0000" ? result.data : undefined;
}
