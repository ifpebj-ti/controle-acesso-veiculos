import { describe, expect, it } from "vitest";

import { authorLimit, authorOptions } from "./paperAuthor";

const porteiro = "Porteiro" as const;
const vigilante = "Vigilante" as const;

describe("author of the sheet", () => {
  it("adds the profile only to a repeated name", () => {
    expect(
      authorOptions([
        { name: "Ana Fictícia", profile: porteiro },
        { name: "ana fictícia", profile: vigilante },
        { name: "Bruno Fictício", profile: porteiro },
        { name: "Bruno Fictício Filho", profile: porteiro },
      ]).map(({ value }) => value),
    ).toEqual([
      "Ana Fictícia (Porteiro)",
      "ana fictícia (Vigilante)",
      "Bruno Fictício",
      "Bruno Fictício Filho",
    ]);
  });

  it("stays inside the limit and shows one option for equal texts", () => {
    const name = "N".repeat(150);
    const options = authorOptions([
      { name, profile: porteiro },
      { name, profile: porteiro },
      { name, profile: vigilante },
    ]);
    expect(options).toHaveLength(2);
    expect(options[1].value).toHaveLength(authorLimit);
    expect(options[1].value).toMatch(/ \(Vigilante\)$/u);
  });
});
