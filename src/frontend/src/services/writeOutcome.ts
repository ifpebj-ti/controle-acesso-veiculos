import type { ApiErrorDescription } from "./api-errors";

/**
 * True when nobody answered, the server failed or the answer was unreadable:
 * the write may have happened. A 4xx is a refusal and leaves no doubt.
 */
export const mayHaveBeenSaved = ({ status }: ApiErrorDescription) =>
  status === undefined || status >= 500;
