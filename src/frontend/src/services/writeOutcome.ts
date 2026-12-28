import { AxiosError, CanceledError, isAxiosError } from "axios";

import type { ApiErrorDescription } from "./api-errors";
import { currentSessionEpoch } from "./sessionEpoch";

/**
 * Limit of every write that does not set its own, applied by `api.ts`. Without
 * it, an answer that never comes would lock the form and the dialog. The write
 * may still happen after it.
 */
export const writeTimeoutMs = 30_000;

/**
 * Limit of every read that does not set its own, applied by `api.ts`. Somebody
 * waits for the screen, so it ends in an error that offers a new attempt.
 */
export const checkTimeoutMs = 20_000;

/**
 * True when nobody answered, the server failed or the answer was unreadable:
 * the write may have happened. A 4xx is a refusal and leaves no doubt.
 */
export const mayHaveBeenSaved = ({ status }: ApiErrorDescription) =>
  status === undefined || status >= 500;

/**
 * The session could not be renewed now, but was not refused either. Nothing was
 * done, so the person may send the same thing again.
 */
export const wasNotSent = (error: unknown) =>
  isAxiosError(error) &&
  error.response?.status === 401 &&
  Boolean(error.config?.sessionRenewalUnknown);

/** Nobody answered in time. What the server did is unknown. */
export const isTimeLimit = (error: unknown) =>
  isAxiosError(error) &&
  !error.response &&
  (error.code === AxiosError.ECONNABORTED ||
    error.code === AxiosError.ETIMEDOUT);

/** Throws when nobody waits for the answer any more. */
export type EnsureWanted = () => void;

/**
 * The limit of each request is not enough for a read with several of them. It
 * calls `ensureWanted` before each one. Otherwise it would go on after the
 * limit, or with the session of who signed in meanwhile.
 */
export async function withinCheckLimit<T>(
  read: (ensureWanted: EnsureWanted) => Promise<T>,
): Promise<T> {
  const session = currentSessionEpoch();
  let expired: AxiosError | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const ensureWanted = () => {
    if (expired) throw expired;
    if (session !== currentSessionEpoch())
      throw new CanceledError("The session changed.");
  };
  try {
    return await Promise.race([
      read(ensureWanted),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          expired = new AxiosError(
            "The consultation took too long.",
            AxiosError.ECONNABORTED,
          );
          reject(expired);
        }, checkTimeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** Consults after a write without an answer. Null when nobody could tell. */
export async function checkAfterWrite<T>(
  read: (ensureWanted: EnsureWanted) => Promise<T>,
): Promise<T | null> {
  try {
    return await withinCheckLimit(read);
  } catch {
    return null;
  }
}
