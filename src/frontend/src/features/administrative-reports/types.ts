export type AdministrativeReportKind = "movements" | "fleet";

export type VehicleMovementStatus = "Aberto" | "Encerrado" | "Pendente";
export type InstitutionalFleetStatus =
  "EmUso" | "Concluido" | "PendenteRetorno" | "Corrigido";

export interface ReportActor {
  userId: number;
  name: string;
  profile: string;
}

export interface VehicleMovementReportItem {
  id: number;
  entryAtUtc: string;
  exitAtUtc: string | null;
  driverName: string;
  vehicleType: string | null;
  plate: string | null;
  vehicleIdentification: string | null;
  categoryName: string;
  objective: string;
  status: VehicleMovementStatus;
  closureType: string | null;
  eventName: string | null;
  entryRecordedBy: ReportActor;
  exitRecordedBy: ReportActor | null;
}

export interface InstitutionalFleetReportItem {
  id: number;
  plate: string | null;
  vehicleIdentification: string | null;
  driverName: string;
  departureAtUtc: string;
  departureMileage: number;
  returnAtUtc: string | null;
  returnMileage: number | null;
  distance: number | null;
  mileageUnderReview?: boolean;
  itinerary: string;
  status: InstitutionalFleetStatus;
  departureRecordedBy: ReportActor;
  returnRecordedBy: ReportActor | null;
}

export interface AdministrativeReportPage<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  from: string;
  to: string;
  timeZoneId: string;
}

export type AdministrativeReportResultPage =
  | AdministrativeReportPage<VehicleMovementReportItem>
  | AdministrativeReportPage<InstitutionalFleetReportItem>;

export interface AdministrativeReportFilters {
  from: string;
  to: string;
  plate: string;
  driverName: string;
  categoryName: string;
  vehicleIdentification: string;
  status: string;
  page: number;
  pageSize: number;
}

export type ReportExportConfirmationStatus =
  | "none"
  | "pending"
  | "confirmed"
  | "expired"
  | "cancelled"
  | "wrong-account"
  | "failed";

export interface ReportExportConfirmation {
  method: "google" | "password";
  status: ReportExportConfirmationStatus;
  expiresAtUtc: string | null;
  request: {
    report: "vehicle-movements" | "institutional-fleet";
    from: string;
    to: string;
    plate: string | null;
    driverName: string | null;
    categoryName: string | null;
    vehicleIdentification: string | null;
    status: string | null;
  } | null;
}

export interface ExportedReport {
  blob: Blob;
  fileName: string;
}
