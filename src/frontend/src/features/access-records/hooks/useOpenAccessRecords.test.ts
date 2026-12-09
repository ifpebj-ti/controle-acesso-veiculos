import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { describeApiError } from "../../../services/api-errors";
import { listOpenAccessRecords } from "../services/accessRecordsService";
import type { AccessRecord } from "../types";
import { useOpenAccessRecords } from "./useOpenAccessRecords";

vi.mock("../../../services/api-errors", () => ({ describeApiError: vi.fn() }));
vi.mock("../services/accessRecordsService", () => ({
  closeAccessRecord: vi.fn(),
  exceptionallyCloseAccessRecord: vi.fn(),
  listOpenAccessRecords: vi.fn(),
}));

const record: AccessRecord = {
  id: 1,
  personId: 2,
  vehicleId: 3,
  plate: "DEM1A23",
  driverName: "Pessoa fictícia",
  objective: "Atendimento fictício",
  categoryName: "Visitante",
  entryAtUtc: "2026-12-08T12:00:00Z",
  exitAtUtc: null,
  status: "Aberto",
  createdById: 4,
  updatedById: null,
  observation: null,
};

describe("useOpenAccessRecords recovery", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(listOpenAccessRecords).mockResolvedValue([record]);
  });

  it("does not present stale data or an empty success after a refusal then a failed retry", async () => {
    vi.mocked(listOpenAccessRecords)
      .mockResolvedValueOnce([record])
      .mockRejectedValueOnce(new Error("denied"))
      .mockRejectedValueOnce(new Error("network"));
    vi.mocked(describeApiError)
      .mockReturnValueOnce({
        kind: "access-denied",
        status: 403,
        message: "Acesso negado.",
      })
      .mockReturnValueOnce({
        kind: "network",
        message: "Consulta indisponível.",
      });

    const { result } = renderHook(useOpenAccessRecords);
    await waitFor(() => expect(result.current.records).toEqual([record]));

    await act(async () => result.current.refresh());
    expect(result.current.status).toBe("denied");
    expect(result.current.lastUpdatedAt).toBeNull();
    expect(result.current.records).toEqual([]);

    await act(async () => result.current.refresh());
    expect(result.current.status).toBe("error");
    expect(result.current.queryError).toBe("Consulta indisponível.");
    expect(result.current.records).toEqual([]);

    await act(async () => result.current.refresh());
    expect(result.current.status).toBe("ready");
    expect(result.current.records).toEqual([record]);
  });

  it("keeps the latest query result when a previous query fails late", async () => {
    let rejectEarlier!: (error: Error) => void;
    const earlier = new Promise<AccessRecord[]>((_, reject) => {
      rejectEarlier = reject;
    });
    vi.mocked(listOpenAccessRecords)
      .mockResolvedValueOnce([record])
      .mockReturnValueOnce(earlier)
      .mockResolvedValueOnce([]);
    const { result } = renderHook(useOpenAccessRecords);
    await waitFor(() => expect(result.current.records).toEqual([record]));

    let oldRefresh!: Promise<boolean>;
    act(() => {
      oldRefresh = result.current.refresh();
    });
    await act(async () => result.current.refresh());
    await act(async () => {
      rejectEarlier(new Error("superseded"));
      expect(await oldRefresh).toBe(false);
    });

    expect(result.current.status).toBe("ready");
    expect(result.current.records).toEqual([]);
    expect(result.current.queryError).toBeNull();
    expect(result.current.isRefreshing).toBe(false);
  });
});
