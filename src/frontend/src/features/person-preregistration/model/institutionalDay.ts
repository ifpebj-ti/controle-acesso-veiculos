import { useEffect, useState } from "react";

import {
  campusDay,
  campusToday,
  dayMilliseconds,
  parseCampusTime,
} from "../../../lib/campusTime";
import { currentInstant } from "../../../services/serverTime";

// The API rechecks the day on submit.
export const nextInstitutionalMidnight = (now = currentInstant()) =>
  parseCampusTime(`${campusDay(now)}T00:00`) + dayMilliseconds;

export function useInstitutionalDay() {
  const [day, setDay] = useState(() => campusToday());
  useEffect(() => {
    const refresh = () => setDay(campusToday());
    const timer = window.setTimeout(
      refresh,
      Math.max(1, nextInstitutionalMidnight() - currentInstant() + 1),
    );
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [day]);
  return day;
}
