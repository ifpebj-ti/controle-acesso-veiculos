import type { AccessRecord } from "../types";

/**
 * One name for each situation, in the list, the details and the filter. The
 * last one repeats the button that produces it. The filter for closed records
 * returns both kinds of closure, so its name is the common part.
 */
export const accessSituationLabels = {
  open: "Em aberto",
  closed: "Já saiu",
  exceptional: "Já saiu e ninguém registrou",
} as const;

export function isExceptionalClosure(record: AccessRecord) {
  return record.closureType?.toLocaleLowerCase("pt-BR") === "excepcional";
}

export function accessSituation(record: AccessRecord) {
  if (isExceptionalClosure(record)) {
    return {
      label: accessSituationLabels.exceptional,
      tone: "warning" as const,
    };
  }
  if (record.exitAtUtc) {
    return { label: accessSituationLabels.closed, tone: "success" as const };
  }
  return { label: accessSituationLabels.open, tone: "warning" as const };
}
