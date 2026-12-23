import { useCallback, useEffect, useRef, useState } from "react";

import { describeApiError } from "../../../services/api-errors";
import { getDailyOperationalSummary } from "../services/operationalSummaryService";
import { formatSummaryDate, parseSummaryDate } from "../summaryDate";
import type { DailyOperationalSummary } from "../types";

type SummaryStatus = "loading" | "ready" | "error" | "denied";

export function useOperationalSummary() {
  const requestId = useRef(0);
  const [summary, setSummary] = useState<DailyOperationalSummary | null>(null);
  const [dateInput, setDateInput] = useState<string | null>(null);
  const [appliedDate, setAppliedDate] = useState<string | undefined>();
  const [dateError, setDateError] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [status, setStatus] = useState<SummaryStatus>("loading");

  const load = useCallback((date?: string) => {
    const currentRequest = ++requestId.current;
    void getDailyOperationalSummary(date).then(
      (result) => {
        if (requestId.current !== currentRequest) return;
        setSummary(result);
        setAppliedDate(result.localDate);
        setDateInput(
          (current) => current ?? formatSummaryDate(result.localDate),
        );
        setStatus("ready");
      },
      (error: unknown) => {
        if (requestId.current !== currentRequest) return;
        const description = describeApiError(error);
        setStatus(description.kind === "access-denied" ? "denied" : "error");
        setErrorMessage(description.message);
      },
    );
  }, []);

  useEffect(() => {
    load();
    return () => {
      requestId.current += 1;
    };
  }, [load]);

  function requestSummary(date?: string) {
    setStatus("loading");
    setErrorMessage(null);
    setAppliedDate(date);
    load(date);
  }

  function changeDate(value: string) {
    const date = parseSummaryDate(value);
    setDateInput(value);
    setDateError(
      value.length >= 10 && !date ? "Informe uma data válida." : null,
    );
    if (date && date !== appliedDate) requestSummary(date);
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
    retry: () => requestSummary(appliedDate),
    status,
    summary,
    validateDate,
  };
}
