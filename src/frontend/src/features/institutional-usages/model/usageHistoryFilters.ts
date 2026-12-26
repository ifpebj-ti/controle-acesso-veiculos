import type { InstitutionalUsageHistoryFilters } from "../types";

function toLocalInput(date: Date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

/** Rounded up: a movement of the current minute is still inside the period. */
export function endOfCurrentMinute() {
  return toLocalInput(new Date(Date.now() + 60_000));
}

export function initialFilters(): InstitutionalUsageHistoryFilters {
  const to = new Date();
  const from = new Date(to);
  from.setDate(from.getDate() - 30);
  return {
    fromUtc: toLocalInput(from),
    page: 1,
    pageSize: 25,
    plate: "",
    toUtc: toLocalInput(to),
    vehicleIdentification: "",
  };
}

export function asRequestFilters(
  filters: InstitutionalUsageHistoryFilters,
): InstitutionalUsageHistoryFilters {
  return {
    ...filters,
    fromUtc: new Date(filters.fromUtc).toISOString(),
    toUtc: new Date(filters.toUtc).toISOString(),
  };
}

/** The longest period the server accepts, so that no trip waits unseen. */
export function underReviewFilters(): InstitutionalUsageHistoryFilters {
  const from = new Date();
  from.setDate(from.getDate() - 365);
  return {
    ...initialFilters(),
    fromUtc: toLocalInput(from),
    mileageUnderReview: true,
    toUtc: endOfCurrentMinute(),
  };
}
