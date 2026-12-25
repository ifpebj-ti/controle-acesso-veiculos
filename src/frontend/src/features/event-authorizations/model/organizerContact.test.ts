import { describe, expect, it } from "vitest";

import {
  formatOrganizerPhone,
  normalizeOrganizerPhone,
} from "./organizerContact";
import { explainEventConflict, occupancyText } from "./vehicleRules";

// The same cases as EventContactPolicyTests, so both sides agree.
describe("organizer phone", () => {
  it.each([
    ["(81) 99999-0000", "+5581999990000"],
    ["81 3726.1234", "+558137261234"],
    ["+55 81 99999-0000", "+5581999990000"],
    ["(+55) 81 99999-0000", "+5581999990000"],
    ["5581999990000", "+5581999990000"],
    ["558137261234", "+558137261234"],
    ["081 99999-0000", "+5581999990000"],
    ["081 3726-1234", "+558137261234"],
    ["55 99999-0000", "+5555999990000"],
  ])("accepts %s", (value, expected) => {
    expect(normalizeOrganizerPhone(value)).toBe(expected);
  });

  it.each([
    "",
    "3726-1234",
    "81 9999-0000",
    "(01) 99999-0000",
    "+1 212 555 0100",
    "+55 81 99999-000",
    "81 99999-0000 ramal 2",
    "81+99999-0000",
    "contato@example.test",
  ])("rejects %s", (value) => {
    expect(normalizeOrganizerPhone(value)).toBeNull();
    expect(formatOrganizerPhone(value)).toBe(value);
  });

  it("formats landlines and mobiles", () => {
    expect(formatOrganizerPhone("+5581999990000")).toBe("(81) 99999-0000");
    expect(formatOrganizerPhone("+558137261234")).toBe("(81) 3726-1234");
  });
});

describe("event occupancy", () => {
  it("names an occupancy above the limit instead of an impossible fraction", () => {
    expect(occupancyText(1, 3)).toBe("1 de 3");
    expect(occupancyText(3, 1)).toBe("3, acima do limite de 1");
  });

  it("keeps other server conflicts as they came", () => {
    expect(explainEventConflict("Outro conflito.")).toBe("Outro conflito.");
  });
});
