import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  countAccessHistoryByCategory,
  searchAccessHistory,
} from "../services/accessRecordsService";
import type { PagedAccessRecords } from "../types";
import { useAccessHistory } from "./useAccessHistory";

vi.mock("../services/accessRecordsService", () => ({
  countAccessHistoryByCategory: vi.fn(),
  searchAccessHistory: vi.fn(),
}));

const emptyPage: PagedAccessRecords = {
  items: [],
  page: 1,
  pageSize: 25,
  totalCount: 0,
  totalPages: 0,
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

describe("useAccessHistory", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(searchAccessHistory).mockResolvedValue(emptyPage);
    vi.mocked(countAccessHistoryByCategory).mockResolvedValue({});
  });

  it("searches whole campus days on a device in another time zone", async () => {
    vi.stubEnv("TZ", "Asia/Tokyo");
    vi.useFakeTimers({ now: new Date("2026-12-21T02:30:00Z") });
    try {
      const { result } = renderHook(useAccessHistory);
      await act(async () => undefined);
      act(() => result.current.selectPeriod("7"));

      expect(result.current.draft).toMatchObject({
        fromDate: "2026-12-13",
        toDate: "2026-12-20",
      });
      await act(async () => result.current.applyFilters());
      expect(searchAccessHistory).toHaveBeenLastCalledWith(
        expect.objectContaining({
          from: "2026-12-13T03:00:00.000Z",
          to: "2026-12-21T02:59:59.999Z",
        }),
      );
    } finally {
      vi.useRealTimers();
      vi.unstubAllEnvs();
    }
  });

  it.each(["applyFilters", "selectCategory"] as const)(
    "moves a ready period to the new campus day in %s",
    async (action) => {
      vi.useFakeTimers({ now: new Date("2026-12-21T02:30:00Z") });
      try {
        const { result } = renderHook(useAccessHistory);
        await act(async () => undefined);
        // Midnight at the campus passes with the screen open.
        vi.setSystemTime(new Date("2026-12-21T03:30:00Z"));
        await act(async () => result.current[action]("Visitante"));

        expect(searchAccessHistory).toHaveBeenLastCalledWith(
          expect.objectContaining({
            from: "2026-11-21T03:00:00.000Z",
            to: "2026-12-22T02:59:59.999Z",
          }),
        );
        expect(result.current.draft.toDate).toBe("2026-12-21");
      } finally {
        vi.useRealTimers();
      }
    },
  );

  it("keeps twelve months in the limit when midnight passes during the choice", async () => {
    const { result } = renderHook(useAccessHistory);
    await act(async () => undefined);
    const clock = vi
      .spyOn(Date, "now")
      .mockReturnValue(Date.parse("2026-12-21T03:00:00.001Z"))
      .mockReturnValueOnce(Date.parse("2026-12-21T02:59:59.999Z"));
    try {
      act(() => result.current.selectPeriod("365"));
    } finally {
      clock.mockRestore();
    }
    const { fromDate, toDate } = result.current.draft;
    expect((Date.parse(toDate) - Date.parse(fromDate)) / 86_400_000).toBe(365);
  });

  it("keeps the dates that the person chose", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-21T02:30:00Z") });
    try {
      const { result } = renderHook(useAccessHistory);
      await act(async () => undefined);
      act(() =>
        result.current.setDraft({
          ...result.current.draft,
          fromDate: "2026-12-10",
          period: "custom",
          toDate: "2026-12-20",
        }),
      );
      vi.setSystemTime(new Date("2026-12-21T03:30:00Z"));
      await act(async () => result.current.applyFilters());

      expect(searchAccessHistory).toHaveBeenLastCalledWith(
        expect.objectContaining({
          from: "2026-12-10T03:00:00.000Z",
          to: "2026-12-21T02:59:59.999Z",
        }),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it.each(["success", "error"] as const)(
    "keeps the current category counts after a stale %s",
    async (outcome) => {
      const obsolete = deferred<Record<string, number>>();
      vi.mocked(countAccessHistoryByCategory)
        .mockReturnValueOnce(obsolete.promise)
        .mockResolvedValueOnce({ Visitante: 3 });
      const { result } = renderHook(useAccessHistory);

      act(() =>
        result.current.setDraft({ ...result.current.draft, plate: "DEM1A23" }),
      );
      act(() => result.current.applyFilters());
      await waitFor(() =>
        expect(result.current.categoryCounts).toEqual({ Visitante: 3 }),
      );
      expect(countAccessHistoryByCategory).toHaveBeenLastCalledWith(
        expect.objectContaining({ plate: "DEM1A23", page: 1, pageSize: 1 }),
        expect.any(Array),
      );

      await act(async () => {
        if (outcome === "success") obsolete.resolve({ Visitante: 25 });
        else obsolete.reject(new Error("obsolete category request"));
      });

      expect(result.current.categoryCountsStatus).toBe("ready");
      expect(result.current.categoryCounts).toEqual({ Visitante: 3 });
    },
  );

  it.each(["success", "error"] as const)(
    "keeps the current history page after a stale %s",
    async (outcome) => {
      const obsolete = deferred<PagedAccessRecords>();
      const pageTwo = { ...emptyPage, page: 2, totalPages: 2, totalCount: 26 };
      vi.mocked(searchAccessHistory)
        .mockReturnValueOnce(obsolete.promise)
        .mockResolvedValueOnce(pageTwo);
      const { result } = renderHook(useAccessHistory);

      act(() => result.current.goToPage(2));
      await waitFor(() => expect(result.current.result).toEqual(pageTwo));
      expect(searchAccessHistory).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 2 }),
      );

      await act(async () => {
        if (outcome === "success") obsolete.resolve(emptyPage);
        else obsolete.reject(new Error("obsolete history request"));
      });

      expect(result.current.result).toEqual(pageTwo);
      expect(result.current.requestStatus).toBe("ready");
      expect(result.current.errorMessage).toBeNull();
    },
  );
});
