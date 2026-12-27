import type { ApiErrorDescription } from "./api-errors";

/**
 * Limit of an exit or a return. Without it, an answer that never comes would
 * lock the dialog and pause the deadline checks. The write may still happen.
 */
export const writeTimeoutMs = 30_000;

/**
 * True when nobody answered, the server failed or the answer was unreadable:
 * the write may have happened. A 4xx is a refusal and leaves no doubt.
 */
export const mayHaveBeenSaved = ({ status }: ApiErrorDescription) =>
  status === undefined || status >= 500;
