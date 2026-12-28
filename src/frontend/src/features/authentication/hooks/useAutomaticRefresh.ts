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

  useEffect(() => {
    if (paused) return;

    let active = true;
    let requested = false;
    let timer: number | undefined;

    function schedule() {
      if (document.hidden) return;
      const renewed = consultedSession.current !== session;
      timer = window.setTimeout(consult, renewed ? 0 : nextDelay());
    }

    function consult() {
      if (document.hidden || requested) return;
      requested = true;
      consultedSession.current = session;
      void refresh().finally(() => {
        requested = false;
        // A failure may leave nothing changed on screen to schedule the next.
        if (active) schedule();
      });
    }

    function onVisibilityChange() {
      window.clearTimeout(timer);
      consult();
    }

    schedule();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      active = false;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [nextDelay, paused, refresh, session]);
}
