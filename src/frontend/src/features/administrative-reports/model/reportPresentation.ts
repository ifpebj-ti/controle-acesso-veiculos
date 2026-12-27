import { campusToday } from "../../../lib/campusTime";
import type {
  AdministrativeReportFilters,
  InstitutionalFleetStatus,
  ReportActor,
  VehicleMovementReportItem,
  VehicleMovementStatus,
} from "../types";

// The filters offer only what the system records. Older records keep a label.
export const movementStatusOptions: ReadonlyArray<{
  label: string;
  value: "" | VehicleMovementStatus;
}> = [
  { label: "Todas", value: "" },
  { label: "Aberto", value: "Aberto" },
  { label: "Encerrado", value: "Encerrado" },
];

export const fleetStatusLabels: Record<InstitutionalFleetStatus, string> = {
  Concluido: "Concluído",
  Corrigido: "Corrigido",
  EmUso: "Em uso",
  PendenteRetorno: "Pendente de retorno",
};

export const fleetStatusOptions: ReadonlyArray<{
  label: string;
  value: "" | InstitutionalFleetStatus;
}> = [
  { label: "Todas", value: "" },
  { label: fleetStatusLabels.EmUso, value: "EmUso" },
  { label: fleetStatusLabels.Concluido, value: "Concluido" },
];

export function createInitialReportFilters(): AdministrativeReportFilters {
  return {
    from: campusToday(-6),
    to: campusToday(),
    plate: "",
    driverName: "",
    categoryName: "",
    vehicleIdentification: "",
    status: "",
    page: 1,
    pageSize: 25,
  };
}

export function validateReportPeriod(filters: AdministrativeReportFilters) {
  if (!filters.from || !filters.to) return "Informe as duas datas do período.";
  const from = Date.parse(`${filters.from}T00:00:00Z`);
  const to = Date.parse(`${filters.to}T00:00:00Z`);
  if (Number.isNaN(from) || Number.isNaN(to) || to < from) {
    return "A data final deve ser igual ou posterior à data inicial.";
  }
  if ((to - from) / 86_400_000 + 1 > 31) {
    return "O período máximo permitido é de 31 dias.";
  }
  return null;
}

export function formatReportDateTime(value: string | null, timeZone: string) {
  if (!value) return "Não registrado";
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone,
  }).format(new Date(value));
}

/** A closed movement without a time: the vehicle left and nobody wrote when. */
export function formatReportExit(
  {
    exitAtUtc,
    status,
  }: Pick<VehicleMovementReportItem, "exitAtUtc" | "status">,
  timeZone: string,
) {
  return !exitAtUtc && status === "Encerrado"
    ? "Não anotada"
    : formatReportDateTime(exitAtUtc, timeZone);
}

export function formatReportActor(actor: ReportActor | null) {
  return actor ? `${actor.name} (${actor.profile})` : "Não registrado";
}
