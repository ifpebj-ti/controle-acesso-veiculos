import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { describeApiError } from "../../../services/api-errors";
import {
  closeAccessRecord,
  exceptionallyCloseAccessRecord,
  listOpenAccessRecords,
} from "../services/accessRecordsService";
import type {
  AccessRecord,
  ExceptionallyCloseAccessRecordInput,
} from "../types";
import { useOpenAccessRecords } from "./useOpenAccessRecords";

vi.mock("../../../services/api-errors", () => ({ describeApiError: vi.fn() }));
vi.mock("../services/accessRecordsService", () => {
  const listOpenAccessRecords = vi.fn();
  return {
    closeAccessRecord: vi.fn(),
    exceptionallyCloseAccessRecord: vi.fn(),
    listOpenAccessRecords,
    readOpenAccess: async () => ({
      records: await listOpenAccessRecords(),
      serverTime: null,
    }),
  };
});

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

const exceptionalInput: ExceptionallyCloseAccessRecordInput = {
  reason: "RegistroDeSaidaOmitido",
  observation: "Saída de teste conferida depois do expediente.",
  observedExitAtUtc: null,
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

    let oldRefresh!: ReturnType<typeof result.current.refresh>;
    act(() => {
      oldRefresh = result.current.refresh();
    });
    await act(async () => result.current.refresh());
    await act(async () => {
      rejectEarlier(new Error("superseded"));
      expect(await oldRefresh).toEqual([]);
    });

    expect(result.current.status).toBe("ready");
    expect(result.current.records).toEqual([]);
    expect(result.current.queryError).toBeNull();
    expect(result.current.isRefreshing).toBe(false);
  });

  it("allows only one pending closure, including across closure types", async () => {
    let resolveClosure!: (closed: AccessRecord) => void;
    vi.mocked(closeAccessRecord).mockReturnValueOnce(
      new Promise<AccessRecord>((resolve) => {
        resolveClosure = resolve;
      }),
    );
    const closed: AccessRecord = {
      ...record,
      status: "Encerrado",
      exitAtUtc: "2026-12-08T13:00:00Z",
    };
    const { result } = renderHook(useOpenAccessRecords);
    await waitFor(() => expect(result.current.records).toEqual([record]));

    let pending!: Promise<boolean>;
    act(() => {
      pending = result.current.closeRecord(record);
    });
    expect(result.current.closingId).toBe(record.id);
    expect(await result.current.closeRecord(record)).toBe(false);
    await expect(
      result.current.exceptionallyCloseRecord(record, exceptionalInput),
    ).rejects.toThrow("An access closure is already pending.");
    expect(closeAccessRecord).toHaveBeenCalledTimes(1);
    expect(exceptionallyCloseAccessRecord).not.toHaveBeenCalled();

    vi.mocked(listOpenAccessRecords).mockResolvedValueOnce([]);
    await act(async () => {
      resolveClosure(closed);
      expect(await pending).toBe(true);
    });
    expect(result.current.closingId).toBeNull();
    expect(result.current.records).toEqual([]);
  });

  it("updates the other list on the screen after an exit", async () => {
    vi.mocked(closeAccessRecord).mockResolvedValueOnce(record);
    const notice = renderHook(useOpenAccessRecords);
    const overview = renderHook(useOpenAccessRecords);
    await waitFor(() =>
      expect(overview.result.current.records).toEqual([record]),
    );
    await waitFor(() =>
      expect(notice.result.current.records).toEqual([record]),
    );
    vi.mocked(listOpenAccessRecords).mockClear().mockResolvedValue([]);

    await act(async () => notice.result.current.closeRecord(record));
    await waitFor(() => expect(overview.result.current.records).toEqual([]));
    expect(listOpenAccessRecords).toHaveBeenCalledTimes(2);
  });

  it("reports forbidden closures without refreshing or repeating the mutation", async () => {
    const denied = new Error("forbidden");
    vi.mocked(closeAccessRecord).mockRejectedValueOnce(denied);
    vi.mocked(exceptionallyCloseAccessRecord).mockRejectedValueOnce(denied);
    vi.mocked(describeApiError).mockReturnValue({
      kind: "access-denied",
      status: 403,
      message: "Operação não autorizada.",
    });
    const { result } = renderHook(useOpenAccessRecords);
    await waitFor(() => expect(result.current.records).toEqual([record]));

    await act(async () =>
      expect(await result.current.closeRecord(record)).toBe(false),
    );
    expect(result.current.status).toBe("denied");
    expect(result.current.operationError).toBe("Operação não autorizada.");
    expect(result.current.closingOperation).toBeNull();

    await act(async () => result.current.refresh());
    expect(result.current.status).toBe("ready");

    await act(async () => {
      await expect(
        result.current.exceptionallyCloseRecord(record, exceptionalInput),
      ).rejects.toBe(denied);
    });
    expect(result.current.status).toBe("denied");
    expect(result.current.closingId).toBeNull();
    expect(closeAccessRecord).toHaveBeenCalledTimes(1);
    expect(exceptionallyCloseAccessRecord).toHaveBeenCalledTimes(1);
    expect(listOpenAccessRecords).toHaveBeenCalledTimes(2);
  });

  it("reports a confirmed exceptional closure separately from a failed refresh", async () => {
    const closed: AccessRecord = { ...record, status: "Encerrado" };
    vi.mocked(exceptionallyCloseAccessRecord).mockResolvedValueOnce(closed);
    vi.mocked(listOpenAccessRecords)
      .mockResolvedValueOnce([record])
      .mockRejectedValueOnce(new Error("network"));
    vi.mocked(describeApiError).mockReturnValue({
      kind: "network",
      message: "Consulta indisponível.",
    });
    const { result } = renderHook(useOpenAccessRecords);
    await waitFor(() => expect(result.current.records).toEqual([record]));

    await act(async () => {
      expect(
        await result.current.exceptionallyCloseRecord(record, exceptionalInput),
      ).toEqual(closed);
    });

    expect(result.current.records).toEqual([]);
    expect(result.current.queryError).toMatch(/DEM1A23 foi registrada/);
    expect(result.current.operationError).toBeNull();
    expect(exceptionallyCloseAccessRecord).toHaveBeenCalledExactlyOnceWith(
      record.id,
      exceptionalInput,
    );
  });

  it.each([
    ["no answer", undefined, "still open", /ainda consta entre os acessos/],
    ["no answer", undefined, "unreadable", /não foi possível conferir/],
    ["a server failure", 503, "still open", /ainda consta entre os acessos/],
    ["a server failure", 503, "unreadable", /não foi possível conferir/],
    ["a conflict", 409, "still open", /^Mensagem fictícia\.$/],
  ] as const)(
    "after %s (%s) with the list %s, tells only what was found",
    async (_, status, list, message) => {
      vi.mocked(closeAccessRecord).mockRejectedValue(new Error("fixture"));
      vi.mocked(exceptionallyCloseAccessRecord).mockRejectedValue(
        new Error("fixture"),
      );
      vi.mocked(describeApiError).mockReturnValue({
        kind: status === 409 ? "conflict" : "unexpected",
        message: "Mensagem fictícia.",
        status,
      });
      const { result } = renderHook(useOpenAccessRecords);
      await waitFor(() => expect(result.current.records).toEqual([record]));
      const advice =
        "Confira os acessos em aberto antes de registrar a saída de novo.";
      if (list === "unreadable")
        vi.mocked(listOpenAccessRecords).mockRejectedValue(
          new Error("fixture"),
        );

      await act(async () =>
        expect(await result.current.closeRecord(record)).toBe(false),
      );
      expect(result.current.operationError).toMatch(message);
      if (list === "unreadable") {
        // The page and the dialog are read together, so they agree.
        expect(result.current.operationError).toContain(advice);
        expect(result.current.queryError).toContain(advice);
      }
      expect(result.current.notice).toBeNull();
      expect(result.current.records).toEqual([record]);
      expect(listOpenAccessRecords).toHaveBeenCalledTimes(2);

      await act(async () =>
        expect(
          result.current.exceptionallyCloseRecord(record, exceptionalInput),
        ).rejects.toThrow(status === 409 ? "fixture" : message),
      );
      expect(listOpenAccessRecords).toHaveBeenCalledTimes(3);
      expect(closeAccessRecord).toHaveBeenCalledOnce();
      expect(exceptionallyCloseAccessRecord).toHaveBeenCalledOnce();
    },
  );

  it("keeps the closure locked while it is being checked", async () => {
    vi.mocked(closeAccessRecord).mockRejectedValue(new Error("network"));
    vi.mocked(describeApiError).mockReturnValue({
      kind: "network",
      message: "Falha fictícia.",
    });
    const { result } = renderHook(useOpenAccessRecords);
    await waitFor(() => expect(result.current.records).toEqual([record]));
    let answer!: (records: AccessRecord[]) => void;
    vi.mocked(listOpenAccessRecords).mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );

    let pending!: Promise<boolean>;
    await act(async () => {
      pending = result.current.closeRecord(record);
    });
    expect(result.current.closingId).toBe(record.id);
    expect(await result.current.closeRecord(record)).toBe(false);
    await act(async () => {
      answer([]);
      expect(await pending).toBe(true);
    });
    expect(result.current.closingId).toBeNull();
    expect(result.current.notice).toMatch(
      /A saída de DEM1A23 já está registrada/,
    );
    expect(closeAccessRecord).toHaveBeenCalledOnce();
  });
});
