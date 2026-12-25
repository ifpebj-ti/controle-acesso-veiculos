import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { HourlyMovement } from "./HourlyMovement";

const day = (movement: Record<number, [number, number]> = {}) =>
  Array.from({ length: 24 }, (_, hour) => ({
    hour,
    entries: movement[hour]?.[0] ?? 0,
    exits: movement[hour]?.[1] ?? 0,
  }));

const column = (container: HTMLElement, label: string) => {
  const found = [...container.querySelectorAll(".hour-column")].find((item) =>
    item.textContent?.endsWith(label),
  );
  if (!found) throw new Error(`No column for ${label}`);
  return found;
};

describe("HourlyMovement", () => {
  it("names the busiest hour", () => {
    render(<HourlyMovement values={day({ 7: [2, 0], 8: [4, 1] })} />);

    expect(
      screen.getByText("Mais movimento às 8h: 4 entradas e 1 saída"),
    ).toBeVisible();
  });

  it("reads the hour under the pointer and returns to the busiest one", () => {
    const { container } = render(
      <HourlyMovement values={day({ 7: [1, 0], 8: [4, 1] })} />,
    );

    fireEvent.pointerEnter(column(container, "7h"));
    expect(screen.getByText("7h: 1 entrada e 0 saídas")).toBeVisible();

    const chart = container.querySelector(".hour-chart");
    if (!chart) throw new Error("No chart");
    fireEvent.pointerLeave(chart);
    expect(screen.getByText(/^Mais movimento às 8h/)).toBeVisible();
  });

  it("shows the usual hours of a day without movement", () => {
    render(<HourlyMovement values={day()} />);

    expect(
      screen.getByText("O gráfico aparece com o primeiro registro do dia."),
    ).toBeVisible();
    const hours = within(screen.getByRole("table")).getAllByRole("rowheader");
    expect(hours[0]).toHaveTextContent("6h");
    expect(hours.at(-1)).toHaveTextContent("18h");
  });

  it("widens the range and marks the hour in progress", () => {
    const { container } = render(
      <HourlyMovement currentHour={21} values={day({ 1: [1, 0] })} />,
    );

    const hours = within(screen.getByRole("table")).getAllByRole("rowheader");
    expect(hours[0]).toHaveTextContent("1h");
    expect(hours.at(-1)).toHaveTextContent("21h");
    expect(screen.getByText(/^Mais movimento à 1h/)).toBeVisible();
    expect(column(container, "21h")).toHaveAttribute("data-current", "true");
  });
});
