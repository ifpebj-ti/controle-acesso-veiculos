import { describe, expect, it } from "vitest";

import { institutionalDepartureFormSchema } from "../schemas/institutionalUsageSchemas";
import {
  composeItinerary,
  itineraryDetailMaxLength,
  itineraryOptions,
} from "./itineraryOptions";

function validate(itineraryOption: string, itineraryDetail: string) {
  const result = institutionalDepartureFormSchema.safeParse({
    departureMileage: 100,
    driverId: 8,
    itineraryDetail,
    itineraryOption,
    vehicleId: 4,
  });
  return result.success
    ? {}
    : Object.fromEntries(
        result.error.issues.map((issue) => [issue.path[0], issue.message]),
      );
}

describe("fleet itinerary", () => {
  it("composes a readable text from the option and the detail", () => {
    expect(composeItinerary("Viagem para outra cidade", " Caruaru ")).toBe(
      "Viagem para outra cidade: Caruaru",
    );
    expect(composeItinerary("Rota de alunos", "  ")).toBe("Rota de alunos");
  });

  it.each(itineraryOptions.map((option) => option.value))(
    "never exceeds the 500 characters of the API with %s",
    (option) => {
      const longest = "x".repeat(itineraryDetailMaxLength(option));
      expect(composeItinerary(option, longest)).toHaveLength(500);
      expect(validate(option, longest)).toEqual({});
      expect(validate(option, `${longest}x`)).toEqual({
        itineraryDetail: "O itinerário deve possuir até 500 caracteres.",
      });
    },
  );

  it("requires an option, a destination and the description of another reason", () => {
    expect(validate("", "")).toEqual({
      itineraryOption: "Escolha o itinerário.",
    });
    expect(validate("Viagem para outra cidade", " ")).toEqual({
      itineraryDetail: "Informe a cidade de destino.",
    });
    expect(validate("Outro", " ")).toEqual({
      itineraryDetail: "Descreva o que será feito.",
    });
    expect(validate("Rota de alunos", "")).toEqual({});
  });
});
