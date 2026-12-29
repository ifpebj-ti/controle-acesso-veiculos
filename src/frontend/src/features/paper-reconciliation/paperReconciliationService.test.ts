import { AxiosError, AxiosHeaders } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { api } from "../../services/api";
import { readPaperFailure } from "./paperFailure";
import { PaperImportContractError } from "./paperImportService";
import {
  importPaperLine,
  listPaperIncidents,
  registerPaperIncident,
  reviewPaperImport,
} from "./paperReconciliationService";
import { unsentRequest } from "../../test/unsentRequest";

vi.mock("../../services/api", () => ({ api: { get: vi.fn(), post: vi.fn() } }));

const incidentId = "11111111-1111-4111-8111-111111111111";
const requestKey = "22222222-2222-4222-8222-222222222222";
const incident = {
  incidentId,
  paperReference: "Folha fictícia",
  startedAtUtc: "2026-12-24T10:00:00Z",
  endedAtUtc: "2026-12-24T12:00:00Z",
  createdById: 3,
  createdAtUtc: "2026-12-24T12:30:00Z",
  lastLineNumber: null,
};
const receipt = {
  accessRecordId: 9,
  reviewStatus: "Conferida",
  importedAtUtc: "2026-12-24T13:00:00Z",
};
const signal = new AbortController().signal;
const once = { skipSessionRetry: true };

const failure = (status: number, data: unknown = {}) => {
  const config = { headers: new AxiosHeaders() };
  return new AxiosError("refused", undefined, config, undefined, {
    config,
    data,
    headers: {},
    status,
    statusText: "",
  });
};

describe("paper reconciliation contract", () => {
  beforeEach(() => {
    vi.mocked(api.get).mockReset();
    vi.mocked(api.post).mockReset();
  });

  it("lists the sheets and rejects an unknown shape", async () => {
    vi.mocked(api.get)
      .mockResolvedValueOnce({ data: [incident] })
      .mockResolvedValueOnce({ data: { items: [] } });
    await expect(listPaperIncidents(signal)).resolves.toEqual([incident]);
    expect(api.get).toHaveBeenCalledWith("/paper-reconciliation/incidents", {
      params: { page: 1, pageSize: 100 },
      signal,
    });
    await expect(listPaperIncidents(signal)).rejects.toBeInstanceOf(
      PaperImportContractError,
    );
  });

  it("registers a sheet with the key of the intention", async () => {
    const input = {
      endedAt: "2026-12-24T09:00:00-03:00",
      paperReference: "Folha fictícia",
      startedAt: "2026-12-24T07:00:00-03:00",
    };
    vi.mocked(api.post)
      .mockResolvedValueOnce({ data: incident })
      .mockResolvedValueOnce({ data: { ...incident, incidentId: requestKey } });
    await expect(registerPaperIncident(incidentId, input)).resolves.toEqual(
      incident,
    );
    expect(api.post).toHaveBeenCalledWith(
      "/paper-reconciliation/incidents",
      { incidentId, ...input },
      once,
    );
    await expect(
      registerPaperIncident(incidentId, input),
    ).rejects.toBeInstanceOf(PaperImportContractError);
  });

  it("does not accept a receipt it cannot read", async () => {
    vi.mocked(api.post).mockResolvedValueOnce({ data: { id: 9 } });
    await expect(
      importPaperLine(requestKey, {
        entry: {
          categoryName: "Visitante",
          driverName: "Pessoa Fictícia",
          objective: "Reunião",
          plate: "ABC1D23",
        },
        incidentId,
        justification: "Sistema fora do ar.",
        lineNumber: 1,
        observedEntryAt: "2026-12-24T07:10:00-03:00",
        observedExitAt: null,
        paperAuthorReference: "Plantão B",
      }),
    ).rejects.toBeInstanceOf(PaperImportContractError);
  });

  it("only trusts a decision that matches what was asked", async () => {
    const accept = { accept: true, reason: "Conferido com a folha." };
    vi.mocked(api.post).mockResolvedValue({ data: receipt });
    await expect(reviewPaperImport(9, accept)).resolves.toEqual(receipt);
    expect(api.post).toHaveBeenCalledWith(
      "/paper-reconciliation/imports/9/review",
      accept,
      once,
    );
    await expect(
      reviewPaperImport(9, { ...accept, accept: false }),
    ).rejects.toBeInstanceOf(PaperImportContractError);
    await expect(reviewPaperImport(8, accept)).rejects.toBeInstanceOf(
      PaperImportContractError,
    );
  });
});

describe("answers to a paper intention", () => {
  it.each([
    ["no answer", new AxiosError("offline", "ERR_NETWORK")],
    ["a server failure", failure(503)],
    ["a timeout", failure(408)],
    ["an unreadable answer", new PaperImportContractError()],
  ])("treats %s as uncertain", (_name, error) => {
    expect(readPaperFailure("line", error)).toMatchObject({
      kind: "uncertain",
      message: expect.stringContaining("Tente de novo"),
    });
  });

  it.each([
    [400, { errors: { lineNumber: ["Informe uma linha."] } }, /uma linha/],
    [401, {}, /Entre de novo.*mantido/],
    [403, {}, /Seu perfil não pode/],
    [404, { code: "paper_incident_not_found" }, /Escolha a folha de novo/],
    [404, {}, /versão do sistema.*Guarde a folha/],
    [409, { code: "paper_access_overlap" }, /já tem um acesso nesse horário/],
    [
      409,
      { code: "paper_refused_access_open" },
      /foi recusada, mas o acesso dela ainda está em aberto/,
    ],
    [409, { code: "outro", message: "Conflito informado." }, /informado/],
    [409, null, /conflito/],
    [429, {}, /Espere um minuto/],
  ])("explains the next step of %i %j", (status, data, message) => {
    expect(readPaperFailure("line", failure(status, data))).toMatchObject({
      kind: "refused",
      message: expect.stringMatching(message),
      status,
    });
  });

  it("does not say that the session ended when the line was only not sent", () => {
    const { kind, message } = readPaperFailure("line", unsentRequest());
    expect(kind).toBe("refused");
    expect(message).toMatch(/o pedido não foi feito/);
  });
});
