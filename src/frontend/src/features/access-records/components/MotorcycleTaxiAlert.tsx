import { useEffect } from "react";
import { Link } from "react-router-dom";

import { Icon } from "../../../components/ui/Icon";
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
  const showBanner = unavailable || overdue > 0;

  return (
    <div
      className={
        showBanner
          ? "mb-4 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-s-4 border-warning-border bg-warning-surface p-4 text-warning-text"
          : "sr-only"
      }
    >
      {showBanner && (
        <span className="grid size-11 shrink-0 place-items-center self-start rounded-lg bg-warning-text text-warning-surface">
          <Icon name="alert-triangle" size={25} />
        </span>
      )}
      <div aria-atomic="true" className="min-w-0 flex-1 basis-36" role="status">
        {showBanner && (
          <>
            <p className="text-base font-bold leading-snug">
              {unavailable
                ? "Monitoramento indisponível"
                : "Alerta de permanência"}
            </p>
            <p className="mt-1 text-sm leading-relaxed">
              {unavailable
                ? "Não foi possível confirmar os avisos de permanência de mototáxi."
                : overdue === 1
                  ? "1 mototáxi está há 10 minutos ou mais sem saída registrada."
                  : `${overdue} mototáxis estão há 10 minutos ou mais sem saída registrada.`}
            </p>
          </>
        )}
      </div>
      {overdue > 0 && !onOpenAccessPage && (
        <Link
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-current px-3 py-2 text-center text-sm font-semibold hover:bg-warning-text hover:text-warning-surface focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus sm:w-auto"
          to="/acessos/abertos"
        >
          Ver acessos em aberto
          <Icon className="shrink-0" name="arrow-right" size={18} />
        </Link>
      )}
    </div>
  );
}

export function MotorcycleTaxiMonitor() {
  const access = useOpenAccessRecords();
  return <MotorcycleTaxiAlert access={access} />;
}
