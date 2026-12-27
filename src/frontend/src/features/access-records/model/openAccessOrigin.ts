import type { AccessRecord } from "../types";

const minute = 60 * 1000;
const recentEntry = 5 * minute;
const attemptLifetime = 30 * minute;
/** Tolerance between the clock of the device and the one of the server. */
const clockDifference = 2 * minute;
/** Beyond this, the entry is older, whatever the clock of the device says. */
const wrongClock = 12 * 60 * minute;

/** Entries sent for one plate whose answer never arrived. */
export interface UncertainEntry {
  plate: string;
  driverNames: string[];
  /** The plate had no open access when the first one was sent. */
  knownClosed: boolean;
  startedAt: number;
}

/**
 * - "own": the entry this person sent and got no answer for.
 * - "recent": entered moments ago, so the exit was probably not forgotten.
 * - "forgotten": the vehicle came back and the old access is still open.
 */
export type OpenAccessOrigin = "own" | "recent" | "forgotten";

const plainName = (name: string) =>
  name.trim().replace(/\s+/gu, " ").toLocaleLowerCase("pt-BR");

export function classifyOpenAccess(
  record: Pick<AccessRecord, "driverName" | "entryAtUtc">,
  {
    answeredAt,
    attempt,
    seenClosed,
  }: {
    /** When the server listed the record, on the clock of the device. */
    answeredAt: number;
    attempt: UncertainEntry | undefined;
    /** It was not open when this entry started. No clock is needed for that. */
    seenClosed: boolean;
  },
): OpenAccessOrigin {
  const enteredAt = Date.parse(record.entryAtUtc);
  const sameDriver =
    attempt !== undefined &&
    answeredAt - attempt.startedAt < attemptLifetime &&
    attempt.driverNames.some(
      (name) => plainName(name) === plainName(record.driverName),
    );
  if (
    sameDriver &&
    (attempt.knownClosed ||
      (enteredAt >= attempt.startedAt - clockDifference &&
        enteredAt <= answeredAt + clockDifference))
  )
    return "own";
  const distance = Math.abs(answeredAt - enteredAt);
  // With a wrong clock the same driver is only a hint, so ask for a check.
  return (sameDriver && distance < wrongClock) ||
    seenClosed ||
    distance < recentEntry
    ? "recent"
    : "forgotten";
}
