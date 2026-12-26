import { z } from "zod";

import { api } from "../../services/api";

export const paperReviewStatuses = [
  "Pendente",
  "Conferida",
  "Recusada",
] as const;
export type PaperReviewStatus = (typeof paperReviewStatuses)[number];

const timestamp = z.iso.datetime({ offset: true });
const positiveInteger = z.number().int().positive();

/** Access fields that a later correction can change. */
export const correctableFields = [
  "categoryName",
  "objective",
  "observation",
] as const;
export type CorrectableField = (typeof correctableFields)[number];

const paperImportPageSchema = z.object({
  items: z.array(
    z.object({
      accessRecordId: positiveInteger,
      incidentId: z.uuid(),
      importedById: positiveInteger,
      lineNumber: positiveInteger,
      paperAuthorReference: z.string(),
      observedEntryAtUtc: timestamp,
      observedExitAtUtc: timestamp.nullable(),
      importedAtUtc: timestamp,
      justification: z.string(),
      reviewStatus: z.enum(paperReviewStatuses),
      reviewedAtUtc: timestamp.nullable(),
      reviewedById: positiveInteger.nullable(),
      reviewReason: z.string().nullable(),
      plate: z.string().nullable(),
      driverName: z.string(),
      paperReference: z.string().min(1),
      categoryName: z.string(),
      objective: z.string(),
      /** The type stored for the vehicle, which may not be the typed one. */
      vehicleType: z.string().nullable(),
      /** Null when it was not typed, or when the line is older than #1102. */
      paperVehicleType: z.string().nullable(),
      observation: z.string().nullable(),
      eventAuthorizationName: z.string().nullable(),
      importedByName: z.string(),
      /** Null for Porteiro and Vigilante, also after the decision. */
      reviewedByName: z.string().nullable(),
      correctedFields: z.array(z.enum(correctableFields)),
    }),
  ),
  page: positiveInteger.max(100_000),
  pageSize: positiveInteger.max(100),
  totalCount: z.number().int().nonnegative(),
});

export type PaperImport = z.infer<
  typeof paperImportPageSchema
>["items"][number];
export type PaperImportPage = z.infer<typeof paperImportPageSchema>;

export class PaperImportContractError extends Error {
  constructor() {
    super("Unexpected paper reconciliation response.");
    this.name = "PaperImportContractError";
  }
}

export interface PaperImportFilters {
  incidentId?: string;
  status?: PaperReviewStatus;
}

export async function searchPaperImports(
  page: number,
  { incidentId, status }: PaperImportFilters,
  signal: AbortSignal,
): Promise<PaperImportPage> {
  const pageSize = 25;
  const { data } = await api.get<unknown>("/paper-reconciliation/imports", {
    params: { incidentId, page, pageSize, status },
    signal,
  });
  const result = paperImportPageSchema.safeParse(data);
  if (
    !result.success ||
    result.data.page !== page ||
    result.data.pageSize !== pageSize ||
    result.data.items.length > pageSize ||
    result.data.items.length > result.data.totalCount
  ) {
    throw new PaperImportContractError();
  }
  return result.data;
}
