import type { z } from "zod";

import type {
  accessRecordSchema,
  pagedAccessRecordsSchema,
} from "./schemas/accessRecordSchemas";
import type { ExceptionalClosureReason } from "./model/exceptionalClosure";

export type AccessRecord = z.infer<typeof accessRecordSchema>;
export type PagedAccessRecords = z.infer<typeof pagedAccessRecordsSchema>;

interface RegisterAccessEntryFields {
  plate: string;
  driverName: string;
  categoryName: string;
  objective: string;
  vehicleType?: string;
  observation?: string;
  eventAuthorizationId?: number;
  /** Always sent, because the server suggests a time when the field is absent. */
  exitDeadlineMinutes: number | null;
}

export type RegisterAccessEntryInput = RegisterAccessEntryFields &
  (
    | { vehicleId?: never; personId?: never }
    | { vehicleId: number; personId: number }
  );

export interface OpenAccessSnapshot {
  records: AccessRecord[];
  /** Null when the server did not say. The device clock never replaces it. */
  serverTime: number | null;
}

export interface ExtendExitDeadlineInput {
  minutes: number;
  /** The deadline on the screen. The server refuses the change if it is stale. */
  expectedExitDeadlineAtUtc: string;
}

export interface CorrectAccessRecordInput {
  objective: string;
  categoryName: string;
  observation: string | null;
  justification: string;
}

export interface ExceptionallyCloseAccessRecordInput {
  reason: ExceptionalClosureReason;
  observation: string;
  observedExitAtUtc: string | null;
}

export interface AccessHistoryFilters {
  plate?: string;
  driverName?: string;
  categoryName?: string;
  status?: "Aberto" | "Encerrado";
  from?: string;
  to?: string;
  page: number;
  pageSize: number;
}
