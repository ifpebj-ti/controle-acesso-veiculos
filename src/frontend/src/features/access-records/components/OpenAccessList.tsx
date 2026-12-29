import { getAccessCategoryLabel } from "../model/accessCategories";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { Button } from "../../../components/ui/Button";
import { Icon } from "../../../components/ui/Icon";
import { formatElapsedTime } from "../model/openAccessTime";
import { getVehiclePresentation } from "../model/vehicleTypePresentation";
import type { AccessRecord } from "../types";
import { formatCampusDateTime } from "../../../lib/campusTime";
import { currentInstant } from "../../../services/serverTime";
import { ExitDeadlineStatus } from "./ExitDeadlineStatus";
import { PaperReviewStatusBadge } from "./PaperReviewStatusBadge";
import { PlateBadge } from "../../vehicle-plates/PlateBadge";
import { VehicleTypeIndicator } from "./VehicleTypeIndicator";

interface OpenAccessListProps {
  canExceptionallyClose: boolean;
  closingId: number | null;
  closingOperation: "normal" | "exceptional" | null;
  /** Absent when the profile only consults the list. */
  onExit?: (record: AccessRecord, trigger: HTMLButtonElement) => void;
  onExceptionalClosure: (
    record: AccessRecord,
    trigger: HTMLButtonElement,
  ) => void;
  records: AccessRecord[];
  /** Null when the server did not say its time, so no deadline is overdue. */
  serverNow: number | null;
}

/** Enough to scan. The search reaches every record, shown or not. */
const batchSize = 12;

export function OpenAccessList({
  canExceptionallyClose,
  closingId,
  closingOperation,
  onExit,
  onExceptionalClosure,
  records,
  serverNow,
}: OpenAccessListProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const [limit, setLimit] = useState(batchSize);
  const visible = records.slice(0, limit);
  const [now, setNow] = useState(currentInstant);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(currentInstant()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const exitLabel = (record: AccessRecord) =>
    `Registrar saída de ${record.plate}, condutor ${record.driverName}`;

  // `serverNow` may stop while the device sleeps, and `now` waits for its timer.
  const elapsed = (record: AccessRecord) =>
    formatElapsedTime(
      record.entryAtUtc,
      new Date(Math.max(serverNow ?? now, now)),
    );

  function showMore() {
    const next = records[limit];
    flushSync(() => setLimit(limit + batchSize));
    // One of the two layouts is hidden and ignores the focus. Without the exit
    // button, the record itself receives it.
    listRef.current
      ?.querySelectorAll<HTMLElement>(`[data-exit="${next.id}"]`)
      .forEach((button) => button.focus());
  }

  const focusTarget = (record: AccessRecord) =>
    onExit ? {} : { "data-exit": record.id, tabIndex: -1 };

  return (
    <div ref={listRef}>
      <div
        className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:hidden"
        data-testid="open-access-cards"
      >
        {visible.map((record) => {
          const vehicle = getVehiclePresentation(record.vehicleType);

          return (
            <article
              className="flex min-w-0 flex-col rounded-xl border border-line bg-surface p-4"
              key={record.id}
              {...focusTarget(record)}
            >
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
                <PlateBadge plate={record.plate} />
                <span className="flex min-w-0 items-center gap-2 text-sm text-text-muted">
                  <VehicleTypeIndicator
                    iconSize={40}
                    showLabel={false}
                    vehicleType={record.vehicleType}
                  />
                  <span className="min-w-0 [overflow-wrap:anywhere]">
                    {vehicle.label}
                  </span>
                </span>
              </div>
              <p className="mt-3 break-words text-lg font-bold text-text">
                {record.driverName}
              </p>
              <PaperReviewStatusBadge status={record.paperReviewStatus} />
              <ExitDeadlineStatus now={serverNow} record={record} />
              <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2 text-sm text-text-muted">
                <div className="col-span-2 flex flex-wrap gap-x-2">
                  <dt>Categoria</dt>
                  <dd className="break-words font-semibold text-text">
                    {getAccessCategoryLabel(record.categoryName)}
                  </dd>
                </div>
                <div>
                  <dt>Entrada</dt>
                  <dd className="font-semibold tabular-nums text-text">
                    {formatCampusDateTime(record.entryAtUtc)}
                  </dd>
                </div>
                <div>
                  <dt>Tempo transcorrido</dt>
                  <dd className="font-semibold tabular-nums text-text">
                    {elapsed(record)}
                  </dd>
                </div>
              </dl>
              {onExit && (
                <div className="mt-auto grid gap-1 pt-4">
                  <Button
                    aria-label={exitLabel(record)}
                    className="w-full"
                    data-exit={record.id}
                    disabled={closingId !== null}
                    onClick={(event) => onExit(record, event.currentTarget)}
                    type="button"
                  >
                    <Icon name="gate-exit" size={18} />
                    {closingId === record.id && closingOperation === "normal"
                      ? "Registrando saída…"
                      : "Registrar saída"}
                  </Button>
                  {canExceptionallyClose && (
                    <Button
                      aria-label={`Já saiu e ninguém registrou: ${record.plate}, condutor ${record.driverName}`}
                      className="w-full border-transparent! bg-transparent! text-sm underline underline-offset-4"
                      disabled={closingId !== null}
                      onClick={(event) =>
                        onExceptionalClosure(record, event.currentTarget)
                      }
                      type="button"
                      variant="secondary"
                    >
                      {closingId === record.id &&
                      closingOperation === "exceptional"
                        ? "Registrando…"
                        : "Já saiu e ninguém registrou"}
                    </Button>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </div>

      <div
        className="open-access-table-shell mt-4 hidden overflow-hidden rounded-xl border border-line 2xl:block"
        data-testid="open-access-table"
      >
        <table className="w-full table-fixed border-collapse text-left text-sm">
          <caption className="sr-only">
            Acessos em aberto retornados pela API
          </caption>
          <thead>
            <tr className="open-access-table-heading border-b border-line bg-surface-subtle text-sm text-text-muted">
              <th className="w-[11%] px-3 py-3" scope="col">
                Tipo
              </th>
              <th className="w-[13%] px-3 py-3" scope="col">
                Placa
              </th>
              <th className="w-[16%] px-3 py-3" scope="col">
                Condutor
              </th>
              <th className="w-[13%] px-3 py-3" scope="col">
                Categoria
              </th>
              <th className="w-[14%] px-3 py-3" scope="col">
                Entrada
              </th>
              <th className="w-[11%] px-3 py-3" scope="col">
                Tempo transcorrido
              </th>
              {onExit && (
                <th className="w-[22%] px-3 py-3 text-center" scope="col">
                  Ações
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {visible.map((record) => {
              return (
                <tr
                  className="open-access-table-row border-b border-line align-middle last:border-0 hover:bg-surface-subtle"
                  key={record.id}
                  {...focusTarget(record)}
                >
                  <td className="px-3 py-4">
                    <div className="flex items-center gap-2.5">
                      <VehicleTypeIndicator vehicleType={record.vehicleType} />
                    </div>
                  </td>
                  <td className="px-3 py-4">
                    <PlateBadge plate={record.plate} />
                  </td>
                  <td className="break-words px-3 py-4 font-semibold text-ink">
                    {record.driverName}
                  </td>
                  <td className="break-words px-3 py-4 text-ink-soft">
                    <span className="inline-flex rounded-full border border-success-border bg-success-surface px-2.5 py-1 text-xs font-semibold text-success-text">
                      {getAccessCategoryLabel(record.categoryName)}
                    </span>
                    <PaperReviewStatusBadge status={record.paperReviewStatus} />
                  </td>
                  <td className="px-3 py-4 tabular-nums text-ink-soft">
                    {formatCampusDateTime(record.entryAtUtc)}
                  </td>
                  <td className="px-3 py-4 font-semibold tabular-nums text-ink">
                    {elapsed(record)}
                    <ExitDeadlineStatus now={serverNow} record={record} />
                  </td>
                  {onExit && (
                    <td className="px-3 py-4 text-right">
                      <div className="mx-auto flex w-full max-w-64 flex-col items-stretch gap-2">
                        <Button
                          aria-label={exitLabel(record)}
                          className="w-full justify-center whitespace-normal text-center text-xs leading-snug"
                          data-exit={record.id}
                          disabled={closingId !== null}
                          onClick={(event) =>
                            onExit(record, event.currentTarget)
                          }
                          type="button"
                        >
                          <Icon name="gate-exit" size={17} />
                          {closingId === record.id &&
                          closingOperation === "normal"
                            ? "Registrando…"
                            : "Registrar saída"}
                        </Button>
                        {canExceptionallyClose && (
                          <Button
                            aria-label={`Já saiu e ninguém registrou: ${record.plate}, condutor ${record.driverName}`}
                            className="w-full justify-center whitespace-normal border-transparent! bg-transparent! text-center text-xs leading-snug underline underline-offset-4"
                            disabled={closingId !== null}
                            onClick={(event) =>
                              onExceptionalClosure(record, event.currentTarget)
                            }
                            type="button"
                            variant="secondary"
                          >
                            {closingId === record.id &&
                            closingOperation === "exceptional"
                              ? "Registrando…"
                              : "Já saiu e ninguém registrou"}
                          </Button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {records.length > limit && (
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button onClick={showMore} type="button" variant="secondary">
            Mostrar mais {Math.min(batchSize, records.length - limit)}
          </Button>
          <p className="text-sm text-text-muted">
            {limit} de {records.length} na tela. A busca encontra todos.
          </p>
        </div>
      )}
    </div>
  );
}
