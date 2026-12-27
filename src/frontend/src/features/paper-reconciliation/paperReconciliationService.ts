import { z } from "zod";

import { api } from "../../services/api";
import {
  PaperImportContractError,
  paperReviewStatuses,
} from "./paperImportService";

const timestamp = z.iso.datetime({ offset: true });

const incidentSchema = z.object({
  incidentId: z.uuid(),
  paperReference: z.string().min(1),
  startedAtUtc: timestamp,
  endedAtUtc: timestamp,
  createdById: z.number().int().positive(),
  createdAtUtc: timestamp,
  /** Typed by anyone. Null while the sheet has no line. */
  lastLineNumber: z.number().int().positive().nullable(),
});

const authorsSchema = z.array(
  z.object({
    name: z.string().trim().min(1),
    profile: z.enum(["Porteiro", "Vigilante"]),
  }),
);

const receiptSchema = z.object({
  accessRecordId: z.number().int().positive(),
  reviewStatus: z.enum(paperReviewStatuses),
  importedAtUtc: timestamp,
});

export type PaperIncident = z.infer<typeof incidentSchema>;
export type PaperAuthor = z.infer<typeof authorsSchema>[number];
export type PaperReceipt = z.infer<typeof receiptSchema>;

export interface PaperIncidentInput {
  endedAt: string;
  paperReference: string;
  startedAt: string;
}

export interface PaperLineInput {
  /** The person confirmed that nobody wrote the exit. Never sent with one. */
  exitNotRecorded?: true;
  entry: {
    categoryName: string;
    driverName: string;
    eventAuthorizationId?: number;
    objective: string;
    observation?: string;
    personId?: number;
    plate: string;
    vehicleId?: number;
    vehicleType?: string;
  };
  incidentId: string;
  justification: string;
  lineNumber: number;
  observedEntryAt: string;
  /** Null when the sheet does not show the exit. It is never filled in. */
  observedExitAt: string | null;
  paperAuthorReference: string;
}

export interface PaperReviewInput {
  accept: boolean;
  reason: string;
}

/** The API has no total for incidents, so one large page is requested. */
export const incidentPageSize = 100;

function parse<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) throw new PaperImportContractError();
  return result.data;
}

// The operator decides when to send again, also after a 401.
const once = { skipSessionRetry: true };

export async function listPaperIncidents(signal: AbortSignal) {
  const { data } = await api.get<unknown>("/paper-reconciliation/incidents", {
    params: { page: 1, pageSize: incidentPageSize },
    signal,
  });
  return parse(z.array(incidentSchema), data);
}

/** The gatehouse accounts in use. Only names and profiles. */
export async function listPaperAuthors(signal: AbortSignal) {
  const { data } = await api.get<unknown>("/paper-reconciliation/authors", {
    signal,
  });
  return parse(authorsSchema, data);
}

export async function registerPaperIncident(
  incidentId: string,
  input: PaperIncidentInput,
) {
  const { data } = await api.post<unknown>(
    "/paper-reconciliation/incidents",
    { incidentId, ...input },
    once,
  );
  const incident = parse(incidentSchema, data);
  if (incident.incidentId !== incidentId) throw new PaperImportContractError();
  return incident;
}

export async function importPaperLine(
  requestKey: string,
  input: PaperLineInput,
) {
  const { data } = await api.post<unknown>(
    "/paper-reconciliation/imports",
    { requestKey, ...input },
    once,
  );
  return parse(receiptSchema, data);
}

export async function reviewPaperImport(
  accessRecordId: number,
  input: PaperReviewInput,
) {
  const { data } = await api.post<unknown>(
    `/paper-reconciliation/imports/${accessRecordId}/review`,
    input,
    once,
  );
  const receipt = parse(receiptSchema, data);
  if (
    receipt.accessRecordId !== accessRecordId ||
    receipt.reviewStatus !== (input.accept ? "Conferida" : "Recusada")
  )
    throw new PaperImportContractError();
  return receipt;
}
