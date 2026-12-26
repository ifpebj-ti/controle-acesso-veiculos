import { describe, expect, it } from "vitest";

import {
  formatVehiclePlateInput,
  isValidVehiclePlate,
  normalizeVehiclePlate,
  plateIncludes,
} from "./vehiclePlate";

describe("vehicle plate policy", () => {
  it.each(["ABC1234", "abc-1234", "ABC 1234", "ABC1D23", "abc-1d23"])(
    "accepts the supported Brazilian format %s",
    (plate) => {
      expect(isValidVehiclePlate(plate)).toBe(true);
    },
  );

  it.each([
    "777777",
    "AB12345",
    "ABCD123",
    "ABC12D3",
    "ABC123",
    "ABC12345",
    "ÁBC1234",
    "ABC@123",
  ])("rejects the unsupported format %s", (plate) => {
    expect(isValidVehiclePlate(plate)).toBe(false);
  });

  it("normalizes accepted separators and case to the backend representation", () => {
    expect(normalizeVehiclePlate(" abc - 1d23 ")).toBe("ABC1D23");
  });

  it("uses the conventional visual separator only for a complete legacy plate", () => {
    expect(formatVehiclePlateInput("abc 1234")).toBe("ABC-1234");
    expect(formatVehiclePlateInput("abc-1d23")).toBe("ABC1D23");
  });

  it.each([
    ["abc 1d23", "ABC1D23"],
    ["  abc - 1d23  ", "ABC1D23"],
    ["ABC-1234", "ABC-1234"],
    ["ABC-12345", "ABC-1234"],
    ["ABC1D23456", "ABC1D23"],
    ["ABC.1D23", "ABC1D23"],
    ["abc1", "ABC1"],
  ])("limits the typed or pasted value %j to one plate", (typed, expected) => {
    expect(formatVehiclePlateInput(typed)).toBe(expected);
  });

  it.each([
    ["ABC1234", "abc-1234", true],
    ["ABC1234", "bc12", true],
    ["ABC1234", "ABD", false],
    ["ABC1234", " - ", false],
    [null, "ABC", false],
  ])("matches the plate %j for the search %j: %j", (plate, search, found) => {
    expect(plateIncludes(plate, search)).toBe(found);
  });

  it("does not turn an oversized stored value into a valid plate", () => {
    expect(isValidVehiclePlate("ABC1D234")).toBe(false);
  });
});
