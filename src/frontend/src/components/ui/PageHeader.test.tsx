import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PageHeader } from "./PageHeader";

describe("PageHeader", () => {
  it("shows the title, the description and the page action", () => {
    render(
      <PageHeader
        action={<button type="button">Ação fictícia</button>}
        description="Descrição fictícia da página."
        title="Título fictício"
      />,
    );

    expect(
      screen.getByRole("heading", { level: 1, name: "Título fictício" }),
    ).toBeVisible();
    expect(screen.getByText("Descrição fictícia da página.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Ação fictícia" })).toBeVisible();
  });

  it("does not leave an empty paragraph without a description", () => {
    render(<PageHeader title="Título fictício" />);
    expect(screen.queryByRole("paragraph")).not.toBeInTheDocument();
  });
});
