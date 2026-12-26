import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  describeApiError,
  getApiValidationErrors,
} from "../../../services/api-errors";
import { searchInstitutionalUsageHistory } from "../services/institutionalUsagesService";
import type { InstitutionalVehicleUsagePage } from "../types";
import { useInstitutionalUsageHistory } from "./useInstitutionalUsageHistory";

vi.mock("../services/institutionalUsagesService", () => ({
  searchInstitutionalUsageHistory: vi.fn(),
}));
vi.mock("../../../services/api-errors", () => ({
  describeApiError: vi.fn(),
  getApiValidationErrors: vi.fn(),
}));

const searchHistory = vi.mocked(searchInstitutionalUsageHistory);
const emptyPage: InstitutionalVehicleUsagePage = {
  items: [],
  page: 1,
  pageSize: 25,
  totalCount: 0,
  totalPages: 0,
};

function mockFilterErrors() {
  searchHistory.mockRejectedValueOnce(new Error("validation"));
  vi.mocked(describeApiError).mockReturnValue({
    kind: "validation",
    message: "Revise os filtros.",
    status: 400,
  });
  vi.mocked(getApiValidationErrors).mockReturnValue({
    period: "Intervalo inválido.",
    plate: "Placa inválida.",
    unknown: "Campo não reconhecido.",
  });
}

describe("useInstitutionalUsageHistory", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    searchHistory.mockResolvedValue(emptyPage);
  });

  it("keeps history idle when fetching is disabled", () => {
    const { result } = renderHook(() => useInstitutionalUsageHistory(false));
    act(() => result.current.retry());

    expect(result.current.status).toBe("idle");
    expect(searchHistory).not.toHaveBeenCalled();
  });

  it.each([
    ["", "2026-12-01T10:00"],
    ["2026-12-01T10:00", ""],
    ["2026-12-02T10:00", "2026-12-01T10:00"],
    ["2025-12-01T10:00", "2026-12-05T10:00"],
  ])(
    "rejects an invalid period (%s to %s) before searching",
    async (fromUtc, toUtc) => {
      const { result } = renderHook(() => useInstitutionalUsageHistory(true));
      await waitFor(() => expect(result.current.status).toBe("ready"));

      act(() =>
        result.current.setDraft({ ...result.current.draft, fromUtc, toUtc }),
      );
      act(() => result.current.applyFilters());

      expect(result.current.filterError).toContain("366 dias");
      expect(searchHistory).toHaveBeenCalledOnce();
    },
  );

  it("keeps other field errors until the operator edits those fields", async () => {
    mockFilterErrors();
    const { result } = renderHook(() => useInstitutionalUsageHistory(true));
    await waitFor(() =>
      expect(result.current.serverFilterErrors).toEqual({
        period: "Intervalo inválido.",
        plate: "Placa inválida.",
      }),
    );

    act(() =>
      result.current.setDraft({ ...result.current.draft, plate: "ABC1D23" }),
    );

    expect(result.current.serverFilterErrors).toEqual({
      period: "Intervalo inválido.",
    });
    expect(result.current.status).toBe("ready");
  });

  it("shows server validation after applying filters and removes it when clearing them", async () => {
    const { result } = renderHook(() => useInstitutionalUsageHistory(true));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    mockFilterErrors();

    act(() => result.current.applyFilters());
    await waitFor(() =>
      expect(result.current.serverFilterErrors).toHaveProperty("plate"),
    );

    act(() => result.current.clearFilters());
    await waitFor(() => expect(result.current.status).toBe("ready"));

    expect(result.current.serverFilterErrors).toEqual({});
    expect(searchHistory).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 1, plate: "" }),
    );
  });

  it("shows a new movement and keeps the draft and an end date chosen by the operator", async () => {
    vi.useFakeTimers({ now: new Date("2030-06-10T12:00:30Z") });
    try {
      const { result } = renderHook(() => useInstitutionalUsageHistory(true));
      await act(async () => undefined);
      vi.setSystemTime(new Date("2030-06-10T12:20:30Z"));
      act(() =>
        result.current.setDraft({ ...result.current.draft, plate: "TST1A" }),
      );

      await act(async () => result.current.refresh());

      const movement = Date.parse("2030-06-10T12:20:20Z");
      const refreshed = searchHistory.mock.lastCall![0];
      expect(Date.parse(refreshed.toUtc)).toBeGreaterThan(movement);
      expect(refreshed.plate).toBe("");
      expect(result.current.draft.plate).toBe("TST1A");

      const chosenEnd = "2030-06-09T10:00";
      act(() =>
        result.current.setDraft({ ...result.current.draft, toUtc: chosenEnd }),
      );
      await act(async () => result.current.applyFilters());
      await act(async () => result.current.refresh());

      expect(searchHistory).toHaveBeenCalledTimes(4);
      expect(searchHistory.mock.lastCall![0]).toMatchObject({
        plate: "TST1A",
        toUtc: new Date(chosenEnd).toISOString(),
      });
      expect(result.current.draft.toUtc).toBe(chosenEnd);
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not request the history of a profile that cannot review it", () => {
    const { result } = renderHook(() => useInstitutionalUsageHistory(false));
    act(() => result.current.refresh());
    expect(searchHistory).not.toHaveBeenCalled();
  });

  it("reports denied access and recovers when an authorized retry succeeds", async () => {
    searchHistory.mockRejectedValueOnce(new Error("denied"));
    vi.mocked(describeApiError).mockReturnValue({
      kind: "access-denied",
      message: "Acesso negado.",
      status: 403,
    });
    const { result } = renderHook(() => useInstitutionalUsageHistory(true));

    await waitFor(() => expect(result.current.status).toBe("denied"));
    expect(result.current.page).toBeNull();
    expect(result.current.errorMessage).toBe("Acesso negado.");

    act(() => result.current.retry());
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.page).toEqual(emptyPage);
    expect(result.current.errorMessage).toBeNull();
  });

  it("preserves the newer page when an earlier request fails late", async () => {
    let rejectEarlier: (failure: Error) => void = () => undefined;
    searchHistory
      .mockResolvedValueOnce(emptyPage)
      .mockReturnValueOnce(
        new Promise((_, reject) => {
          rejectEarlier = reject;
        }),
      )
      .mockResolvedValueOnce({ ...emptyPage, page: 2, totalPages: 2 });

    const { result } = renderHook(() => useInstitutionalUsageHistory(true));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    act(() => result.current.retry());
    act(() => result.current.goToPage(2));
    await waitFor(() => expect(result.current.page?.page).toBe(2));
    await act(async () => rejectEarlier(new Error("late failure")));

    expect(result.current.page?.page).toBe(2);
    expect(result.current.status).toBe("ready");
    expect(result.current.errorMessage).toBeNull();
  });

  it("continues paginating the last accepted filters after the server rejects edited filters", async () => {
    const firstPage = { ...emptyPage, totalCount: 26, totalPages: 2 };
    searchHistory.mockResolvedValueOnce(firstPage);
    const { result } = renderHook(() => useInstitutionalUsageHistory(true));
    await waitFor(() => expect(result.current.page).toEqual(firstPage));

    mockFilterErrors();
    act(() =>
      result.current.setDraft({ ...result.current.draft, plate: "INVALID" }),
    );
    act(() => result.current.applyFilters());
    await waitFor(() =>
      expect(result.current.serverFilterErrors.plate).toBe("Placa inválida."),
    );
    expect(result.current.page).toEqual(firstPage);

    searchHistory.mockResolvedValueOnce({ ...firstPage, page: 2 });
    act(() => result.current.goToPage(2));

    await waitFor(() => expect(result.current.page?.page).toBe(2));
    expect(searchHistory).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 2, plate: "" }),
    );
    expect(result.current.draft.plate).toBe("INVALID");
  });

  it("retries the attempted filters after a transient failure and adopts them after success", async () => {
    const { result } = renderHook(() => useInstitutionalUsageHistory(true));
    await waitFor(() => expect(result.current.status).toBe("ready"));

    searchHistory.mockRejectedValueOnce(new Error("network"));
    vi.mocked(describeApiError).mockReturnValue({
      kind: "network",
      message: "Indisponível.",
    });
    act(() =>
      result.current.setDraft({ ...result.current.draft, plate: "TST1A23" }),
    );
    act(() => result.current.applyFilters());
    await waitFor(() => expect(result.current.status).toBe("error"));

    act(() => result.current.retry());
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(searchHistory).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 1, plate: "TST1A23" }),
    );

    act(() => result.current.goToPage(2));
    expect(searchHistory).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 2, plate: "TST1A23" }),
    );
  });
});
