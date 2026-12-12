import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { describeApiError } from "../../../services/api-errors";
import { getDailyOperationalSummary } from "../services/operationalSummaryService";
import type { DailyOperationalSummary } from "../types";
import { useOperationalSummary } from "./useOperationalSummary";

vi.mock("../../../services/api-errors", () => ({ describeApiError: vi.fn() }));
vi.mock("../services/operationalSummaryService", () => ({
  getDailyOperationalSummary: vi.fn(),
}));

const currentSummary: DailyOperationalSummary = {
  localDate: "2026-12-10",
  timeZoneId: "America/Recife",
  periodStartUtc: "2026-12-10T03:00:00Z",
  periodEndUtcExclusive: "2026-12-11T03:00:00Z",
  generalAccess: { entries: 0, exits: 0, openAtStart: 0, openAtEnd: 0 },
  institutionalUsages: {
    departures: 0,
    returns: 0,
    openAtStart: 0,
    openAtEnd: 0,
  },
  eventAccess: { entries: 0, eventsWithEntries: 0 },
  hourlyAccess: [],
  accessCategories: [],
  vehicleTypes: [],
  recentDailyAccess: [],
};

function deferredSummary() {
  let resolve!: (summary: DailyOperationalSummary) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<DailyOperationalSummary>(
    (onResolve, onReject) => {
      resolve = onResolve;
      reject = onReject;
    },
  );
  return { promise, resolve, reject };
}

describe("useOperationalSummary", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(getDailyOperationalSummary).mockResolvedValue(currentSummary);
  });

  it("validates incomplete and impossible dates without requesting them", async () => {
    const { result } = renderHook(useOperationalSummary);
    act(() => result.current.validateDate());
    expect(result.current.dateError).toBeNull();
    await waitFor(() => expect(result.current.status).toBe("ready"));

    act(() => result.current.changeDate("12/"));
    expect(result.current.dateError).toBeNull();
    act(() => result.current.validateDate());
    expect(result.current.dateError).toBe(
      "Informe uma data válida no formato dd/mm/aaaa.",
    );

    act(() => result.current.changeDate("31/02/2026"));
    expect(result.current.dateError).toBe("Informe uma data válida.");
    act(() => result.current.changeDate("10/12/2026"));
    act(() => result.current.validateDate());
    expect(result.current.dateError).toBeNull();
    expect(getDailyOperationalSummary).toHaveBeenCalledTimes(1);
  });

  it("retries the applied date after access is denied and preserves the unsubmitted input", async () => {
    const chosen = { ...currentSummary, localDate: "2026-12-09" };
    vi.mocked(getDailyOperationalSummary)
      .mockResolvedValueOnce(currentSummary)
      .mockRejectedValueOnce(new Error("denied"))
      .mockResolvedValueOnce(chosen);
    vi.mocked(describeApiError).mockReturnValue({
      kind: "access-denied",
      status: 403,
      message: "Consulta não autorizada.",
    });

    const { result } = renderHook(useOperationalSummary);
    await waitFor(() => expect(result.current.status).toBe("ready"));
    act(() => result.current.changeDate("09/12/2026"));
    await waitFor(() => expect(result.current.status).toBe("denied"));
    expect(result.current.errorMessage).toBe("Consulta não autorizada.");

    act(() => result.current.changeDate("08/"));
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.summary).toEqual(chosen));
    expect(result.current.dateInput).toBe("08/");
    expect(getDailyOperationalSummary).toHaveBeenLastCalledWith(
      chosen.localDate,
    );
    expect(result.current.errorMessage).toBeNull();
  });

  it.each(["success", "failure"] as const)(
    "ignores a superseded request's late %s after the date changes",
    async (outcome) => {
      const older = deferredSummary();
      const latest = { ...currentSummary, localDate: "2026-12-08" };
      vi.mocked(getDailyOperationalSummary)
        .mockReturnValueOnce(older.promise)
        .mockResolvedValueOnce(latest);

      const { result } = renderHook(useOperationalSummary);
      expect(result.current.status).toBe("loading");
      act(() => result.current.changeDate("08/12/2026"));
      await waitFor(() => expect(result.current.summary).toEqual(latest));

      await act(async () => {
        if (outcome === "success") older.resolve(currentSummary);
        else older.reject(new Error("superseded initial request"));
      });
      expect(result.current.status).toBe("ready");
      expect(result.current.summary).toEqual(latest);
      expect(result.current.dateInput).toBe("08/12/2026");
      expect(result.current.errorMessage).toBeNull();
      expect(describeApiError).not.toHaveBeenCalled();
    },
  );
});
