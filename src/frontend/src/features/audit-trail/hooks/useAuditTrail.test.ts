import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  describeApiError,
  getApiValidationErrors,
} from "../../../services/api-errors";
import { searchAuditTrail } from "../services/auditTrailService";
import type { AuditTrailPage } from "../types";
import { useAuditTrail } from "./useAuditTrail";

vi.mock("../services/auditTrailService", () => ({ searchAuditTrail: vi.fn() }));
vi.mock("../../../services/api-errors", () => ({
  describeApiError: vi.fn(),
  getApiValidationErrors: vi.fn(),
}));

const emptyPage: AuditTrailPage = {
  items: [],
  page: 1,
  pageSize: 25,
  totalCount: 0,
  totalPages: 0,
};

describe("useAuditTrail", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(searchAuditTrail).mockResolvedValue(emptyPage);
    vi.mocked(describeApiError).mockReturnValue({
      kind: "network",
      message: "Consulta indisponível.",
    });
    vi.mocked(getApiValidationErrors).mockReturnValue({});
  });

  it("does not consult the audit trail when disabled, including explicit retries", () => {
    const { result } = renderHook(() => useAuditTrail(false));

    act(() => result.current.retry());

    expect(result.current.status).toBe("idle");
    expect(searchAuditTrail).not.toHaveBeenCalled();
  });

  it("prevents invalid filters and clears their errors when those fields change", async () => {
    const { result } = renderHook(() => useAuditTrail(true));
    await waitFor(() => expect(result.current.status).toBe("ready"));

    act(() =>
      result.current.setDraft({
        ...result.current.draft,
        entity: "A".repeat(101),
        fromUtc: "",
        recordId: 0,
        actorUserId: -1,
        systemOnly: true,
      }),
    );
    act(() => result.current.applyFilters());

    expect(result.current.filterErrors).toEqual({
      actor: expect.any(String),
      actorUserId: expect.any(String),
      entity: expect.any(String),
      period: expect.any(String),
      recordId: expect.any(String),
    });
    expect(searchAuditTrail).toHaveBeenCalledOnce();

    act(() =>
      result.current.setDraft({
        ...result.current.draft,
        actorUserId: 7,
        entity: "RegistroAcesso",
        fromUtc: "2026-12-01T10:00",
        toUtc: "2026-12-07T10:00",
        recordId: 8,
        systemOnly: false,
      }),
    );
    expect(result.current.filterErrors).toEqual({});
    act(() => result.current.applyFilters());
    expect(searchAuditTrail).toHaveBeenLastCalledWith(
      expect.objectContaining({
        actorUserId: 7,
        entity: "RegistroAcesso",
        recordId: 8,
        systemOnly: false,
        page: 1,
      }),
    );
    await waitFor(() => expect(result.current.status).toBe("ready"));
  });

  it("converts initial validation to field errors without publishing unknown fields", async () => {
    vi.mocked(searchAuditTrail).mockRejectedValueOnce(new Error("validation"));
    vi.mocked(describeApiError).mockReturnValue({
      kind: "validation",
      message: "Revise os filtros.",
      status: 400,
    });
    vi.mocked(getApiValidationErrors).mockReturnValue({
      action: "Ação inválida.",
      pageSize: "Tamanho inválido.",
      unknown: "Campo fora do contrato.",
    });

    const { result } = renderHook(() => useAuditTrail(true));

    await waitFor(() =>
      expect(result.current.filterErrors).toEqual({
        action: "Ação inválida.",
        pageSize: "Tamanho inválido.",
      }),
    );
    expect(result.current.status).toBe("ready");
    expect(result.current.errorMessage).toBeNull();
  });

  it("ignores a failed earlier query after a newer page has loaded", async () => {
    let rejectEarlier: (error: Error) => void = () => undefined;
    vi.mocked(searchAuditTrail)
      .mockResolvedValueOnce(emptyPage)
      .mockReturnValueOnce(
        new Promise((_, reject) => {
          rejectEarlier = reject;
        }),
      )
      .mockResolvedValueOnce({ ...emptyPage, page: 2, totalPages: 2 });

    const { result } = renderHook(() => useAuditTrail(true));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    act(() => result.current.retry());
    act(() => result.current.goToPage(2));
    await waitFor(() => expect(result.current.page?.page).toBe(2));

    await act(async () => rejectEarlier(new Error("late failure")));

    expect(result.current.page?.page).toBe(2);
    expect(result.current.status).toBe("ready");
    expect(result.current.errorMessage).toBeNull();
  });
});
