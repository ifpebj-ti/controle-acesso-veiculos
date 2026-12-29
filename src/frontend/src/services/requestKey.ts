import { isAxiosError } from "axios";

import { describeApiError } from "./api-errors";
import { mayHaveBeenSaved } from "./writeOutcome";

/** Identifies one intention to save. The server keeps one record for each key. */
export interface RequestKey {
  requestKey: string;
}

interface Repeatable {
  confirmPossibleDuplicate?: boolean;
}

/** The stable cause of a refusal, or null. */
export function conflictCode(error: unknown) {
  const data: unknown = isAxiosError(error) ? error.response?.data : null;
  return data &&
    typeof data === "object" &&
    "code" in data &&
    typeof data.code === "string"
    ? data.code
    : null;
}

/** An earlier attempt was saved, with the values it had then. */
export const wasSavedWithOtherData = (error: unknown) =>
  conflictCode(error)?.endsWith("_request_key_reused") ?? false;

/**
 * Keys of the registrations of one screen, only in memory.
 *
 * While the result of an attempt is unknown, the open form keeps its key even
 * if the values change. So at most one record comes out of it: the server
 * refuses the changed values when the first ones were saved, also if they
 * arrive late. After a refusal or a success, what is sent next has a new key.
 */
export function createRequestKeys() {
  /** What was sent without a known result, by content. */
  const unanswered = new Map<
    string,
    { confirmed?: boolean; requestKey: string }
  >();
  let current: string | null = null;

  return {
    /** Another registration. The same content still finds its key. */
    startOver() {
      current = null;
    },
    async send<Body extends object, Saved>(
      body: Body & Repeatable,
      post: (body: Body & RequestKey) => Promise<Saved>,
    ): Promise<Saved> {
      const content = JSON.stringify({
        ...body,
        confirmPossibleDuplicate: undefined,
      });
      const earlier = unanswered.get(content);
      const requestKey = current ?? earlier?.requestKey ?? crypto.randomUUID();
      // The form does not repeat a confirmation that was already given.
      const attempt =
        earlier?.confirmed && !body.confirmPossibleDuplicate
          ? { ...body, confirmPossibleDuplicate: true }
          : body;
      const forget = () => {
        current = null;
        for (const [sent, attempted] of unanswered)
          if (attempted.requestKey === requestKey) unanswered.delete(sent);
      };
      try {
        const saved = await post({ ...attempt, requestKey });
        forget();
        return saved;
      } catch (error) {
        const description = describeApiError(error);
        if (mayHaveBeenSaved(description) || description.status === 408) {
          current = requestKey;
          unanswered.set(content, {
            confirmed: attempt.confirmPossibleDuplicate,
            requestKey,
          });
        } else if (wasSavedWithOtherData(error)) forget();
        throw error;
      }
    },
  };
}
