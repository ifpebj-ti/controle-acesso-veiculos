import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getDailyOperationalSummary } from "../../operational-summary";
import type { DailyOperationalSummary } from "../../operational-summary/types";
import { FleetDailyIndicators } from "./FleetDailyIndicators";

vi.mock("../../operational-summary", () => ({
  getDailyOperationalSummary: vi.fn(),
}));

function summary(averageCompletedUsageSeconds?: number | null) {
  return {
    institutionalUsages: {
      departures: 2,
      returns: 1,
      openAtStart: 0,
      openAtEnd: 1,
      averageCompletedUsageSeconds,
    },
  } as DailyOperationalSummary;
}

function pendingSummary() {
  let resolve!: (value: DailyOperationalSummary) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<DailyOperationalSummary>(
    (onResolve, onReject) => {
      resolve = onResolve;
      reject = onReject;
    },
  );
  return { promise, reject, resolve };
}

describe("FleetDailyIndicators", () => {
  beforeEach(() => vi.clearAllMocks());

  it.each([
    [undefined, "Indisponível"],
    [null, "Sem retornos"],
    [0, "0 min"],
    [20, "Menos de 1 min"],
    [2_700, "45 min"],
    [7_260, "2 h 1 min"],
  ])("presents an average of %s seconds as %s", async (seconds, label) => {
    vi.mocked(getDailyOperationalSummary).mockResolvedValue(summary(seconds));
    render(<FleetDailyIndicators movementRevision={0} />);
    expect(
      (await screen.findByText("Tempo médio de uso")).nextElementSibling,
    ).toHaveTextContent(label);
  });

  it("ignores a refresh request while the summary is loading", async () => {
    const pending = pendingSummary();
    vi.mocked(getDailyOperationalSummary).mockReturnValue(pending.promise);
    const user = userEvent.setup();
    render(<FleetDailyIndicators movementRevision={0} />);
    const refresh = screen.getByRole("button", {
      name: "Atualizar indicadores",
    });
    expect(refresh).toHaveAttribute("aria-disabled", "true");
    await user.click(refresh);
    expect(getDailyOperationalSummary).toHaveBeenCalledOnce();
    await act(async () => pending.resolve(summary(60)));
    expect(refresh).toHaveAttribute("aria-disabled", "false");
  });

  it.each(["resolve", "reject"] as const)(
    "discards an outdated summary that settles late with %s",
    async (outcome) => {
      const outdated = pendingSummary();
      vi.mocked(getDailyOperationalSummary)
        .mockReturnValueOnce(outdated.promise)
        .mockResolvedValueOnce(summary(2_700));
      const { rerender } = render(
        <FleetDailyIndicators movementRevision={0} />,
      );
      rerender(<FleetDailyIndicators movementRevision={1} />);
      expect(await screen.findByText("45 min")).toBeVisible();
      await act(async () => {
        if (outcome === "resolve") outdated.resolve(summary(7_260));
        else outdated.reject(new Error("offline"));
      });
      expect(screen.getByText("45 min")).toBeVisible();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    },
  );
});
