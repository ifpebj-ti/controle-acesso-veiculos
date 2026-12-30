import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { AccessRecord } from "../types";
import { OpenAccessList } from "./OpenAccessList";

const records = Array.from(
  { length: 18 },
  (_, index) =>
    ({
      categoryName: "Visitante",
      createdById: 1,
      driverName: `Pessoa Fictícia ${index + 1}`,
      entryAtUtc: "2030-06-10T12:00:00Z",
      exitAtUtc: null,
      id: index + 1,
      objective: "Reunião",
      observation: null,
      personId: index + 1,
      plate: `DEM1A${String(index + 1).padStart(2, "0")}`,
      status: "Aberto",
      updatedById: null,
      vehicleId: index + 1,
      vehicleType: "Automóvel",
    }) as AccessRecord,
);

const renderList = (items: AccessRecord[], serverNow: number | null = null) =>
  render(
    <OpenAccessList
      canExceptionallyClose={false}
      closingId={null}
      closingOperation={null}
      onExceptionalClosure={vi.fn()}
      onExit={vi.fn()}
      records={items}
      serverNow={serverNow}
    />,
  );

describe("OpenAccessList", () => {
  const now = Date.parse("2030-06-10T12:20:00Z");

  it.each([
    ["2030-06-10T12:20:00Z", now, "Prazo passou há menos de 1 min"],
    ["2030-06-10T12:10:00Z", now, "Prazo passou há 10 min"],
    ["2030-06-10T12:20:30Z", now, "Prazo termina em 1 min"],
    ["2030-06-10T12:30:00Z", now, "Prazo termina em 10 min"],
    ["2030-06-10T12:30:00Z", null, "Prazo de saída às 09:30"],
  ])("describes the deadline %s", (exitDeadlineAtUtc, serverNow, text) => {
    renderList([{ ...records[0], exitDeadlineAtUtc }, records[1]], serverNow);
    for (const layout of ["open-access-cards", "open-access-table"])
      expect(within(screen.getByTestId(layout)).getAllByText(/^Prazo/)).toEqual(
        [expect.objectContaining({ textContent: text })],
      );
  });

  it("counts the time that passed while the device slept", () => {
    vi.useFakeTimers({ now });
    try {
      renderList([records[0]], now);
      const cards = within(screen.getByTestId("open-access-cards"));
      expect(cards.getByText("20 min")).toBeInTheDocument();
      // The parent still has the time of before the sleep.
      vi.setSystemTime(now + 10 * 60_000);
      act(() => vi.advanceTimersByTime(30_000));
      expect(cards.getByText("30 min")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows a long list in parts and moves the focus to the first new record", async () => {
    renderList(records);
    const cards = within(screen.getByTestId("open-access-cards"));

    expect(cards.getAllByRole("article")).toHaveLength(12);
    expect(
      screen.getByText("12 de 18 na tela. A busca encontra todos."),
    ).toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("button", { name: "Mostrar mais 6" }),
    );

    expect(cards.getAllByRole("article")).toHaveLength(18);
    expect(document.activeElement).toHaveAccessibleName(
      "Registrar saída de DEM1A13, condutor Pessoa Fictícia 13",
    );
    expect(
      screen.queryByRole("button", { name: /^Mostrar mais/ }),
    ).not.toBeInTheDocument();
  });

  it("does not offer more when every record fits", () => {
    renderList(records.slice(0, 12));

    expect(
      screen.queryByRole("button", { name: /^Mostrar mais/ }),
    ).not.toBeInTheDocument();
  });
});
