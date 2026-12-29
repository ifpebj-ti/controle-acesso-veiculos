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

/** The record of the key was deactivated, and the answer has no state to say it. */
export const wasDeactivatedLater = (error: unknown) =>
  conflictCode(error) === "institutional_driver_already_inactive";

/**
 * Keys of the registrations of one screen, only in memory.
 *
 * While the result of an attempt is unknown, the open form keeps its key even
 * if the values change. So at most one record comes out of it: the server
 * refuses the changed values when the first ones were saved, also if they
 * arrive late. A refusal does not end an earlier doubt, so the key stays. With
 * no doubt, what is sent after a refusal or a success has a new key.
 *
 * In another form only the same content finds its key. The smallest difference,
 * or a reloaded page, is another registration. With two doubts at once, a form
 * edited into the content of the other doubt uses the key of that one, so both
 * may be saved.
 */
export function createRequestKeys() {
  /** What was sent without a known result, by content. */
  const unanswered = new Map<
    string,
    { confirmed?: boolean; requestKey: string }
  >();
  let current: string | null = null;

  const contentOf = (body: object) =>
    JSON.stringify({ ...body, confirmPossibleDuplicate: undefined });

  function forget(requestKey: string) {
    if (current === requestKey) current = null;
    for (const [content, attempt] of unanswered)
      if (attempt.requestKey === requestKey) unanswered.delete(content);
  }

  return {
    /** A consultation proved that it was saved. The same again is another one. */
    forgetSaved(body: object) {
      const saved = unanswered.get(contentOf(body));
      if (saved) forget(saved.requestKey);
    },
    /** Another registration. The same content still finds its key. */
    startOver() {
      current = null;
    },
    async send<Body extends object, Saved>(
      body: Body & Repeatable,
      post: (body: Body & RequestKey) => Promise<Saved>,
    ): Promise<Saved> {
      const content = contentOf(body);
      const earlier = unanswered.get(content);
      const requestKey = earlier?.requestKey ?? current ?? crypto.randomUUID();
      // The form does not repeat a confirmation that was already given.
      const attempt =
        earlier?.confirmed && !body.confirmPossibleDuplicate
          ? { ...body, confirmPossibleDuplicate: true }
          : body;
      const remember = () =>
        unanswered.set(content, {
          confirmed: attempt.confirmPossibleDuplicate,
          requestKey,
        });
      try {
        const saved = await post({ ...attempt, requestKey });
        forget(requestKey);
        return saved;
      } catch (error) {
        const description = describeApiError(error);
        if (mayHaveBeenSaved(description) || description.status === 408) {
          current = requestKey;
          remember();
        } else if (wasSavedWithOtherData(error)) forget(requestKey);
        else if (wasDeactivatedLater(error)) {
          // A new key for this content would undo the deactivation.
          remember();
          current = null;
        }
        throw error;
      }
    },
  };
}
