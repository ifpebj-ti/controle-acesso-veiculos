import { describe, expect, it } from "vitest";

import { isOutdated, type MileageCorrection } from "./schemas";

type Values = [departure: number, returned: number | null];

const values = ([departureMileage, returnMileage]: Values) => ({
  departureMileage,
  returnMileage,
});

function request(
  original: Values,
  proposed: Values,
  current: Values,
  status: MileageCorrection["status"] = "Pendente",
): MileageCorrection {
  return {
    current: values(current),
    decidedAtUtc: null,
    decidedByUserId: null,
    decisionReason: null,
    driverName: "Motorista Fictício",
    id: 1,
    justification: "Justificativa fictícia.",
    original: values(original),
    plate: "TST1A23",
    proposed: values(proposed),
    requestKey: "c90b7d33-46fd-40bf-9cab-3230b650849f",
    requestedAtUtc: "2030-06-10T12:00:00Z",
    requestedByUserId: 2,
    status,
    usageId: 12,
    vehicleIdentification: null,
  };
}

describe("isOutdated", () => {
  it.each<[string, Values, Values, Values, boolean]>([
    ["nothing changed", [500, null], [300, null], [500, null], false],
    [
      "returned above the proposal",
      [500, null],
      [300, null],
      [500, 350],
      false,
    ],
    ["returned at the proposal", [500, null], [300, null], [500, 300], false],
    ["returned below the proposal", [500, null], [300, null], [500, 299], true],
    ["departure changed", [500, null], [300, null], [400, null], true],
    [
      "departure changed and returned",
      [500, null],
      [300, null],
      [400, 600],
      true,
    ],
    ["return changed", [500, 540], [500, 640], [500, 550], true],
    [
      "departure of a completed trip changed",
      [500, 540],
      [400, 540],
      [450, 540],
      true,
    ],
  ])("%s", (_case, original, proposed, current, outdated) => {
    expect(isOutdated(request(original, proposed, current))).toBe(outdated);
  });

  it("does not question a decided request", () => {
    expect(
      isOutdated(request([500, null], [300, null], [300, 540], "Aprovada")),
    ).toBe(false);
  });
});
