import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { AccessHistoryCategoryTabs } from "./AccessHistoryCategoryTabs";

function renderShelf() {
  const onSelect = vi.fn();
  render(
    <AccessHistoryCategoryTabs
      activeCategory="Visitante"
      categoryCounts={{ Visitante: 0 }}
      categoryCountsStatus="ready"
      onSelect={onSelect}
      requestStatus="ready"
    />,
  );

  const viewport = screen.getByRole("group", {
    name: "Categorias do histórico",
  });
  const buttons = within(viewport).getAllByRole("button");
  const first = buttons[0];
  const second = buttons[1];
  const last = buttons.at(-1)!;
  const scrollBy = vi.fn();
  Object.defineProperties(viewport, {
    clientWidth: { value: 100 },
    scrollWidth: { value: 400 },
    scrollBy: { value: scrollBy },
  });
  vi.spyOn(viewport, "getBoundingClientRect").mockReturnValue(
    new DOMRect(0, 0, 100, 30),
  );
  vi.spyOn(first, "getBoundingClientRect").mockReturnValue(
    new DOMRect(-5, 0, 30, 30),
  );
  vi.spyOn(second, "getBoundingClientRect").mockReturnValue(
    new DOMRect(30, 0, 30, 30),
  );
  vi.spyOn(last, "getBoundingClientRect").mockReturnValue(
    new DOMRect(120, 0, 30, 30),
  );
  return { first, second, last, viewport, onSelect, scrollBy };
}

describe("AccessHistoryCategoryTabs", () => {
  it("reveals categories with the keyboard while preserving the current filter until activation", async () => {
    const user = userEvent.setup();
    const { first, second, last, onSelect, scrollBy } = renderShelf();
    first.focus();
    await user.keyboard("{End}");
    expect(last).toHaveFocus();
    expect(scrollBy).toHaveBeenCalledWith({ left: 58, behavior: "auto" });
    await user.keyboard("{Home}");
    expect(first).toHaveFocus();
    expect(scrollBy).toHaveBeenCalledWith({ left: -13, behavior: "auto" });
    await user.keyboard("{ArrowRight}");
    expect(second).toHaveFocus();
    await user.keyboard("{ArrowLeft}");
    expect(first).toHaveFocus();
    expect(onSelect).not.toHaveBeenCalled();

    expect(first).toHaveAttribute("aria-pressed", "true");
    expect(first).toHaveAccessibleDescription(
      "0 registros no período e filtros atuais.",
    );
    expect(second).toHaveAccessibleDescription("Contagem indisponível.");
    await user.keyboard("{Enter}");
    expect(onSelect).toHaveBeenCalledExactlyOnceWith("");
  });

  it("offers scroll controls only for edges with content remaining", async () => {
    const user = userEvent.setup();
    const { viewport, scrollBy, onSelect } = renderShelf();
    const previous = await screen.findByRole("button", {
      name: "Ver categorias anteriores",
    });
    const next = screen.getByRole("button", {
      name: "Ver próximas categorias",
    });
    expect(previous).toBeDisabled();
    expect(next).toBeEnabled();
    await user.click(next);
    expect(scrollBy).toHaveBeenCalledWith({ left: 80, behavior: "auto" });

    viewport.scrollLeft = 300;
    fireEvent.scroll(viewport);
    await waitFor(() => expect(next).toBeDisabled());
    expect(previous).toBeEnabled();
    await user.click(previous);
    expect(scrollBy).toHaveBeenCalledWith({ left: -80, behavior: "auto" });
    expect(onSelect).not.toHaveBeenCalled();
  });
});
