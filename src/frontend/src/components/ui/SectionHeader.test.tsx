import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { SectionHeader } from "./SectionHeader";

describe("SectionHeader", () => {
  it("keeps the shared spacing and optional context", () => {
    render(
      <SectionHeader
        description="Descrição fictícia da seção."
        meta={<p>2 resultados</p>}
        title="Título da seção"
      />,
    );

    expect(
      screen.getByRole("heading", { level: 2, name: "Título da seção" }),
    ).toBeVisible();
    expect(screen.getByText("Descrição fictícia da seção.")).toHaveClass(
      "mt-1",
    );
    expect(screen.getByText("2 resultados")).toBeInTheDocument();
  });
});
