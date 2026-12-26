import { describe, expect, it } from "vitest";

import type { ReportExportConfirmation } from "../types";
import {
  describeConfirmation,
  describeReportSelection,
  toReportSelection,
} from "./exportConfirmation";

const request: NonNullable<ReportExportConfirmation["request"]> = {
  report: "vehicle-movements",
  from: "2026-10-01",
  to: "2026-10-15",
  plate: "ABC",
  driverName: null,
  categoryName: "Federal",
  vehicleIdentification: null,
  status: "Aberto",
};

describe("exportConfirmation", () => {
  it("restores the movements report with the labels used on the screen", () => {
    const selection = toReportSelection(request)!;
    expect(selection).toMatchObject({
      kind: "movements",
      filters: { plate: "ABC", categoryName: "Servidor federal", page: 1 },
    });
    expect(describeReportSelection(selection)).toEqual({
      name: "Movimentações gerais",
      sheet: "Planilha nº 02",
      period: "01/10/2026 a 15/10/2026",
      filters: [
        "Placa: ABC",
        "Categoria: Servidor federal",
        "Situação: Aberto",
      ],
    });
  });

  it("restores the fleet report and names its own filters", () => {
    const selection = toReportSelection({
      ...request,
      report: "institutional-fleet",
      plate: null,
      categoryName: null,
      driverName: "Pessoa Fictícia",
      vehicleIdentification: "FROTA-01",
      status: "PendenteRetorno",
    })!;
    expect(describeReportSelection(selection)).toMatchObject({
      name: "Frota institucional",
      sheet: "Planilha nº 01",
      filters: [
        "Condutor: Pessoa Fictícia",
        "Identificação interna: FROTA-01",
        "Situação: Pendente de retorno",
      ],
    });
  });

  it("has nothing to restore without a request", () => {
    expect(toReportSelection(null)).toBeUndefined();
  });

  it("tells which account to choose after the wrong one", () => {
    expect(
      describeConfirmation("wrong-account", "pessoa@example.test").message,
    ).toContain("escolha pessoa@example.test");
  });
});
