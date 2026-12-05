import { act, cleanup, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { AccessRecord } from "../types";
import { MotorcycleTaxiAlert } from "./MotorcycleTaxiAlert";

const entryAtUtc = "2026-12-01T12:00:00Z";
const deadline = Date.parse(entryAtUtc) + 600_000;
const motorcycleTaxi: AccessRecord = {
  id: 1,
  vehicleId: 1,
  personId: 1,
  plate: "ABC1D23",
  driverName: "Condutor Fictício",
  categoryName: "Mototáxi",
  objective: "Desembarque",
  entryAtUtc,
  exitAtUtc: null,
  status: "Aberto",
  createdById: 1,
  updatedById: null,
  observation: null,
};

function renderAlert(
  overrides: Partial<ComponentProps<typeof MotorcycleTaxiAlert>["access"]> = {},
) {
  const access = {
    closingId: null,
    isRefreshing: false,
    lastUpdatedAt: new Date(deadline),
    queryError: null,
    records: [motorcycleTaxi],
    refresh: vi.fn().mockResolvedValue(true),
    status: "ready" as const,
    ...overrides,
  };
  const view = render(
    <MemoryRouter>
      <MotorcycleTaxiAlert access={access} />
    </MemoryRouter>,
  );
  function update(changes: Partial<typeof access>) {
    view.rerender(
      <MemoryRouter>
        <MotorcycleTaxiAlert access={{ ...access, ...changes }} />
      </MemoryRouter>,
    );
  }
  return { access, update };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("MotorcycleTaxiAlert", () => {
  it("rechecks at the exact deadline and only announces after a fresh open-list response", () => {
    vi.useFakeTimers();
    vi.setSystemTime(deadline - 1000);
    const { access, update } = renderAlert({
      lastUpdatedAt: new Date(deadline - 1000),
    });
    const region = screen.getByRole("status");
    expect(region).toBeEmptyDOMElement();
    act(() => vi.advanceTimersByTime(999));
    expect(access.refresh).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(access.refresh).toHaveBeenCalledOnce();
    expect(region).toBeEmptyDOMElement();
    update({ lastUpdatedAt: new Date(deadline) });
    expect(region).toHaveTextContent("1 mototáxi está há 10 minutos ou mais");
    expect(screen.getByRole("link")).toHaveAttribute(
      "href",
      "/acessos/abertos",
    );
  });

  it("counts only open motorcycle taxis and clears the notice after an exit", () => {
    const { update } = renderAlert({
      records: [
        motorcycleTaxi,
        { ...motorcycleTaxi, id: 2, categoryName: "Visitante" },
        {
          ...motorcycleTaxi,
          id: 3,
          exitAtUtc: entryAtUtc,
          status: "Encerrado",
        },
        { ...motorcycleTaxi, id: 4, entryAtUtc: "invalid" },
      ],
    });
    const region = screen.getByRole("status");
    expect(region).toHaveTextContent("1 mototáxi");
    update({ records: [] });
    expect(region).toBeEmptyDOMElement();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("withdraws a stale count after a failure and recovers after a successful check", () => {
    const { update } = renderAlert();
    const region = screen.getByRole("status");
    update({ queryError: "Falha" });
    expect(region).toHaveTextContent("Não foi possível confirmar");
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    update({ lastUpdatedAt: new Date(deadline + 30_000) });
    expect(region).toHaveTextContent("1 mototáxi");
  });

  it("pauses in a hidden tab, checks on return, and waits for the running request", () => {
    vi.useFakeTimers();
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    const { access, update } = renderAlert();
    act(() => vi.advanceTimersByTime(60_000));
    expect(access.refresh).not.toHaveBeenCalled();
    hidden.mockReturnValue(false);
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    expect(access.refresh).toHaveBeenCalledOnce();
    update({ isRefreshing: true });
    act(() => vi.advanceTimersByTime(60_000));
    expect(access.refresh).toHaveBeenCalledOnce();
  });
});
