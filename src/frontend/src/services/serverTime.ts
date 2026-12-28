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

/**
 * Counts from a time of the server, whatever the clock of the device says.
 * `performance.now()` may stop while a tablet sleeps and the clock may be put
 * back, so the longer of the two is the time that passed.
 */
export function startClock(serverTime: number) {
  const wall = Date.now();
  const monotonic = performance.now();
  return () =>
    serverTime + Math.max(Date.now() - wall, performance.now() - monotonic);
}

/** No answer takes longer than this to arrive. */
const latestArrivalMs = 60_000;

let lastServerTime = 0;
let serverClock: (() => number) | null = null;

/** Every answer that says the time of the server passes here, from `api.ts`. */
export function noteServerTime(headers: Headers) {
  const serverTime =
    readServerTime(headers) ?? readServerTime(headers, "x-session-server-time");
  if (serverTime === null) return;
  // An answer overtaken by a newer one says an older time.
  const delay = lastServerTime - serverTime;
  if (delay > 0 && delay < latestArrivalMs) return;
  lastServerTime = serverTime;
  serverClock = startClock(serverTime);
}

/** Now, for the server. Until it says its time, the device is all there is. */
export const currentInstant = () => (serverClock ?? Date.now)();
