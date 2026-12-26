import { searchCorrectionRequests } from "../access-corrections/service";
import { searchMileageCorrections } from "../institutional-usages/mileage-corrections/service";
import { searchPaperImports } from "../paper-reconciliation/paperImportService";

export interface PendingCount {
  /** Asked or typed by this person, so someone else decides. */
  own: number;
  /** Waiting for this person. */
  waiting: number;
}

/**
 * The server counts every pending item. The own ones are found in the first page,
 * so a longer queue may still count some of them as waiting.
 */
function split<Item>(
  { items, totalCount }: { items: readonly Item[]; totalCount: number },
  isOwn: (item: Item) => boolean,
): PendingCount {
  const own = items.filter(isOwn).length;
  return { own, waiting: Math.max(0, totalCount - own) };
}

export async function countPendingAccessCorrections(userId: number) {
  return split(
    await searchCorrectionRequests("Pendente", 1),
    ({ requestedByUserId }) => requestedByUserId === userId,
  );
}

export async function countPendingMileageCorrections(userId: number) {
  return split(
    await searchMileageCorrections("Pendente", 1, 100),
    ({ requestedByUserId }) => requestedByUserId === userId,
  );
}

export async function countPendingPaperLines(userId: number) {
  return split(
    await searchPaperImports(
      1,
      { status: "Pendente" },
      new AbortController().signal,
    ),
    ({ importedById }) => importedById === userId,
  );
}
