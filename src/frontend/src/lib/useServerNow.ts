import { useEffect, useState } from "react";

import { startClock } from "../services/serverTime";

const tickMs = 30_000;

/** The server time of the last answer plus the time that passed since it. */
export function useServerNow(serverTime: number | null) {
  const [tick, setTick] = useState<{ since: number; now: number } | null>(null);

  useEffect(() => {
    if (serverTime === null) return;
    const now = startClock(serverTime);
    const timer = window.setInterval(
      () => setTick({ now: now(), since: serverTime }),
      tickMs,
    );
    return () => window.clearInterval(timer);
  }, [serverTime]);

  return tick?.since === serverTime ? tick.now : serverTime;
}
