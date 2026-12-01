import { useEffect } from "react";
import { Link } from "react-router-dom";

import { useOpenAccessRecords } from "../hooks/useOpenAccessRecords";

const stayLimitMs = 10 * 60_000;
const refreshIntervalMs = 30_000;

type OpenAccessMonitor = Pick<
  ReturnType<typeof useOpenAccessRecords>,
  | "closingId"
  | "isRefreshing"
  | "lastUpdatedAt"
  | "queryError"
  | "records"
  | "refresh"
  | "status"
>;

export function MotorcycleTaxiAlert({
  access,
  onOpenAccessPage = false,
}: {
  access: OpenAccessMonitor;
  onOpenAccessPage?: boolean;
}) {
  const {
    closingId,
    isRefreshing,
    lastUpdatedAt,
    queryError,
    records,
    refresh,
    status,
  } = access;
  const checkedAt = lastUpdatedAt?.getTime();
  const deadlines = records.flatMap(
    ({ categoryName, entryAtUtc, exitAtUtc, status }) => {
      const entryTime = Date.parse(entryAtUtc);
      return categoryName === "Mototáxi" &&
        status === "Aberto" &&
        exitAtUtc === null &&
        Number.isFinite(entryTime)
        ? [entryTime + stayLimitMs]
        : [];
    },
  );
  const nextDeadline =
    checkedAt === undefined
      ? Infinity
      : deadlines.reduce(
          (next, deadline) =>
            deadline > checkedAt ? Math.min(next, deadline) : next,
          Infinity,
        );

  useEffect(() => {
    if (
      status === "loading" ||
      status === "denied" ||
      isRefreshing ||
      closingId !== null
    )
      return;

    let timer: number | undefined;
    let requested = false;

    function check() {
      if (document.hidden || requested) return;
      requested = true;
      void refresh({ keepQueryErrorUntilSuccess: true });
    }

    function schedule(onReturn: boolean) {
      window.clearTimeout(timer);
      if (document.hidden) return;
      if (onReturn) {
        check();
        return;
      }
      const untilDeadline = queryError ? Infinity : nextDeadline - Date.now();
      timer = window.setTimeout(
        check,
        Math.max(0, Math.min(refreshIntervalMs, untilDeadline)),
      );
    }

    function onVisibilityChange() {
      schedule(true);
    }

    schedule(false);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [
    closingId,
    isRefreshing,
    lastUpdatedAt,
    nextDeadline,
    queryError,
    refresh,
    status,
  ]);

  const unavailable = status === "error" || queryError !== null;
  const overdue =
    checkedAt === undefined || unavailable
      ? 0
      : deadlines.filter((deadline) => deadline <= checkedAt).length;

  return (
    <div
      className={
        overdue || unavailable
          ? "mb-4 rounded-xl border border-warning-border bg-warning-surface p-4 text-warning-text"
          : "sr-only"
      }
    >
      <p aria-atomic="true" className="text-sm font-semibold" role="status">
        {unavailable
          ? "Não foi possível confirmar os avisos de permanência de mototáxi."
          : overdue === 1
            ? "Atenção: 1 mototáxi está há 10 minutos ou mais sem saída registrada."
            : overdue > 1
              ? `Atenção: ${overdue} mototáxis estão há 10 minutos ou mais sem saída registrada.`
              : ""}
      </p>
      {overdue > 0 && !onOpenAccessPage && (
        <Link
          className="mt-1 inline-flex min-h-11 items-center rounded font-semibold underline focus-visible:outline-3 focus-visible:outline-focus"
          to="/acessos/abertos"
        >
          Ver acessos em aberto
        </Link>
      )}
    </div>
  );
}

export function MotorcycleTaxiMonitor() {
  const access = useOpenAccessRecords();
  return <MotorcycleTaxiAlert access={access} />;
}
