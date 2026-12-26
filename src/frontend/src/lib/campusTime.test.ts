import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  campusDay,
  campusInstant,
  campusToday,
  formatCampusDateTime,
  toCampusInput,
} from "./campusTime";

describe.each(["America/Recife", "UTC", "Asia/Tokyo", "America/New_York"])(
  "campus time on a device in %s",
  (timeZone) => {
    beforeEach(() => vi.stubEnv("TZ", timeZone));
    afterEach(() => {
      vi.unstubAllEnvs();
      vi.useRealTimers();
    });

    it("runs on the time zone under test", () => {
      expect(new Intl.DateTimeFormat("pt-BR").resolvedOptions().timeZone).toBe(
        timeZone,
      );
    });

    it("sends what was typed as the campus clock", () => {
      expect(campusInstant("2026-12-20T23:30")).toBe(
        "2026-12-21T02:30:00.000Z",
      );
      expect(campusInstant("2026-12-20T23:59:59.999")).toBe(
        "2026-12-21T02:59:59.999Z",
      );
    });

    it("shows the campus day while UTC is already on the next one", () => {
      const instant = "2027-01-01T02:30:00Z";
      expect(toCampusInput(instant)).toBe("2026-12-31T23:30");
      expect(campusDay(instant)).toBe("2026-12-31");
      expect(formatCampusDateTime(instant)).toBe("31/12/2026, 23:30");
    });

    it("counts days from the campus today", () => {
      vi.useFakeTimers({ now: new Date("2026-12-01T02:59:00Z") });
      expect(campusToday()).toBe("2026-11-30");
      expect(campusToday(-30)).toBe("2026-10-31");
      expect(campusToday(1)).toBe("2026-12-01");
    });
  },
);
