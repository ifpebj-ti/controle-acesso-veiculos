import { useEffect, useMemo, useRef, useState } from "react";

import { describeApiError } from "../../../services/api-errors";
import { generalAccessCategories } from "../model/accessCategories";
import type { HistoryTarget } from "../model/historyTarget";
import {
  countAccessHistoryByCategory,
  searchAccessHistory,
} from "../services/accessRecordsService";
import type { AccessHistoryFilters, PagedAccessRecords } from "../types";

export type PeriodPreset = "7" | "30" | "90" | "365" | "custom";
export type AccessHistoryRequestStatus =
  "loading" | "ready" | "error" | "denied";

export interface AccessHistoryFilterDraft {
  plate: string;
  driverName: string;
  categoryName: string;
  status: string;
  period: PeriodPreset;
  fromDate: string;
  toDate: string;
}

const pageSize = 25;

function dateInputValue(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function periodDates(days: number) {
  const to = new Date();
  const from = new Date(to);
  from.setDate(from.getDate() - days);
  return { fromDate: dateInputValue(from), toDate: dateInputValue(to) };
}

function createInitialDraft(): AccessHistoryFilterDraft {
  return {
    categoryName: "",
    driverName: "",
    plate: "",
    period: "30",
    status: "",
    ...periodDates(30),
  };
}

function toApiFilters(
  draft: AccessHistoryFilterDraft,
  page: number,
): AccessHistoryFilters {
  return {
    categoryName: draft.categoryName || undefined,
    driverName: draft.driverName.trim() || undefined,
    from: new Date(`${draft.fromDate}T00:00:00`).toISOString(),
    page,
    pageSize,
    plate: draft.plate.trim() || undefined,
    status: (draft.status || undefined) as AccessHistoryFilters["status"],
    to: new Date(`${draft.toDate}T23:59:59.999`).toISOString(),
  };
}

function createTargetDraft({
  date,
  plate,
}: HistoryTarget): AccessHistoryFilterDraft {
  return {
    ...createInitialDraft(),
    fromDate: date,
    period: "custom",
    plate,
    toDate: date,
  };
}

export function useAccessHistory(target?: HistoryTarget) {
  const [draft, setDraft] = useState(() =>
    target ? createTargetDraft(target) : createInitialDraft(),
  );
  const [filters, setFilters] = useState(() => toApiFilters(draft, 1));
  const [result, setResult] = useState<PagedAccessRecords | null>(null);
  const [requestStatus, setRequestStatus] =
    useState<AccessHistoryRequestStatus>("loading");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [categoryCounts, setCategoryCounts] = useState<Record<
    string,
    number
  > | null>(null);
  const [categoryCountsStatus, setCategoryCountsStatus] = useState<
    "loading" | "ready" | "error"
  >("loading");
  const requestSequence = useRef(0);
  const categoryCountSequence = useRef(0);
  const [categoryCountRetry, setCategoryCountRetry] = useState(0);
  const categoryCountFilters = useMemo(
    () => ({
      from: filters.from,
      to: filters.to,
      plate: filters.plate,
      driverName: filters.driverName,
      status: filters.status,
      page: 1,
      pageSize: 1,
    }),
    [
      filters.from,
      filters.to,
      filters.plate,
      filters.driverName,
      filters.status,
    ],
  );

  useEffect(() => {
    let active = true;
    const requestId = ++requestSequence.current;

    void searchAccessHistory(filters)
      .then((response) => {
        if (!active || requestId !== requestSequence.current) return;
        setResult(response);
        setErrorMessage(null);
        setRequestStatus("ready");
      })
      .catch((error: unknown) => {
        if (!active || requestId !== requestSequence.current) return;
        const description = describeApiError(error);
        setResult(null);
        setErrorMessage(description.message);
        setRequestStatus(
          description.kind === "access-denied" ? "denied" : "error",
        );
      });

    return () => {
      active = false;
    };
  }, [filters]);

  useEffect(() => {
    let active = true;
    const requestId = ++categoryCountSequence.current;

    void countAccessHistoryByCategory(
      categoryCountFilters,
      generalAccessCategories,
    )
      .then((counts) => {
        if (!active || requestId !== categoryCountSequence.current) return;
        setCategoryCounts(counts);
        setCategoryCountsStatus("ready");
      })
      .catch(() => {
        if (!active || requestId !== categoryCountSequence.current) return;
        setCategoryCounts(null);
        setCategoryCountsStatus("error");
      });

    return () => {
      active = false;
    };
  }, [categoryCountFilters, categoryCountRetry]);

  function startRequest(nextFilters: AccessHistoryFilters) {
    setRequestStatus("loading");
    if (
      (["from", "to", "plate", "driverName", "status"] as const).some(
        (key) => nextFilters[key] !== filters[key],
      )
    ) {
      setCategoryCountsStatus("loading");
    }
    setResult(null);
    setErrorMessage(null);
    setFilters(nextFilters);
  }

  function selectPeriod(period: PeriodPreset) {
    if (period === "custom") {
      setDraft((current) => ({ ...current, period }));
      return;
    }

    setDraft((current) => ({
      ...current,
      period,
      ...periodDates(Number(period)),
    }));
  }

  function applyFilters() {
    const nextFilters = toApiFilters(draft, 1);
    refreshCategoryCounts();
    startRequest(nextFilters);
  }

  function clearFilters() {
    const next = createInitialDraft();
    setDraft(next);
    startRequest(toApiFilters(next, 1));
  }

  function selectCategory(categoryName: string) {
    const next = { ...draft, categoryName };
    setDraft(next);
    startRequest(toApiFilters(next, 1));
  }

  function goToPage(page: number) {
    startRequest({ ...filters, page });
  }

  function refreshCategoryCounts() {
    setCategoryCountsStatus("loading");
    setCategoryCountRetry((current) => current + 1);
  }

  function retry() {
    refreshCategoryCounts();
    startRequest({ ...filters });
  }

  async function revalidateAfterApproval(recordId: number) {
    refreshCategoryCounts();
    setErrorMessage(null);

    const appliedFilters = filters;
    const requestId = ++requestSequence.current;

    try {
      const response = await searchAccessHistory(appliedFilters);
      if (requestId !== requestSequence.current) return null;

      const lastValidPage = Math.max(1, response.totalPages);
      if (appliedFilters.page > lastValidPage) {
        setFilters({ ...appliedFilters, page: lastValidPage });
        return response;
      }

      setResult(response);
      setRequestStatus("ready");
      return response;
    } catch (error) {
      if (requestId !== requestSequence.current) return null;

      const description = describeApiError(error);
      setResult(null);
      setErrorMessage(
        `O pedido foi aprovado, mas não foi possível atualizar o registro #${recordId} no histórico. ${description.message}`,
      );
      setRequestStatus(
        description.kind === "access-denied" ? "denied" : "error",
      );
      return null;
    }
  }

  /** The type belongs to the vehicle, so all of its records change together. */
  function applyVehicleType(vehicleId: number, vehicleType: string) {
    setResult(
      (current) =>
        current && {
          ...current,
          items: current.items.map((item) =>
            item.vehicleId === vehicleId ? { ...item, vehicleType } : item,
          ),
        },
    );
  }

  /** Consults the same page again and keeps it on screen meanwhile. */
  async function readVehicleType(vehicleId: number) {
    const requestId = ++requestSequence.current;
    const response = await searchAccessHistory(filters);
    if (requestId === requestSequence.current) setResult(response);
    const record = response.items.find((item) => item.vehicleId === vehicleId);
    return record ? { vehicleType: record.vehicleType ?? null } : null;
  }

  return {
    appliedFilters: filters,
    applyFilters,
    applyVehicleType,
    categoryCounts,
    categoryCountsStatus,
    clearFilters,
    draft,
    errorMessage,
    goToPage,
    readVehicleType,
    requestStatus,
    revalidateAfterApproval,
    result,
    retry,
    selectCategory,
    selectPeriod,
    setDraft,
  };
}
