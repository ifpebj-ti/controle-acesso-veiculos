import { useContext, useEffect, useRef } from "react";

import { SessionContext } from "../session/SessionContext";

interface AutomaticRefreshOptions {
  /** Time until the next consultation. Must be stable. */
  nextDelay: () => number;
  /** Something else is reading or writing, or there is nothing to keep. */
  paused: boolean;
  /** Must be stable and settle when the consultation ends, even if it fails. */
  refresh: () => Promise<unknown>;
}

/**
 * Consults again on a schedule, when the tab is shown again and as soon as the
 * session is renewed. One request at a time and never while hidden. It is not
 * human activity, so it does not postpone the end of an idle session.
 */
export function useAutomaticRefresh({
  nextDelay,
  paused,
  refresh,
}: AutomaticRefreshOptions) {
  const session = useContext(SessionContext)?.expiresAtUtc;
  const consultedSession = useRef(session);
  /** Outlives a renewal of the session, which must not start a second request. */
  const request = useRef<Promise<void> | null>(null);

  useEffect(() => {
    if (paused) {
      // Something newer replaces it, so its answer no longer matters.
      request.current = null;
      return;
    }

    let active = true;
    let timer: number | undefined;

    function schedule() {
      if (document.hidden) return;
      const renewed = consultedSession.current !== session;
      timer = window.setTimeout(consult, renewed ? 0 : nextDelay());
    }

    function consult() {
      if (document.hidden || request.current) return;
      consultedSession.current = session;
      const settled = () => {
        if (request.current === pending) request.current = null;
      };
      const pending = refresh().then(settled, settled);
      request.current = pending;
      scheduleAfter(pending);
    }

    // A failure may leave nothing changed on screen to schedule the next.
    function scheduleAfter(pending: Promise<void>) {
      void pending.then(() => {
        if (active) schedule();
      });
    }

    function onVisibilityChange() {
      window.clearTimeout(timer);
      consult();
    }

    if (request.current) scheduleAfter(request.current);
    else schedule();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      active = false;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [nextDelay, paused, refresh, session]);
}
