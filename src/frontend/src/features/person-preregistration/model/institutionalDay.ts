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

/** A second after midnight, so that the server is already on the new day. */
export const untilNextInstitutionalDay = () => {
  const now = currentInstant();
  return nextInstitutionalMidnight(now) - now + 1_000;
};

export function useInstitutionalDay() {
  const [day, setDay] = useState(() => campusToday());
  useEffect(() => {
    let timer: number | undefined;
    // An answer may put the clock back, so the day may not have changed yet.
    function schedule() {
      window.clearTimeout(timer);
      timer = window.setTimeout(refresh, untilNextInstitutionalDay());
    }
    function refresh() {
      setDay(campusToday());
      schedule();
    }
    schedule();
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  return day;
}
