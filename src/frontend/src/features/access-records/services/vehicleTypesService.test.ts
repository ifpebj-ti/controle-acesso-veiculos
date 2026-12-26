import { beforeEach, describe, expect, it, vi } from "vitest";

import { api } from "../../../services/api";
import { correctVehicleType } from "./vehicleTypesService";

vi.mock("../../../services/api", () => ({ api: { put: vi.fn() } }));

const input = {
  currentVehicleType: null,
  reason: "Tipo fictício errado na entrada",
  vehicleType: "Automóvel",
};

describe("vehicleTypesService", () => {
  beforeEach(() => vi.clearAllMocks());

  it("sends the shown type, the new one and the reason", async () => {
    vi.mocked(api.put).mockResolvedValue({
      data: { vehicleId: 33, vehicleType: "Automóvel" },
    });
    await expect(correctVehicleType(33, input)).resolves.toBe("Automóvel");
    expect(vi.mocked(api.put).mock.calls).toEqual([
      ["/vehicles/33/type", input],
    ]);
  });

  it.each([{ vehicleId: 33 }, { vehicleId: 34, vehicleType: "Automóvel" }])(
    "rejects a response that does not confirm this vehicle: %j",
    async (data) => {
      vi.mocked(api.put).mockResolvedValue({ data });
      await expect(correctVehicleType(33, input)).rejects.toMatchObject({
        name: "AccessRecordsContractError",
      });
    },
  );
});
