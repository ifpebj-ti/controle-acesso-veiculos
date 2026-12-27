import { campusDay } from "../../../lib/campusTime";

/** One access another screen asks the history to show. */
export interface HistoryTarget {
  date: string;
  plate: string;
}

/**
 * Travels in the navigation state, not in the address, so the plate stays out of
 * browser history and server logs.
 */
export function historyTargetState(plate: string | null, entryAtUtc: string) {
  if (plate === null) return undefined;
  return { historyTarget: { date: campusDay(entryAtUtc), plate } };
}

export function readHistoryTarget(state: unknown): HistoryTarget | undefined {
  if (typeof state !== "object" || state === null) return undefined;
  const target = (state as { historyTarget?: Partial<HistoryTarget> })
    .historyTarget;
  return typeof target?.plate === "string" &&
    typeof target.date === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(target.date)
    ? { date: target.date, plate: target.plate }
    : undefined;
}
