import {
  getAccessCategoryLabel,
  toAccessCategoryFilter,
} from "../../access-records/model/accessCategories";
import type {
  AdministrativeReportFilters,
  AdministrativeReportKind,
  ReportExportConfirmation,
  ReportExportConfirmationStatus,
} from "../types";
import {
  createInitialReportFilters,
  fleetStatusOptions,
  movementStatusOptions,
} from "./reportPresentation";

export const exportStatusParameter = "exportStatus";

export interface ReportSelection {
  kind: AdministrativeReportKind;
  filters: AdministrativeReportFilters;
}

export interface ExportProblem {
  message: string;
  /** Whether asking for the same file again makes sense. */
  canRetry: boolean;
  tone: "error" | "info";
}

/** The report and filters kept by the server while the person was at Google. */
export function toReportSelection(
  request: ReportExportConfirmation["request"],
): ReportSelection | undefined {
  if (!request) return undefined;
  return {
    kind: request.report === "vehicle-movements" ? "movements" : "fleet",
    filters: {
      ...createInitialReportFilters(),
      from: request.from,
      to: request.to,
      plate: request.plate ?? "",
      driverName: request.driverName ?? "",
      categoryName: getAccessCategoryLabel(request.categoryName ?? ""),
      vehicleIdentification: request.vehicleIdentification ?? "",
      status: request.status ?? "",
    },
  };
}

/** A valid confirmation serves only the report and filters it was asked for. */
export function isConfirmedFor(
  { request, status }: ReportExportConfirmation,
  { filters, kind }: ReportSelection,
) {
  const confirmed = toReportSelection(request);
  if (status !== "confirmed" || confirmed?.kind !== kind) return false;
  const fields = [
    "from",
    "to",
    "plate",
    "driverName",
    "status",
    kind === "movements" ? "categoryName" : "vehicleIdentification",
  ] as const;
  return fields.every(
    (field) => confirmed.filters[field] === filters[field].trim(),
  );
}

function formatDate(value: string) {
  return value.split("-").reverse().join("/");
}

export function describeReportSelection({ filters, kind }: ReportSelection) {
  const movements = kind === "movements";
  const statusOptions: ReadonlyArray<{ label: string; value: string }> =
    movements ? movementStatusOptions : fleetStatusOptions;
  const inUse: Array<[string, string]> = [
    ["Placa", filters.plate],
    ["Condutor", filters.driverName],
    movements
      ? [
          "Categoria",
          getAccessCategoryLabel(toAccessCategoryFilter(filters.categoryName)),
        ]
      : ["Identificação interna", filters.vehicleIdentification],
    [
      "Situação",
      filters.status &&
        (statusOptions.find(({ value }) => value === filters.status)?.label ??
          filters.status),
    ],
  ];
  return {
    name: movements ? "Movimentações gerais" : "Frota institucional",
    sheet: movements ? "Planilha nº 02" : "Planilha nº 01",
    period: `${formatDate(filters.from)} a ${formatDate(filters.to)}`,
    filters: inUse
      .filter(([, value]) => value.trim())
      .map(([label, value]) => `${label}: ${value.trim()}`),
  };
}

export function describeConfirmation(
  status: Exclude<ReportExportConfirmationStatus, "confirmed">,
  accountEmail: string,
): ExportProblem {
  switch (status) {
    case "cancelled":
      return {
        message:
          "A confirmação foi cancelada no Google. Nenhum arquivo foi baixado.",
        canRetry: true,
        tone: "info",
      };
    case "pending":
      return {
        message:
          "A confirmação no Google não foi concluída. Nenhum arquivo foi baixado.",
        canRetry: true,
        tone: "info",
      };
    case "wrong-account":
      return {
        message: `A conta escolhida no Google não é a que você usa no DAT. Tente de novo e escolha ${accountEmail}.`,
        canRetry: true,
        tone: "error",
      };
    case "expired":
      return {
        message:
          "O prazo da confirmação terminou antes do download. Confirme de novo para baixar o PDF.",
        canRetry: true,
        tone: "error",
      };
    case "none":
      return {
        message:
          "Esta confirmação já foi usada ou não vale mais. Confira o período e os filtros e use Baixar PDF.",
        // The server no longer has the filters, so the ones shown may differ.
        canRetry: false,
        tone: "error",
      };
    case "failed":
      return {
        message:
          "Não foi possível confirmar pelo Google. Nenhum arquivo foi baixado.",
        canRetry: true,
        tone: "error",
      };
  }
}
