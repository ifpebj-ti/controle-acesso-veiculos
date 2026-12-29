import { z } from "zod";

const serverTimeSchema = z.iso
  .datetime({ offset: true })
  .transform((value) => Date.parse(value));

type Headers = Partial<Record<string, unknown>> | undefined;

/** `X-Server-Time` of an answer. Null when it is absent or unreadable. */
export function readServerTime(
  headers: Headers,
  name = "x-server-time",
): number | null {
  return serverTimeSchema.safeParse(headers?.[name]).data ?? null;
}

/** No answer takes longer than this to arrive. */
const latestArrivalMs = 60_000;

let serverClock: (() => number) | null = null;

/**
 * Every answer that says the time of the server passes here, from `api.ts`.
 *
 * `performance.now()` may stop while a tablet sleeps and the clock of the device
 * may be put back, so the longer of the two is the time that passed. A clock put
 * forward looks the same as a sleep: the time is ahead by as much until the next
 * answer, and by less than a minute it is not corrected.
 */
export function noteServerTime(headers: Headers) {
  const serverTime =
    readServerTime(headers) ?? readServerTime(headers, "x-session-server-time");
  if (serverTime === null) return;
  // A slow answer says an older time and must not put back the one already
  // known. Older than any answer can be, what is wrong is the known one.
  const delay = serverClock ? serverClock() - serverTime : 0;
  if (delay > 0 && delay < latestArrivalMs) return;
  const wall = Date.now();
  const monotonic = performance.now();
  serverClock = () =>
    serverTime + Math.max(Date.now() - wall, performance.now() - monotonic);
}

/** Now, for the server. Until it says its time, the device is all there is. */
export const currentInstant = () => (serverClock ?? Date.now)();
