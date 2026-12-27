import type { ProfileName } from "../../authentication/types";
import type { AccessRecord } from "../types";
import type { GeneralAccessCategory } from "./accessCategories";
import type { QuickAccessObjective } from "./entryOptions";
import { formatDuration } from "./openAccessTime";

/** Hypothesis: the times still have to be confirmed with the gatehouse. */
export const exitDeadlineMinutes = {
  "Sem prazo": null,
  "5 min": 5,
  "10 min": 10,
  "15 min": 15,
  "30 min": 30,
} as const;

export type ExitDeadlineOption = keyof typeof exitDeadlineMinutes;

export const extraMinutes = [5, 10, 15] as const;

const quickCategory: GeneralAccessCategory = "Mototáxi";
const quickObjective: QuickAccessObjective = "Embarque ou desembarque";

export const suggestExitDeadline = (
  category: string,
  objective: string,
): ExitDeadlineOption =>
  category === quickCategory || objective === quickObjective
    ? "10 min"
    : "Sem prazo";

export const monitorsExitDeadlines = (profile: ProfileName) =>
  profile === "Porteiro" || profile === "Vigilante";

/** Null for an access without a deadline or already closed. */
export const openDeadline = (record: AccessRecord) =>
  record.exitDeadlineAtUtc && record.status === "Aberto" && !record.exitAtUtc
    ? Date.parse(record.exitDeadlineAtUtc)
    : null;

/** Oldest deadline first. Without the server time, nothing is called overdue. */
export function listOverdue(records: AccessRecord[], now: number | null) {
  if (now === null) return [];
  return records
    .flatMap((record) => {
      const deadline = openDeadline(record);
      return deadline !== null && deadline <= now ? [{ deadline, record }] : [];
    })
    .sort((a, b) => a.deadline - b.deadline)
    .map(({ record }) => record);
}

/** The other records keep the order they came in. */
export function putOverdueFirst(records: AccessRecord[], now: number | null) {
  const overdue = new Set(listOverdue(records, now));
  return [...overdue, ...records.filter((record) => !overdue.has(record))];
}

export const describeExitDeadline = (deadline: number, now: number) =>
  deadline <= now
    ? `Prazo passou há ${formatDuration(now - deadline)}`
    : `Prazo termina em ${Math.ceil((deadline - now) / 60_000)} min`;
