import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";

import { ActionFeedback } from "../../../components/ui/ActionFeedback";
import { Button } from "../../../components/ui/Button";
import { Icon } from "../../../components/ui/Icon";
import { formatCampusTime } from "../../../lib/campusTime";
import { useMediaQuery } from "../../../lib/useMediaQuery";
import { PlateBadge } from "../../vehicle-plates/PlateBadge";
import { useAccessExit } from "../hooks/useAccessExit";
import { useExitDeadlineExtension } from "../hooks/useExitDeadlineExtension";
import { useOpenAccessRecords } from "../hooks/useOpenAccessRecords";
import {
  describeExitDeadline,
  extraMinutes,
  listOverdue,
  openDeadline,
} from "../model/exitDeadline";
import type { AccessRecord } from "../types";
import { AccessExitDialog } from "./AccessExitDialog";

const refreshIntervalMs = 30_000;
/** A longer notice would push the page away. The list has all of them. */
const visibleVehicles = 3;
const visibleOnPhones = 1;

type OpenAccessMonitor = Pick<
  ReturnType<typeof useOpenAccessRecords>,
  | "closingId"
  | "isRefreshing"
  | "lastUpdatedAt"
  | "queryError"
  | "records"
  | "refresh"
  | "serverTime"
  | "status"
>;

/** Consults again on a schedule, one request at a time and never while hidden. */
function useDeadlineChecks(access: OpenAccessMonitor, paused: boolean) {
  const { isRefreshing, lastUpdatedAt, queryError, refresh, status } = access;
  const { records, serverTime } = access;
  const untilNextDeadline =
    serverTime === null || queryError
      ? Infinity
      : records.reduce((next, record) => {
          const deadline = openDeadline(record);
          return deadline !== null && deadline > serverTime
            ? Math.min(next, deadline - serverTime)
            : next;
        }, Infinity);

  useEffect(() => {
    if (status === "loading" || status === "denied" || isRefreshing || paused)
      return;

    let timer: number | undefined;
    let requested = false;

    function check() {
      if (document.hidden || requested) return;
      requested = true;
      void refresh({ keepQueryErrorUntilSuccess: true });
    }

    function onVisibilityChange() {
      window.clearTimeout(timer);
      check();
    }

    if (!document.hidden)
      timer = window.setTimeout(
        check,
        Math.min(refreshIntervalMs, untilNextDeadline),
      );
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [isRefreshing, lastUpdatedAt, paused, refresh, status, untilNextDeadline]);
}

export function ExitDeadlineAlert({
  access,
  extension,
  listUnavailable = false,
  onExit,
  onOpenAccessPage = false,
}: {
  access: OpenAccessMonitor;
  extension: ReturnType<typeof useExitDeadlineExtension>;
  /** The page of open accesses failed, so nothing sends the person there. */
  listUnavailable?: boolean;
  onExit: (record: AccessRecord, trigger: HTMLButtonElement) => void;
  onOpenAccessPage?: boolean;
}) {
  const { closingId, queryError, records, serverTime, status } = access;
  const busy = closingId !== null || extension.pendingId !== null;
  useDeadlineChecks(access, busy);

  const wide = useMediaQuery("(min-width: 640px)");
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const banner = useRef<HTMLDivElement>(null);
  const focused = useRef<Element | null>(null);

  const unavailable =
    status === "error" ||
    status === "denied" ||
    queryError !== null ||
    (status === "ready" &&
      serverTime === null &&
      records.some((record) => openDeadline(record) !== null));
  const overdue = unavailable ? [] : listOverdue(records, serverTime);
  const shown = overdue.slice(0, wide ? visibleVehicles : visibleOnPhones);
  const hidden = overdue.length - shown.length;
  const showBanner = unavailable || overdue.length > 0;

  // Another computer may take away the vehicle whose button has the focus.
  useEffect(() => {
    if (!focused.current || focused.current.isConnected) return;
    focused.current = null;
    if (document.activeElement === document.body) banner.current?.focus();
  });

  return (
    <>
      {extension.feedback && (
        <ActionFeedback
          className="mb-4"
          focusOnChange={extension.feedback.takesFocus}
          message={extension.feedback.message}
          onDismiss={extension.clear}
          tone={extension.feedback.tone}
        />
      )}
      <div
        className={
          showBanner
            ? "mb-4 rounded-xl border border-s-4 border-warning-border bg-warning-surface p-3 text-warning-text focus:outline-none focus-visible:outline-3 focus-visible:outline-focus sm:p-4"
            : "sr-only"
        }
        onBlur={() => {
          focused.current = null;
        }}
        onFocus={(event) => {
          focused.current = event.target;
        }}
        ref={banner}
        tabIndex={-1}
      >
        <div className="flex items-start gap-3">
          {showBanner && (
            <Icon className="shrink-0" name="alert-triangle" size={25} />
          )}
          {/* The minutes stay out of here, or each consultation would repeat it. */}
          <div aria-atomic="true" className="min-w-0 flex-1" role="status">
            {showBanner && (
              <>
                <p className="font-bold leading-snug">
                  {unavailable
                    ? "Monitoramento indisponível"
                    : overdue.length === 1
                      ? "1 veículo passou do prazo"
                      : `${overdue.length} veículos passaram do prazo`}
                </p>
                <p className="text-sm leading-relaxed">
                  {unavailable
                    ? `Não foi possível conferir os prazos de saída.${status === "denied" ? "" : " O sistema tenta de novo sozinho."}`
                    : "Avise um vigilante em ronda."}
                  {shown.length > 0 && (
                    <span className="sr-only">
                      {" "}
                      {shown.map(({ plate }) => plate).join(", ")}
                    </span>
                  )}
                </p>
              </>
            )}
          </div>
        </div>
        {serverTime !== null && shown.length > 0 && (
          <ul className="mt-3 divide-y divide-warning-border border-t border-warning-border">
            {shown.map((record) => (
              <OverdueVehicle
                busy={busy}
                expanded={expandedId === record.id}
                extending={extension.pendingId === record.id}
                key={record.id}
                now={serverTime}
                onExit={onExit}
                onExtend={(minutes) =>
                  void extension
                    .extend(record, minutes, banner.current)
                    .then(() => setExpandedId(null))
                }
                onToggle={() =>
                  setExpandedId((current) =>
                    current === record.id ? null : record.id,
                  )
                }
                record={record}
              />
            ))}
          </ul>
        )}
        {listUnavailable && hidden > 0 && (
          <p className="text-sm font-bold">E mais {hidden}.</p>
        )}
        {!listUnavailable && overdue.length > 0 && (
          <p className="flex flex-wrap items-center gap-x-3 text-sm">
            <span>
              {hidden > 0 && <strong>E mais {hidden}. </strong>}
              Já saiu e ninguém registrou?
              {onOpenAccessPage && " Marque isso na lista abaixo."}
            </span>
            {!onOpenAccessPage && (
              <Link
                className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
                to="/acessos/abertos"
              >
                Resolver em Acessos em aberto
              </Link>
            )}
          </p>
        )}
      </div>
    </>
  );
}

function OverdueVehicle({
  busy,
  expanded,
  extending,
  now,
  onExit,
  onExtend,
  onToggle,
  record,
}: {
  busy: boolean;
  expanded: boolean;
  extending: boolean;
  now: number;
  onExit: (record: AccessRecord, trigger: HTMLButtonElement) => void;
  onExtend: (minutes: number) => void;
  onToggle: () => void;
  record: AccessRecord;
}) {
  const { driverName, entryAtUtc, plate } = record;
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
      <PlateBadge plate={plate} />
      <div className="min-w-0 flex-1 basis-40">
        <p className="font-semibold [overflow-wrap:anywhere]">{driverName}</p>
        <p className="text-sm tabular-nums">
          <span className="whitespace-nowrap">
            Entrou às {formatCampusTime(entryAtUtc)}.
          </span>{" "}
          <span className="whitespace-nowrap">
            {describeExitDeadline(openDeadline(record) ?? now, now)}.
          </span>
        </p>
      </div>
      <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
        <Button
          aria-label={`Registrar saída de ${plate}, condutor ${driverName}`}
          className="px-1! sm:px-4!"
          disabled={busy}
          onClick={(event) => onExit(record, event.currentTarget)}
          variant="secondary"
        >
          Registrar saída
        </Button>
        <Button
          aria-expanded={expanded}
          aria-label={`Dar mais tempo a ${plate}`}
          className="px-1! sm:px-4!"
          disabled={busy}
          onClick={onToggle}
          variant="secondary"
        >
          {extending ? "Salvando…" : "Dar mais tempo"}
        </Button>
      </div>
      {expanded && (
        <div
          aria-label={`Mais tempo para ${plate}`}
          className="grid w-full grid-cols-3 gap-2 sm:flex sm:justify-end"
          role="group"
        >
          {extraMinutes.map((minutes) => (
            <Button
              className="px-1! sm:px-4!"
              disabled={busy}
              key={minutes}
              onClick={() => onExtend(minutes)}
              variant="secondary"
            >
              + {minutes} min
            </Button>
          ))}
        </div>
      )}
    </li>
  );
}

export function ExitDeadlineMonitor({
  listUnavailable,
}: {
  listUnavailable?: boolean;
}) {
  const { pathname } = useLocation();
  const access = useOpenAccessRecords();
  const exit = useAccessExit(access);
  const extension = useExitDeadlineExtension(access.refresh);
  const [page, setPage] = useState(pathname);

  // An outcome belongs to the page where the action was taken.
  if (page !== pathname) {
    setPage(pathname);
    access.clearNotice();
    extension.clear();
  }

  return (
    <>
      <ActionFeedback
        className="mb-4"
        focusOnChange
        message={access.notice}
        onDismiss={access.clearNotice}
        tone="success"
      />
      <ExitDeadlineAlert
        access={access}
        extension={extension}
        listUnavailable={listUnavailable}
        onExit={(record, trigger) => {
          extension.clear();
          exit.request(record, trigger);
        }}
      />
      {exit.dialog && <AccessExitDialog {...exit.dialog} />}
    </>
  );
}
