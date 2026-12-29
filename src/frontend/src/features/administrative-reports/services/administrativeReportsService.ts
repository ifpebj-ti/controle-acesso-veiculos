import { toAccessCategoryFilter } from "../../access-records/model/accessCategories";
import axios from "axios";

import { api } from "../../../services/api";
import {
  institutionalFleetReportPageSchema,
  reportExportConfirmationSchema,
  reportExportConfirmationStartSchema,
  vehicleMovementReportPageSchema,
} from "../schemas/administrativeReportSchemas";
import type {
  AdministrativeReportFilters,
  AdministrativeReportKind,
  AdministrativeReportPage,
  ExportedReport,
  InstitutionalFleetReportItem,
  ReportExportConfirmation,
  ReportExportConfirmationStatus,
  VehicleMovementReportItem,
} from "../types";

export class AdministrativeReportsContractError extends Error {
  constructor() {
    super("The administrative report response does not match the contract.");
    this.name = "AdministrativeReportsContractError";
  }
}

export class ReportExportReauthenticationError extends Error {
  constructor() {
    super("The report export confirmation failed.");
    this.name = "ReportExportReauthenticationError";
  }
}

/** The Google confirmation did not allow this export; ask the person again. */
export class ReportExportConfirmationError extends Error {
  readonly status: Exclude<ReportExportConfirmationStatus, "confirmed">;

  constructor(status: Exclude<ReportExportConfirmationStatus, "confirmed">) {
    super("The report export needs a new confirmation.");
    this.name = "ReportExportConfirmationError";
    this.status = status;
  }
}

const confirmationErrors: Record<
  string,
  ReportExportConfirmationError["status"] | undefined
> = {
  report_export_confirmation_required: "none",
  report_export_confirmation_expired: "expired",
  report_export_confirmation_wrong_account: "wrong-account",
  report_export_confirmation_cancelled: "cancelled",
};

function optional(value: string) {
  return value.trim() || undefined;
}

function queryParams(
  filters: AdministrativeReportFilters,
  kind: "movements" | "fleet",
) {
  return {
    from: filters.from,
    to: filters.to,
    plate: optional(filters.plate),
    driverName: optional(filters.driverName),
    categoryName:
      kind === "movements"
        ? optional(toAccessCategoryFilter(filters.categoryName))
        : undefined,
    vehicleIdentification:
      kind === "fleet" ? optional(filters.vehicleIdentification) : undefined,
    status: optional(filters.status),
    page: filters.page,
    pageSize: filters.pageSize,
  };
}

function parseContract<T>(
  result: { success: true; data: T } | { success: false },
) {
  if (!result.success) throw new AdministrativeReportsContractError();
  return result.data;
}

export async function searchVehicleMovementReport(
  filters: AdministrativeReportFilters,
): Promise<AdministrativeReportPage<VehicleMovementReportItem>> {
  const response = await api.get<unknown>("/reports/vehicle-movements", {
    params: queryParams(filters, "movements"),
  });
  return parseContract(
    vehicleMovementReportPageSchema.safeParse(response.data),
  );
}

export async function searchInstitutionalFleetReport(
  filters: AdministrativeReportFilters,
): Promise<AdministrativeReportPage<InstitutionalFleetReportItem>> {
  const response = await api.get<unknown>("/reports/institutional-fleet", {
    params: queryParams(filters, "fleet"),
  });
  return parseContract(
    institutionalFleetReportPageSchema.safeParse(response.data),
  );
}

function exportBody(
  filters: AdministrativeReportFilters,
  currentPassword: string | undefined,
  kind: "movements" | "fleet",
) {
  return {
    from: filters.from,
    to: filters.to,
    plate: optional(filters.plate),
    driverName: optional(filters.driverName),
    categoryName:
      kind === "movements"
        ? optional(toAccessCategoryFilter(filters.categoryName))
        : undefined,
    vehicleIdentification:
      kind === "fleet" ? optional(filters.vehicleIdentification) : undefined,
    status: optional(filters.status),
    currentPassword,
  };
}

function fileNameFromHeader(header: unknown, fallback: string) {
  if (typeof header !== "string") return fallback;
  const encoded = header.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  if (encoded) {
    try {
      return safePdfFileName(decodeURIComponent(encoded), fallback);
    } catch {
      return fallback;
    }
  }
  const fileName = header.match(/filename="?([^";]+)"?/i)?.[1];
  return fileName ? safePdfFileName(fileName, fallback) : fallback;
}

function safePdfFileName(value: string, fallback: string) {
  const safeName = Array.from(value)
    .filter((character) => {
      const code = character.charCodeAt(0);
      return code >= 32 && code !== 127;
    })
    .join("")
    .replace(/[\\/]/g, "-")
    .trim();
  if (!safeName || !safeName.toLowerCase().endsWith(".pdf")) return fallback;
  return safeName;
}

function isPdfContentType(value: unknown) {
  return (
    typeof value === "string" &&
    value.split(";", 1)[0].trim().toLowerCase() === "application/pdf"
  );
}

function validatePdfResponse(data: unknown, contentType: unknown) {
  if (
    !(data instanceof Blob) ||
    !isPdfContentType(contentType) ||
    (data.type !== "" && !isPdfContentType(data.type))
  ) {
    throw new AdministrativeReportsContractError();
  }
  return data;
}

// Errors also arrive as a Blob, because the request asked for a file.
async function readErrorBody(data: unknown): Promise<unknown> {
  if (!(data instanceof Blob)) return data;
  try {
    return JSON.parse(await data.text());
  } catch {
    return null;
  }
}

function errorCode(body: unknown) {
  return body && typeof body === "object" && "code" in body
    ? String(body.code)
    : "";
}

/**
 * The server writes the whole file before it answers and nothing is recorded in
 * the operation, so an export may take longer than a write (#1137).
 */
const exportTimeoutMs = 5 * 60_000;

async function exportPdf(
  endpoint: string,
  filters: AdministrativeReportFilters,
  password: string | undefined,
  kind: "movements" | "fleet",
): Promise<ExportedReport> {
  try {
    const response = await api.post<Blob>(
      endpoint,
      exportBody(filters, password, kind),
      {
        responseType: "blob",
        skipSessionRetry: true,
        timeout: exportTimeoutMs,
      },
    );
    const blob = validatePdfResponse(
      response.data,
      response.headers["content-type"],
    );
    return {
      blob,
      fileName: fileNameFromHeader(
        response.headers["content-disposition"],
        kind === "movements"
          ? "relatorio-movimentacoes.pdf"
          : "relatorio-frota.pdf",
      ),
    };
  } catch (error) {
    if (axios.isAxiosError(error) && error.response) {
      const body = await readErrorBody(error.response.data);
      error.response.data = body;
      if (error.response.status === 403) {
        const code = errorCode(body);
        if (code === "report_export_reauthentication_failed") {
          throw new ReportExportReauthenticationError();
        }
        const status = confirmationErrors[code];
        if (status) throw new ReportExportConfirmationError(status);
      }
    }
    throw error;
  }
}

export function exportVehicleMovementReport(
  filters: AdministrativeReportFilters,
  password: string,
) {
  return exportPdf(exportEndpoints.movements, filters, password, "movements");
}

export function exportInstitutionalFleetReport(
  filters: AdministrativeReportFilters,
  password: string,
) {
  return exportPdf(exportEndpoints.fleet, filters, password, "fleet");
}

const exportEndpoints: Record<AdministrativeReportKind, string> = {
  movements: "/reports/vehicle-movements/pdf",
  fleet: "/reports/institutional-fleet/pdf",
};

/** Uses the Google confirmation of this session, which is valid only once. */
export function exportConfirmedReport(
  filters: AdministrativeReportFilters,
  kind: AdministrativeReportKind,
) {
  return exportPdf(exportEndpoints[kind], filters, undefined, kind);
}

export async function getReportExportConfirmation(): Promise<ReportExportConfirmation> {
  const response = await api.get<unknown>("/reports/pdf-confirmation");
  return parseContract(reportExportConfirmationSchema.safeParse(response.data));
}

export async function startReportExportConfirmation(
  filters: AdministrativeReportFilters,
  kind: AdministrativeReportKind,
) {
  const response = await api.post<unknown>(
    `${exportEndpoints[kind]}/confirmation`,
    exportBody(filters, undefined, kind),
  );
  return parseContract(
    reportExportConfirmationStartSchema.safeParse(response.data),
  );
}
