export const auditActions = [
  "Inclusao",
  "Alteracao",
  "Exclusao",
  "Consulta",
  "Login",
  "Logout",
] as const;

export type AuditAction = (typeof auditActions)[number];

export type JsonValue =
  boolean | number | string | null | JsonValue[] | { [key: string]: JsonValue };

export interface AuditEntry {
  id: number;
  occurredAtUtc: string;
  action: AuditAction;
  entity: string;
  recordId: number;
  actorUserId: number | null;
  actorType: "Human" | "System";
  details: string | null;
  previousState: JsonValue | null;
  newState: JsonValue | null;
  /** Current name of the account that acted, even when it is deactivated. */
  actorName: string | null;
  /** Current profile of that account, not the one it had when it acted. */
  actorProfile: string | null;
  subject: AuditSubject | null;
  report: AuditReport | null;
}

/** What the record is about, with its current values. */
export interface AuditSubject {
  name: string | null;
  plate: string | null;
}

export interface AuditReport {
  operation: string;
  reportType: string;
  result: string;
}

export interface AuditTrailPage {
  items: AuditEntry[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
}

export interface AuditTrailFilters {
  fromUtc: string;
  toUtc: string;
  action: "" | AuditAction;
  entity: string;
  recordId?: number;
  actorUserId?: number;
  systemOnly?: boolean;
  page: number;
  pageSize: number;
}

export type AuditTrailFilterErrors = Partial<
  Record<
    | "action"
    | "actor"
    | "actorUserId"
    | "entity"
    | "page"
    | "pageSize"
    | "period"
    | "recordId",
    string
  >
>;
