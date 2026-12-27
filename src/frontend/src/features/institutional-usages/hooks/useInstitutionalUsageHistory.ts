import { useCallback, useEffect, useRef, useState } from "react";

import { parseCampusTime } from "../../../lib/campusTime";
import {
  describeApiError,
  getApiValidationErrors,
} from "../../../services/api-errors";
import {
  asRequestFilters,
  endOfCurrentMinute,
  initialFilters,
  underReviewFilters,
} from "../model/usageHistoryFilters";
import { searchInstitutionalUsageHistory } from "../services/institutionalUsagesService";
import type {
  InstitutionalUsageHistoryFilters,
  InstitutionalUsageHistoryFilterErrors,
  InstitutionalVehicleUsagePage,
} from "../types";

const historyFilterErrorKeys = [
  "driverId",
  "period",
  "plate",
  "vehicleId",
  "vehicleIdentification",
] as const;

function extractHistoryFilterErrors(error: unknown) {
  const validationErrors = getApiValidationErrors(error);
  return Object.fromEntries(
    historyFilterErrorKeys.flatMap((key) =>
      validationErrors[key] ? [[key, validationErrors[key]]] : [],
    ),
  ) as InstitutionalUsageHistoryFilterErrors;
}

function hasValidPeriod(filters: InstitutionalUsageHistoryFilters) {
  const from = parseCampusTime(filters.fromUtc);
  const to = parseCampusTime(filters.toUtc);
  return (
    Number.isFinite(from) &&
    Number.isFinite(to) &&
    from <= to &&
    to - from <= 366 * 24 * 60 * 60 * 1000
  );
}

export function useInstitutionalUsageHistory(enabled: boolean) {
  const [firstFilters] = useState(initialFilters);
  const requestId = useRef(0);
  const [draft, setDraft] =
    useState<InstitutionalUsageHistoryFilters>(firstFilters);
  const acceptedFilters = useRef(firstFilters);
  const requestedFilters = useRef(firstFilters);
  const automaticEnd = useRef(firstFilters.toUtc);
  const [page, setPage] = useState<InstitutionalVehicleUsagePage | null>(null);
  const [status, setStatus] = useState<
    "idle" | "loading" | "ready" | "error" | "denied"
  >(enabled ? "loading" : "idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [filterError, setFilterError] = useState<string | null>(null);
  const [serverFilterErrors, setServerFilterErrors] =
    useState<InstitutionalUsageHistoryFilterErrors>({});

  const load = useCallback(
    async (filters: InstitutionalUsageHistoryFilters) => {
      if (!enabled) return;
      const currentRequest = ++requestId.current;
      requestedFilters.current = filters;
      setStatus("loading");
      setErrorMessage(null);
      setServerFilterErrors({});
      try {
        const result = await searchInstitutionalUsageHistory(
          asRequestFilters(filters),
        );
        if (requestId.current !== currentRequest) return;
        acceptedFilters.current = filters;
        setPage(result);
        setServerFilterErrors({});
        setStatus("ready");
      } catch (error) {
        if (requestId.current !== currentRequest) return;
        const description = describeApiError(error);
        const fieldErrors =
          description.kind === "validation"
            ? extractHistoryFilterErrors(error)
            : {};
        if (Object.keys(fieldErrors).length > 0) {
          setServerFilterErrors(fieldErrors);
          setStatus("ready");
          return;
        }
        setPage(null);
        setStatus(description.kind === "access-denied" ? "denied" : "error");
        setErrorMessage(description.message);
      }
    },
    [enabled],
  );

  useEffect(() => {
    if (!enabled) return;
    const currentRequest = ++requestId.current;
    void searchInstitutionalUsageHistory(asRequestFilters(firstFilters))
      .then((result) => {
        if (requestId.current !== currentRequest) return;
        setPage(result);
        setServerFilterErrors({});
        setStatus("ready");
      })
      .catch((error: unknown) => {
        if (requestId.current !== currentRequest) return;
        const description = describeApiError(error);
        const fieldErrors =
          description.kind === "validation"
            ? extractHistoryFilterErrors(error)
            : {};
        if (Object.keys(fieldErrors).length > 0) {
          setServerFilterErrors(fieldErrors);
          setStatus("ready");
          return;
        }
        setPage(null);
        setStatus(description.kind === "access-denied" ? "denied" : "error");
        setErrorMessage(description.message);
      });
    return () => {
      requestId.current += 1;
    };
  }, [enabled, firstFilters]);

  function updateDraft(next: InstitutionalUsageHistoryFilters) {
    setFilterError(null);
    setServerFilterErrors((current) => {
      const remaining = { ...current };
      if (next.driverId !== draft.driverId) delete remaining.driverId;
      if (next.plate !== draft.plate) delete remaining.plate;
      if (next.vehicleId !== draft.vehicleId) delete remaining.vehicleId;
      if (next.vehicleIdentification !== draft.vehicleIdentification) {
        delete remaining.vehicleIdentification;
      }
      if (next.fromUtc !== draft.fromUtc || next.toUtc !== draft.toUtc) {
        delete remaining.period;
      }
      return remaining;
    });
    setDraft(next);
  }

  function applyFilters() {
    if (!hasValidPeriod(draft)) {
      setFilterError(
        "O período deve estar em ordem cronológica e possuir no máximo 366 dias.",
      );
      return;
    }
    const next = { ...draft, page: 1 };
    setFilterError(null);
    setServerFilterErrors({});
    setDraft(next);
    void load(next);
  }

  function clearFilters() {
    const next = initialFilters();
    automaticEnd.current = next.toUtc;
    setFilterError(null);
    setServerFilterErrors({});
    setDraft(next);
    void load(next);
  }

  /** The trips counted as under review, with the filter on view. */
  function showUnderReview() {
    const next = underReviewFilters();
    automaticEnd.current = next.toUtc;
    setFilterError(null);
    setDraft(next);
    void load(next);
  }

  function goToPage(nextPage: number) {
    const next = { ...acceptedFilters.current, page: nextPage };
    setDraft((current) => ({ ...current, page: nextPage }));
    void load(next);
  }

  /** Shows a movement just registered on this page. Chosen dates are kept. */
  function refresh() {
    if (!enabled) return;
    const previousEnd = automaticEnd.current;
    const nextEnd = endOfCurrentMinute();
    const advance = (filters: InstitutionalUsageHistoryFilters) =>
      filters.toUtc === previousEnd ? { ...filters, toUtc: nextEnd } : filters;
    automaticEnd.current = nextEnd;
    setDraft(advance);
    void load(advance(acceptedFilters.current));
  }

  return {
    applyFilters,
    clearFilters,
    draft,
    errorMessage,
    filterError,
    goToPage,
    page,
    refresh,
    retry: () => void load(requestedFilters.current),
    serverFilterErrors,
    setDraft: updateDraft,
    showUnderReview,
    status,
  };
}
