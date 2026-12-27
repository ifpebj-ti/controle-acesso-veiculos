import { useEffect, useRef, useState } from "react";

import {
  readPaperFailure,
  type PaperAction,
  type PaperFailure,
} from "./paperFailure";

interface Intent<Body, Draft> {
  /** Frozen on the first attempt, so that a new attempt is the same request. */
  body?: Body;
  draft?: Draft;
  failure: PaperFailure | null;
  key: string;
  phase: "draft" | "sending" | "uncertain";
  /** Found again after signing in or coming back to the screen. */
  recovered?: boolean;
}

interface PaperIntentOptions<Body, Receipt> {
  action: PaperAction;
  /** Who and what the intention belongs to. Nobody else can recover it. */
  owner: string;
  send: (key: string, body: Body) => Promise<Receipt>;
}

/**
 * Only in memory, and only while an answer is missing or the session ended.
 * It lets the same person find the typed values, and the same key, after
 * signing in again or leaving the screen.
 */
const unanswered = new Map<string, Intent<unknown, unknown>>();

export function forgetPaperIntents() {
  unanswered.clear();
}

export const hasPaperIntent = (action: PaperAction, owner: string) =>
  unanswered.has(`${action}:${owner}`);

function recall<Body, Draft>(action: PaperAction, slot: string) {
  const intent = unanswered.get(slot) as Intent<Body, Draft> | undefined;
  if (!intent) return null;
  return {
    ...intent,
    failure:
      intent.phase === "uncertain"
        ? (intent.failure ?? readPaperFailure(action, null))
        : null,
    recovered: true,
  };
}

/**
 * The key was taken by other values, or the server asked for a different
 * content. What is sent next is another intention.
 */
const spentKeys = [
  "paper_exit_confirmation_not_needed",
  "paper_exit_not_recorded",
  "paper_incident_changed",
  "paper_request_changed",
];
/** Refused before the server looked for an earlier attempt. */
const inconclusive = [401, 403, 429];

export function usePaperIntent<Body, Draft, Receipt>({
  action,
  owner,
  send,
}: PaperIntentOptions<Body, Receipt>) {
  const slot = `${action}:${owner}`;
  const [intent, setIntent] = useState<Intent<Body, Draft>>(
    () =>
      recall<Body, Draft>(action, slot) ?? {
        failure: null,
        key: crypto.randomUUID(),
        phase: "draft",
      },
  );
  // Read by the second click of a double click, before React renders.
  const sending = useRef(false);

  // Back on screen, a refused intention is an ordinary draft again.
  useEffect(() => {
    if (unanswered.get(slot)?.phase === "draft") unanswered.delete(slot);
  }, [slot]);

  useEffect(() => {
    if (intent.phase === "draft") return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [intent.phase]);

  /** Answers the receipt or the failure, or null for a repeated click. */
  async function submit(
    typed: Body,
    draft: Draft,
  ): Promise<{ failure: PaperFailure } | { receipt: Receipt } | null> {
    if (sending.current) return null;
    sending.current = true;
    const repeating = intent.phase === "uncertain" && intent.body !== undefined;
    const body = repeating ? intent.body! : typed;
    const attempt = {
      body,
      draft: repeating ? intent.draft : draft,
      failure: null,
      key: intent.key,
    };
    unanswered.set(slot, { ...attempt, phase: "uncertain" });
    setIntent({ ...attempt, phase: "sending" });
    try {
      const receipt = await send(intent.key, body);
      unanswered.delete(slot);
      setIntent({ failure: null, key: crypto.randomUUID(), phase: "draft" });
      return { receipt };
    } catch (error) {
      const failure = readPaperFailure(action, error);
      const uncertain =
        failure.kind === "uncertain" ||
        (repeating && inconclusive.includes(failure.status!));
      const next: Intent<Body, Draft> = {
        ...attempt,
        failure,
        key: spentKeys.includes(failure.code ?? "")
          ? crypto.randomUUID()
          : intent.key,
        phase: uncertain ? "uncertain" : "draft",
      };
      if (uncertain || failure.status === 401) unanswered.set(slot, next);
      else unanswered.delete(slot);
      setIntent(next);
      return { failure };
    } finally {
      sending.current = false;
    }
  }

  return { ...intent, submit };
}
