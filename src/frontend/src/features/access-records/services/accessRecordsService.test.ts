import { beforeEach, describe, expect, it, vi } from "vitest";

import { api } from "../../../services/api";
import { generalAccessCategories } from "../model/accessCategories";
import {
  closeAccessRecord,
  countAccessHistoryByCategory,
  correctAccessRecord,
  exceptionallyCloseAccessRecord,
  extendExitDeadline,
  listOpenAccessRecords,
  readOpenAccess,
  registerAccessEntry,
  searchAccessHistory,
} from "./accessRecordsService";

vi.mock("../../../services/api", () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn() },
}));

const record = {
  categoryName: "Visitante",
  createdById: 1,
  driverName: "Pessoa fictícia",
  entryAtUtc: "2026-09-02T12:00:00.000Z",
  exitAtUtc: null,
  id: 10,
  objective: "Atendimento fictício",
  observation: null,
  personId: 2,
  plate: "DEM1A23",
  status: "Aberto",
  updatedById: null,
  vehicleId: 3,
};

describe("accessRecordsService", () => {
  beforeEach(() => vi.clearAllMocks());

  it("uses the documented entry and exit endpoints", async () => {
    vi.mocked(api.post).mockResolvedValue({ data: record });

    await registerAccessEntry({
      categoryName: "Visitante",
      driverName: "Pessoa fictícia",
      exitDeadlineMinutes: null,
      objective: "Atendimento fictício",
      plate: "DEM-1A23",
    });
    await closeAccessRecord(10);

    expect(api.post).toHaveBeenNthCalledWith(1, "/access-records/entries", {
      categoryName: "Visitante",
      driverName: "Pessoa fictícia",
      exitDeadlineMinutes: null,
      objective: "Atendimento fictício",
      plate: "DEM-1A23",
    });
    expect(api.post).toHaveBeenNthCalledWith(
      2,
      "/access-records/10/exit",
      undefined,
      { timeout: 30_000 },
    );
  });

  it("uses the exceptional closure endpoint without automatic mutation retry", async () => {
    const closedRecord = {
      ...record,
      closureType: "Excepcional",
      exceptionalClosureObservation: "Saída confirmada posteriormente.",
      exceptionalClosureReason: "RegistroDeSaidaOmitido",
      regularizedAtUtc: "2026-09-02T15:10:00.000Z",
      status: "Encerrado",
      updatedById: 7,
    };
    vi.mocked(api.post).mockResolvedValue({ data: closedRecord });
    const input = {
      observation: "Saída confirmada posteriormente.",
      observedExitAtUtc: null,
      reason: "RegistroDeSaidaOmitido" as const,
    };

    const result = await exceptionallyCloseAccessRecord(10, input);

    expect(api.post).toHaveBeenCalledWith(
      "/access-records/10/exceptional-closure",
      input,
      { skipSessionRetry: true, timeout: 30_000 },
    );
    expect(result).toEqual(closedRecord);
  });

  it("forwards an explicitly selected event authorization", async () => {
    vi.mocked(api.post).mockResolvedValue({
      data: {
        ...record,
        eventAuthorizationId: 7,
        eventAuthorizationName: "Evento Fictício",
        eventVehicleRuleId: 9,
      },
    });

    const result = await registerAccessEntry({
      categoryName: "Visitante",
      driverName: "Pessoa fictícia",
      eventAuthorizationId: 7,
      exitDeadlineMinutes: 15,
      objective: "Evento fictício",
      plate: "EVT-1A23",
      vehicleType: "Automóvel",
    });

    expect(api.post).toHaveBeenCalledWith("/access-records/entries", {
      categoryName: "Visitante",
      driverName: "Pessoa fictícia",
      eventAuthorizationId: 7,
      exitDeadlineMinutes: 15,
      objective: "Evento fictício",
      plate: "EVT-1A23",
      vehicleType: "Automóvel",
    });
    expect(result.eventAuthorizationName).toBe("Evento Fictício");
  });

  it("uses the correction endpoint with only the supported fields", async () => {
    vi.mocked(api.put).mockResolvedValue({
      data: {
        ...record,
        categoryName: "Entrega",
        objective: "Entrega corrigida",
        observation: "Conferido na portaria",
        updatedById: 7,
      },
    });
    const input = {
      categoryName: "Entrega",
      justification: "Correção solicitada durante conferência.",
      objective: "Entrega corrigida",
      observation: "Conferido na portaria",
    };

    const result = await correctAccessRecord(10, input);

    expect(api.put).toHaveBeenCalledWith(
      "/access-records/10/correction",
      input,
    );
    expect(result).toMatchObject({
      categoryName: "Entrega",
      objective: "Entrega corrigida",
      updatedById: 7,
    });
  });

  it("rejects an invalid correction response", async () => {
    vi.mocked(api.put).mockResolvedValue({ data: { id: "invalid" } });

    await expect(
      correctAccessRecord(10, {
        categoryName: "Visitante",
        justification: "Justificativa fictícia válida.",
        objective: "Atendimento fictício",
        observation: null,
      }),
    ).rejects.toMatchObject({ name: "AccessRecordsContractError" });
  });

  it("passes only supported filters and pagination to history", async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: {
        items: [record],
        page: 2,
        pageSize: 25,
        totalCount: 26,
        totalPages: 2,
      },
    });
    const filters = {
      categoryName: "Visitante",
      page: 2,
      pageSize: 25,
      plate: "DEM-1A23",
      status: "Aberto" as const,
    };

    const result = await searchAccessHistory(filters);

    expect(api.get).toHaveBeenCalledWith("/access-records/history", {
      params: filters,
    });
    expect(result.totalCount).toBe(26);
  });

  it("requests accurate lightweight totals for featured history categories", async () => {
    vi.mocked(api.get)
      .mockResolvedValueOnce({
        data: {
          items: [],
          page: 1,
          pageSize: 1,
          totalCount: 3,
          totalPages: 3,
        },
      })
      .mockResolvedValueOnce({
        data: {
          items: [],
          page: 1,
          pageSize: 1,
          totalCount: 2,
          totalPages: 2,
        },
      });

    const counts = await countAccessHistoryByCategory(
      { categoryName: "Evento", page: 2, pageSize: 25, status: "Encerrado" },
      ["Visitante", "Prestador de serviço"],
    );

    expect(api.get).toHaveBeenNthCalledWith(1, "/access-records/history", {
      params: {
        categoryName: "Visitante",
        page: 1,
        pageSize: 1,
        status: "Encerrado",
      },
    });
    expect(api.get).toHaveBeenNthCalledWith(2, "/access-records/history", {
      params: {
        categoryName: "Prestador de serviço",
        page: 1,
        pageSize: 1,
        status: "Encerrado",
      },
    });
    expect(counts).toEqual({
      "Prestador de serviço": 2,
      Visitante: 3,
    });
  });

  it("limits category totals to three concurrent real history reads", async () => {
    const pending: (() => void)[] = [];
    let active = 0;
    let maximum = 0;
    vi.mocked(api.get).mockImplementation(async () => {
      active++;
      maximum = Math.max(maximum, active);
      await new Promise<void>((resolve) => pending.push(resolve));
      active--;
      return {
        data: { items: [], page: 1, pageSize: 1, totalCount: 0, totalPages: 0 },
      };
    });
    const counts = countAccessHistoryByCategory(
      { page: 1, pageSize: 25 },
      generalAccessCategories,
    );
    for (const expected of [3, 6, 9, 12]) {
      await vi.waitFor(() => expect(api.get).toHaveBeenCalledTimes(expected));
      pending.splice(0).forEach((resolve) => resolve());
    }
    expect(await counts).toEqual(
      Object.fromEntries(
        generalAccessCategories.map((category) => [category, 0]),
      ),
    );
    expect(maximum).toBe(3);
    vi.mocked(api.get).mockReset();
  });

  it.each([
    ["2026-09-02T12:00:05.1234567+00:00", Date.UTC(2026, 8, 2, 12, 0, 5, 123)],
    [undefined, null],
    ["agora", null],
    ["2026", null],
  ])("reads the server time %s as %s", async (header, serverTime) => {
    vi.mocked(api.get).mockResolvedValue({
      data: [record],
      headers: { "x-server-time": header },
    });
    await expect(readOpenAccess()).resolves.toEqual({
      records: [record],
      serverTime,
    });
  });

  it("limits how long the open list may take", async () => {
    vi.mocked(api.get).mockResolvedValue({ data: [], headers: {} });
    await readOpenAccess();
    expect(api.get).toHaveBeenLastCalledWith("/access-records/open", {
      timeout: 20_000,
    });
  });

  it("refuses a deadline that is not an instant", async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: [{ ...record, exitDeadlineAtUtc: "12:10" }],
      headers: {},
    });
    await expect(readOpenAccess()).rejects.toMatchObject({
      name: "AccessRecordsContractError",
    });
  });

  it("extends a deadline with the one that was on the screen", async () => {
    const extended = { ...record, exitDeadlineAtUtc: "2026-09-02T12:20:00Z" };
    vi.mocked(api.post).mockResolvedValue({ data: extended });
    const input = {
      expectedExitDeadlineAtUtc: "2026-09-02T12:10:00.123Z",
      minutes: 10,
    };
    await expect(extendExitDeadline(10, input)).resolves.toEqual(extended);
    expect(api.post).toHaveBeenLastCalledWith(
      "/access-records/10/exit-deadline/extension",
      input,
      { timeout: 30_000 },
    );
  });

  it("rejects an invalid response instead of presenting false data", async () => {
    vi.mocked(api.get).mockResolvedValue({ data: [{ id: "invalid" }] });

    await expect(listOpenAccessRecords()).rejects.toMatchObject({
      name: "AccessRecordsContractError",
    });
  });
});
