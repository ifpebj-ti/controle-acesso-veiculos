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
 * Milliseconds since it was called. `performance.now()` may stop while a tablet
 * sleeps and the clock of the device may be put back, so the longer of the two
 * is the time that passed. A clock put forward looks the same as a sleep.
 */
export function startStopwatch() {
  const wall = Date.now();
  const monotonic = performance.now();
  return () => Math.max(Date.now() - wall, performance.now() - monotonic);
}

let serverClock: (() => number) | null = null;

/**
 * Every answer that says the time of the server passes here, from `api.ts`, with
 * how long the request took. The server wrote its time during the request, so
 * now is between that time and that time plus the duration. The known time only
 * changes when it is outside, and then as little as possible: a slow answer does
 * not put it back, and a wrong one is corrected.
 */
export function noteServerTime(headers: Headers, tookMs = 0) {
  const serverTime =
    readServerTime(headers) ?? readServerTime(headers, "x-session-server-time");
  if (serverTime === null) return;
  const known = serverClock?.() ?? serverTime;
  const now = Math.min(Math.max(known, serverTime), serverTime + tookMs);
  const elapsed = startStopwatch();
  serverClock = () => now + elapsed();
}

/** Now, for the server. Until it says its time, the device is all there is. */
export const currentInstant = () => (serverClock ?? Date.now)();
