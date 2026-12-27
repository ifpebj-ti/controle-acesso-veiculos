import { describe, expect, it } from "vitest";

import { nextInstitutionalMidnight } from "./institutionalDay";

describe("next institutional midnight", () => {
  it.each([
    ["2026-11-13T02:59:00Z", "2026-11-13T03:00:00Z"],
    ["2026-11-13T03:00:00Z", "2026-11-14T03:00:00Z"],
    ["2026-12-31T20:00:00Z", "2027-01-01T03:00:00Z"],
  ])("comes after %s at %s", (now, midnight) => {
    expect(nextInstitutionalMidnight(Date.parse(now))).toBe(
      Date.parse(midnight),
    );
  });
});
