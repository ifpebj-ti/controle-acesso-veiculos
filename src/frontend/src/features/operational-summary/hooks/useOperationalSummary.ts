import { useCallback, useEffect, useRef, useState } from "react";

import { campusToday } from "../../../lib/campusTime";
import { describeApiError } from "../../../services/api-errors";
import { currentInstant } from "../../../services/serverTime";
import { listenToClosures } from "../../access-records/model/accessClosure";
import { useAutomaticRefresh } from "../../authentication/hooks/useAutomaticRefresh";
import { untilNextInstitutionalDay } from "../../person-preregistration/model/institutionalDay";
import { getDailyOperationalSummary } from "../services/operationalSummaryService";
import { formatSummaryDate, parseSummaryDate } from "../summaryDate";
import type { DailyOperationalSummary } from "../types";

type SummaryStatus = "loading" | "ready" | "error" | "denied";

const refreshIntervalMs = 60_000;
const overnightRetryMs = 3_000;

export function useOperationalSummary() {
  const requestId = useRef(0);
  const [summary, setSummary] = useState<DailyOperationalSummary | null>(null);
  const [dateInput, setDateInput] = useState<string | null>(null);
  const [appliedDate, setAppliedDate] = useState<string | undefined>();
  const [dateError, setDateError] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [status, setStatus] = useState<SummaryStatus>("loading");
  /** The day in progress was asked for, so the numbers follow it. */
  const [followsToday, setFollowsToday] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [readAt, setReadAt] = useState<number | null>(null);
  /** The date of the numbers, as the field shows it. */
  const shownDate = useRef<string | null>(null);
  /** An answer from before midnight arrived after it. Asks early only once. */
  const answeredOvernight = useRef(false);

  const load = useCallback((date?: string, keepNumbers = false) => {
    const currentRequest = ++requestId.current;
    return getDailyOperationalSummary(date)
      .then(
        (result) => {
          if (requestId.current !== currentRequest) return;
          const previous = shownDate.current;
          const next = formatSummaryDate(result.localDate);
          shownDate.current = next;
          answeredOvernight.current =
            !answeredOvernight.current && result.localDate < campusToday();
          setSummary(result);
          setAppliedDate(result.localDate);
          // At midnight the field follows the day, unless somebody is typing.
          setDateInput((current) =>
            current === null || current === previous ? next : current,
          );
          setReadAt(currentInstant());
          setRefreshFailed(false);
          setStatus("ready");
        },
        (error: unknown) => {
          if (requestId.current !== currentRequest) return;
          answeredOvernight.current = false;
          const description = describeApiError(error);
          if (keepNumbers && description.kind !== "access-denied") {
            setRefreshFailed(true);
            return;
          }
          setStatus(description.kind === "access-denied" ? "denied" : "error");
          setErrorMessage(description.message);
        },
      )
      .finally(() => {
        if (requestId.current === currentRequest) setIsRefreshing(false);
      });
  }, []);

  useEffect(() => {
    void load();
    return () => {
      requestId.current += 1;
    };
  }, [load]);

  /** Reads today again behind the numbers. The server says which day it is. */
  const refresh = useCallback(() => {
    setIsRefreshing(true);
    return load(undefined, true);
  }, [load]);

  const showsToday = followsToday && status === "ready";
  useAutomaticRefresh({
    nextDelay: useCallback(
      () =>
        answeredOvernight.current
          ? overnightRetryMs
          : Math.min(refreshIntervalMs, untilNextInstitutionalDay()),
      [],
    ),
    paused: !showsToday || isRefreshing,
    refresh,
  });

  // What was asked before the exit may not count it, so ask again.
  useEffect(() => {
    if (showsToday) return listenToClosures(requestId, () => void refresh());
  }, [refresh, showsToday]);

  function requestSummary(date?: string) {
    setStatus("loading");
    setErrorMessage(null);
    setIsRefreshing(false);
    setRefreshFailed(false);
    setAppliedDate(date);
    void load(date);
  }

  function changeDate(value: string) {
    const date = parseSummaryDate(value);
    setDateInput(value);
    setDateError(
      value.length >= 10 && !date ? "Informe uma data válida." : null,
    );
    if (date && date !== appliedDate) {
      setFollowsToday(date === campusToday());
      requestSummary(date);
    }
  }

  function validateDate() {
    if (dateInput !== null && !parseSummaryDate(dateInput)) {
      setDateError("Informe uma data válida no formato dd/mm/aaaa.");
    }
  }

  return {
    changeDate,
    dateError,
    dateInput: dateInput ?? "",
    errorMessage,
    isRefreshing,
    readAt,
    refresh: () => {
      if (!isRefreshing) void refresh();
    },
    refreshFailed,
    retry: () => requestSummary(appliedDate),
    showsToday,
    status,
    summary,
    validateDate,
  };
}
