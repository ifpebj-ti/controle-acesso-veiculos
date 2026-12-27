import { z } from "zod";

const serverTimeSchema = z.iso
  .datetime({ offset: true })
  .transform((value) => Date.parse(value));

/** `X-Server-Time` of an answer. Null when it is absent or unreadable. */
export function readServerTime(
  headers: Partial<Record<string, unknown>> | undefined,
): number | null {
  return serverTimeSchema.safeParse(headers?.["x-server-time"]).data ?? null;
}
