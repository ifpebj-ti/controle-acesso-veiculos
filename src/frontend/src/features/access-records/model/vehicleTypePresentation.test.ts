import { describe, expect, it } from "vitest";

import { getVehiclePresentation } from "./vehicleTypePresentation";

describe("getVehiclePresentation", () => {
  it.each([
    ["Automóvel", "car"],
    ["Caminhonete", "pickup"],
    ["Caminhão", "truck"],
    ["Micro-ônibus", "minibus"],
    ["Ônibus", "bus"],
    ["Van", "van"],
    ["Motocicleta", "motorcycle"],
    ["Veículo de emergência", "ambulance"],
    ["Retroescavadeira", "tractor"],
    ["Trator agrícola", "tractor"],
    ["Tipo fictício", "vehicle"],
  ])("draws %s with its own shape", (type, icon) => {
    expect(getVehiclePresentation(type)).toMatchObject({ icon, label: type });
  });

  it("does not guess a type that was not informed", () => {
    expect(getVehiclePresentation("  ")).toEqual({
      icon: "vehicle",
      kind: "unknown",
      label: "Não informado",
    });
  });
});
