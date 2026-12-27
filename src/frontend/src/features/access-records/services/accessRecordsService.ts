import { api } from "../../../services/api";
import { readServerTime } from "../../../services/serverTime";
import { writeTimeoutMs } from "../../../services/writeOutcome";
import {
  accessRecordListSchema,
  accessRecordSchema,
  extendedAccessRecordSchema,
  pagedAccessRecordsSchema,
} from "../schemas/accessRecordSchemas";
import type {
  AccessHistoryFilters,
  AccessRecord,
  CorrectAccessRecordInput,
  ExceptionallyCloseAccessRecordInput,
  ExtendExitDeadlineInput,
  OpenAccessSnapshot,
  PagedAccessRecords,
  RegisterAccessEntryInput,
} from "../types";

export class AccessRecordsContractError extends Error {
  constructor() {
    super("The access records response does not match the expected contract.");
    this.name = "AccessRecordsContractError";
  }
}

function parseContract<T>(
  result: { success: true; data: T } | { success: false },
): T {
  if (!result.success) throw new AccessRecordsContractError();
  return result.data;
}

export async function registerAccessEntry(
  input: RegisterAccessEntryInput,
): Promise<AccessRecord> {
  const response = await api.post<unknown>("/access-records/entries", input);
  return parseContract(accessRecordSchema.safeParse(response.data));
}

/** Without a limit, a connection that never answers would stop the notices. */
const openAccessTimeoutMs = 20_000;

export async function readOpenAccess(): Promise<OpenAccessSnapshot> {
  const response = await api.get<unknown>("/access-records/open", {
    timeout: openAccessTimeoutMs,
  });
  return {
    records: parseContract(accessRecordListSchema.safeParse(response.data)),
    serverTime: readServerTime(response.headers),
  };
}

export const listOpenAccessRecords = async () =>
  (await readOpenAccess()).records;

export async function extendExitDeadline(
  id: number,
  input: ExtendExitDeadlineInput,
) {
  const response = await api.post<unknown>(
    `/access-records/${id}/exit-deadline/extension`,
    input,
    { timeout: writeTimeoutMs },
  );
  return parseContract(extendedAccessRecordSchema.safeParse(response.data));
}

export async function closeAccessRecord(id: number): Promise<AccessRecord> {
  const response = await api.post<unknown>(
    `/access-records/${id}/exit`,
    undefined,
    { timeout: writeTimeoutMs },
  );
  return parseContract(accessRecordSchema.safeParse(response.data));
}

export async function exceptionallyCloseAccessRecord(
  id: number,
  input: ExceptionallyCloseAccessRecordInput,
): Promise<AccessRecord> {
  const response = await api.post<unknown>(
    `/access-records/${id}/exceptional-closure`,
    input,
    { skipSessionRetry: true, timeout: writeTimeoutMs },
  );
  return parseContract(accessRecordSchema.safeParse(response.data));
}

export async function correctAccessRecord(
  id: number,
  input: CorrectAccessRecordInput,
): Promise<AccessRecord> {
  const response = await api.put<unknown>(
    `/access-records/${id}/correction`,
    input,
  );
  return parseContract(accessRecordSchema.safeParse(response.data));
}

export async function searchAccessHistory(
  filters: AccessHistoryFilters,
): Promise<PagedAccessRecords> {
  const response = await api.get<unknown>("/access-records/history", {
    params: filters,
  });
  return parseContract(pagedAccessRecordsSchema.safeParse(response.data));
}

export async function countAccessHistoryByCategory(
  filters: AccessHistoryFilters,
  categories: readonly string[],
): Promise<Record<string, number>> {
  const baseFilters = { ...filters };
  delete baseFilters.categoryName;

  const totals: (readonly [string, number])[] = [];
  // The current API exposes one total per category. Bound concurrent reads.
  for (let index = 0; index < categories.length; index += 3) {
    const batch = await Promise.all(
      categories.slice(index, index + 3).map(async (categoryName) => {
        const result = await searchAccessHistory({
          ...baseFilters,
          categoryName,
          page: 1,
          pageSize: 1,
        });
        return [categoryName, result.totalCount] as const;
      }),
    );
    totals.push(...batch);
  }

  return Object.fromEntries(totals);
}
