import { useEffect, useState } from "react";

const tickMs = 30_000;

/**
 * The server time of the last answer plus the time that passed since it. Only
 * the difference is measured here, so a wrong device clock changes nothing.
 */
export function useServerNow(serverTime: number | null) {
  const [tick, setTick] = useState<{ since: number; now: number } | null>(null);

  useEffect(() => {
    if (serverTime === null) return;
    const answeredAt = performance.now();
    const timer = window.setInterval(
      () =>
        setTick({
          now: serverTime + performance.now() - answeredAt,
          since: serverTime,
        }),
      tickMs,
    );
    return () => window.clearInterval(timer);
  }, [serverTime]);

  return tick?.since === serverTime ? tick.now : serverTime;
}
