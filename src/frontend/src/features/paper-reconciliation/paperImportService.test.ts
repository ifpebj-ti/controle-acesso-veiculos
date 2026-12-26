import { describe, expect, it, vi } from "vitest";

import { api } from "../../services/api";
import {
  PaperImportContractError,
  searchPaperImports,
} from "./paperImportService";

vi.mock("../../services/api", () => ({ api: { get: vi.fn() } }));

const row = {
  accessRecordId: 1,
  incidentId: "11111111-1111-4111-8111-111111111111",
  importedById: 7,
  lineNumber: 2,
  paperAuthorReference: "Pessoa fictícia",
  observedEntryAtUtc: "2026-12-05T10:00:00Z",
  observedExitAtUtc: null,
  importedAtUtc: "2026-12-05T11:00:00Z",
  justification: "Transcrição de ensaio.",
  reviewStatus: "Pendente",
  reviewedAtUtc: null,
  reviewedById: null,
  reviewReason: null,
  plate: "",
  driverName: "Condutor fictício",
  paperReference: "Folha fictícia 12",
  categoryName: "Visitante",
  objective: "Entrega fictícia",
  vehicleType: "Automóvel",
  paperVehicleType: "Van",
  observation: null,
  eventAuthorizationName: null,
  importedByName: "Operador fictício",
  reviewedByName: null,
  correctedFields: [],
};
const page = { items: [row], page: 2, pageSize: 25, totalCount: 26 };
const signal = new AbortController().signal;

describe("paper import queue contract", () => {
  it("reads a filtered page and accepts a row without an observed exit", async () => {
    vi.mocked(api.get).mockResolvedValueOnce({ data: page });
    await expect(
      searchPaperImports(
        2,
        { incidentId: row.incidentId, status: "Pendente" },
        signal,
      ),
    ).resolves.toEqual(page);
    expect(api.get).toHaveBeenLastCalledWith("/paper-reconciliation/imports", {
      params: {
        incidentId: row.incidentId,
        page: 2,
        pageSize: 25,
        status: "Pendente",
      },
      signal,
    });
  });

  it.each([
    { ...page, page: 1 },
    { ...page, pageSize: 50 },
    { ...page, totalCount: 0 },
    { ...page, items: [{ ...row, correctedFields: ["plate"] }] },
    { ...page, items: [{ ...row, vehicleType: undefined }] },
    { ...page, items: [{ ...row, paperVehicleType: undefined }] },
    { ...page, items: [{ ...row, reviewStatus: "Desconhecida" }] },
    { ...page, items: [{ ...row, observedEntryAtUtc: "2026-12-05T10:00" }] },
  ])("rejects an incompatible queue response", async (data) => {
    vi.mocked(api.get).mockResolvedValueOnce({ data });
    await expect(searchPaperImports(2, {}, signal)).rejects.toBeInstanceOf(
      PaperImportContractError,
    );
  });
});
