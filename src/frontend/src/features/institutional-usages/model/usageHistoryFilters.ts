import {
  campusInstant,
  dayMilliseconds,
  toCampusInput,
} from "../../../lib/campusTime";
import { currentInstant } from "../../../services/serverTime";
import type { InstitutionalUsageHistoryFilters } from "../types";

/** Rounded up: a movement of the current minute is still inside the period. */
export function endOfCurrentMinute() {
  return toCampusInput(currentInstant() + 60_000);
}

export function initialFilters(): InstitutionalUsageHistoryFilters {
  const now = currentInstant();
  return {
    fromUtc: toCampusInput(now - 30 * dayMilliseconds),
    page: 1,
    pageSize: 25,
    plate: "",
    toUtc: toCampusInput(now),
    vehicleIdentification: "",
  };
}

export function asRequestFilters(
  filters: InstitutionalUsageHistoryFilters,
): InstitutionalUsageHistoryFilters {
  return {
    ...filters,
    fromUtc: campusInstant(filters.fromUtc),
    toUtc: campusInstant(filters.toUtc),
  };
}

/** The longest period the server accepts, so that no trip waits unseen. */
export function underReviewFilters(): InstitutionalUsageHistoryFilters {
  return {
    ...initialFilters(),
    fromUtc: toCampusInput(currentInstant() - 365 * dayMilliseconds),
    mileageUnderReview: true,
    toUtc: endOfCurrentMinute(),
  };
}
