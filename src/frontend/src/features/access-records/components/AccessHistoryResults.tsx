import { getAccessCategoryLabel } from "../model/accessCategories";
import { useMemo } from "react";

import { Button } from "../../../components/ui/Button";
import { ContentState } from "../../../components/ui/ContentState";
import { Icon } from "../../../components/ui/Icon";
import { StatusBadge } from "../../../components/ui/StatusBadge";
import type { AccessHistoryRequestStatus } from "../hooks/useAccessHistory";
import {
  exceptionalClosureReasonLabels,
  exceptionalClosureReasons,
} from "../model/exceptionalClosure";
import type { AccessRecord, PagedAccessRecords } from "../types";
import { VehicleTypeIndicator } from "./VehicleTypeIndicator";

interface AccessHistoryResultsProps {
  errorMessage: string | null;
  requestStatus: AccessHistoryRequestStatus;
  result: PagedAccessRecords | null;
  onPageChange: (page: number) => void;
  onRetry: () => void;
  onDetails: (record: AccessRecord, trigger: HTMLButtonElement) => void;
  onCorrect?: (record: AccessRecord, trigger: HTMLButtonElement) => void;
}

const dateFormatter = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
});

function stayDuration(record: AccessRecord) {
  if (!record.exitAtUtc) {
    return isExceptionalClosure(record)
      ? "Horário de saída desconhecido"
      : "Em andamento";
  }
  const minutes = Math.max(
    1,
    Math.round(
      (new Date(record.exitAtUtc).getTime() -
        new Date(record.entryAtUtc).getTime()) /
        60_000,
    ),
  );
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, "0")}`;
}

function isExceptionalClosure(record: AccessRecord) {
  return record.closureType?.toLocaleLowerCase("pt-BR") === "excepcional";
}

function closureStatus(record: AccessRecord) {
  if (isExceptionalClosure(record)) {
    return { label: "Encerramento excepcional", tone: "warning" as const };
  }
  if (record.exitAtUtc) {
    return { label: "Saída normal", tone: "success" as const };
  }
  return { label: "Em aberto", tone: "warning" as const };
}

function exceptionalReasonLabel(record: AccessRecord) {
  const reason = record.exceptionalClosureReason;
  if (!reason) return null;
  return exceptionalClosureReasons.includes(
    reason as (typeof exceptionalClosureReasons)[number],
  )
    ? exceptionalClosureReasonLabels[
        reason as (typeof exceptionalClosureReasons)[number]
      ]
    : reason;
}

function ExceptionalClosureDetails({ record }: { record: AccessRecord }) {
  if (!isExceptionalClosure(record)) return null;
  const reason = exceptionalReasonLabel(record);

  return (
    <div className="mt-3 rounded-xl border border-warning-border bg-warning-surface p-3 text-xs leading-5 text-warning-text">
      <p className="font-bold">Regularização excepcional</p>
      <p className="mt-1">
        {record.exitAtUtc
          ? `Saída observada: ${dateFormatter.format(new Date(record.exitAtUtc))}`
          : "Saída observada: horário desconhecido"}
      </p>
      {record.regularizedAtUtc && (
        <p>
          Regularizado em:{" "}
          {dateFormatter.format(new Date(record.regularizedAtUtc))}
        </p>
      )}
      {reason && <p>Motivo: {reason}</p>}
      {record.exceptionalClosureObservation?.trim() && (
        <p className="break-words">
          Observação: {record.exceptionalClosureObservation}
        </p>
      )}
    </div>
  );
}

function linkedEventName(record: AccessRecord) {
  return record.eventAuthorizationName?.trim() || null;
}

export function AccessHistoryResults({
  errorMessage,
  requestStatus,
  result,
  onPageChange,
  onRetry,
  onDetails,
  onCorrect,
}: AccessHistoryResultsProps) {
  const records = result?.items ?? [];
  const pageNumbers = useMemo(() => {
    if (!result || result.totalPages <= 1) return [];
    const start = Math.max(1, result.page - 2);
    const end = Math.min(result.totalPages, start + 4);
    return Array.from({ length: end - start + 1 }, (_, index) => start + index);
  }, [result]);

  if (requestStatus === "error") {
    return (
      <div className="border-t border-border p-5 sm:p-6">
        <ContentState
          action={
            <Button onClick={onRetry} type="button" variant="secondary">
              Tentar novamente
            </Button>
          }
          title={errorMessage ?? "Não foi possível consultar o histórico."}
          variant="error"
        />
      </div>
    );
  }

  if (requestStatus === "loading") {
    return (
      <div className="border-t border-border p-5 sm:p-6" aria-busy="true">
        <ContentState title="Carregando histórico…" variant="loading" />
      </div>
    );
  }

  return (
    <div className="border-t border-border/55 px-5 pb-5 pt-4 sm:px-6 sm:pb-6">
      {records.length === 0 ? (
        <ContentState
          description="Ajuste o período ou limpe os filtros para tentar novamente."
          icon="history"
          title="Nenhum registro encontrado"
          variant="empty"
        />
      ) : (
        <>
          <div className="grid gap-3 md:grid-cols-2 2xl:hidden">
            {records.map((record) => (
              <article
                className="history-record-card border border-border bg-surface-subtle"
                key={record.id}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <VehicleTypeIndicator
                      iconSize={22}
                      showLabel={false}
                      vehicleType={record.vehicleType}
                    />
                    <div className="min-w-0 [overflow-wrap:anywhere]">
                      <strong className="block text-ink">{record.plate}</strong>
                      <span className="text-xs text-ink-soft">
                        {getAccessCategoryLabel(record.categoryName)} • #
                        {record.id}
                      </span>
                    </div>
                  </div>
                  <StatusBadge {...closureStatus(record)} />
                </div>
                <p className="mt-4 text-sm font-semibold leading-relaxed text-ink-soft [overflow-wrap:anywhere]">
                  {record.driverName}
                </p>
                <p className="mt-2 text-sm leading-relaxed text-ink-soft [overflow-wrap:anywhere]">
                  {record.objective}
                </p>
                {linkedEventName(record) && (
                  <p className="mt-2 text-sm text-ink-soft">
                    <span className="font-bold text-ink">Evento:</span>{" "}
                    {linkedEventName(record)}
                  </p>
                )}
                <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-border pt-4 text-xs leading-relaxed">
                  <div>
                    <dt className="font-bold uppercase tracking-wider text-ink-soft">
                      Entrada
                    </dt>
                    <dd className="mt-1 text-ink-soft">
                      {dateFormatter.format(new Date(record.entryAtUtc))}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-bold uppercase tracking-wider text-ink-soft">
                      Permanência
                    </dt>
                    <dd className="mt-1 text-ink-soft">
                      {stayDuration(record)}
                    </dd>
                  </div>
                </dl>
                <ExceptionalClosureDetails record={record} />
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <Button
                    aria-label={`Ver detalhes do registro ${record.plate} de ${record.driverName}`}
                    className="history-record-card-action w-full"
                    onClick={(event) => onDetails(record, event.currentTarget)}
                    type="button"
                    variant="secondary"
                  >
                    <Icon aria-hidden="true" name="search" size={16} />
                    Ver detalhes
                  </Button>
                  {onCorrect && (
                    <Button
                      aria-label={`Solicitar correção do registro ${record.plate} de ${record.driverName}`}
                      className="history-record-card-action w-full"
                      onClick={(event) =>
                        onCorrect(record, event.currentTarget)
                      }
                      type="button"
                      variant="secondary"
                    >
                      <Icon aria-hidden="true" name="wrench" size={16} />
                      Solicitar correção
                    </Button>
                  )}
                </div>
              </article>
            ))}
          </div>

          <div className="history-table-shell hidden overflow-x-auto 2xl:block">
            <table className="w-full min-w-[72rem] border-collapse text-left text-sm">
              <caption className="sr-only">
                Histórico de acessos retornado pela API
              </caption>
              <thead>
                <tr className="history-table-heading border-b border-border bg-surface-subtle text-[0.68rem] uppercase tracking-[0.12em] text-text-muted">
                  <th className="px-3 py-3" scope="col">
                    Data e veículo
                  </th>
                  <th className="px-3 py-3" scope="col">
                    Condutor
                  </th>
                  <th className="px-3 py-3" scope="col">
                    Objetivo
                  </th>
                  <th className="px-3 py-3" scope="col">
                    Permanência
                  </th>
                  <th className="px-3 py-3" scope="col">
                    Situação
                  </th>
                  <th className="px-4 py-3 text-right" scope="col">
                    Ações
                  </th>
                </tr>
              </thead>
              <tbody>
                {records.map((record) => (
                  <tr
                    className="history-table-row border-b border-border/45 align-middle last:border-0 hover:bg-surface-subtle"
                    key={record.id}
                  >
                    <td className="px-3 py-4">
                      <div className="flex items-start gap-2.5">
                        <VehicleTypeIndicator
                          iconSize={19}
                          showLabel={false}
                          vehicleType={record.vehicleType}
                        />
                        <div>
                          <strong className="block text-ink">
                            {record.plate}
                          </strong>
                          <span className="mt-1 block whitespace-nowrap text-xs text-ink-soft">
                            {dateFormatter.format(new Date(record.entryAtUtc))}
                          </span>
                          <span className="mt-1 block text-[0.68rem] font-bold uppercase tracking-wider text-brand-dark">
                            {getAccessCategoryLabel(record.categoryName)}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-4 text-ink-soft">
                      {record.driverName}
                    </td>
                    <td className="px-3 py-4 text-ink-soft">
                      {record.objective}
                      {linkedEventName(record) && (
                        <span className="mt-2 block text-xs text-ink-soft">
                          <strong className="text-ink">Evento:</strong>{" "}
                          {linkedEventName(record)}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-4 text-ink-soft">
                      {stayDuration(record)}
                      {record.exitAtUtc && !isExceptionalClosure(record) && (
                        <span className="mt-1 block whitespace-nowrap text-xs text-ink-soft">
                          Saída{" "}
                          {dateFormatter.format(new Date(record.exitAtUtc))}
                        </span>
                      )}
                      <ExceptionalClosureDetails record={record} />
                    </td>
                    <td className="px-3 py-4">
                      <StatusBadge {...closureStatus(record)} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex min-w-[10.5rem] flex-col items-stretch gap-2">
                        <Button
                          aria-label={`Ver detalhes do registro ${record.plate} de ${record.driverName}`}
                          className="history-action-button whitespace-nowrap text-xs"
                          onClick={(event) =>
                            onDetails(record, event.currentTarget)
                          }
                          type="button"
                          variant="secondary"
                        >
                          <Icon aria-hidden="true" name="search" size={15} />
                          Ver detalhes
                        </Button>
                        {onCorrect && (
                          <Button
                            aria-label={`Solicitar correção do registro ${record.plate} de ${record.driverName}`}
                            className="history-action-button whitespace-nowrap text-xs"
                            onClick={(event) =>
                              onCorrect(record, event.currentTarget)
                            }
                            type="button"
                            variant="secondary"
                          >
                            <Icon aria-hidden="true" name="wrench" size={15} />
                            Solicitar correção
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
        <p aria-live="polite" className="font-bold text-ink">
          {result?.totalCount ?? 0} registro(s)
        </p>
        <p className="text-xs text-ink-soft">
          Página {result?.page ?? 1} de {Math.max(1, result?.totalPages ?? 1)}
        </p>
      </div>

      {pageNumbers.length > 0 && result && (
        <nav
          aria-label="Paginação do histórico"
          className="mt-6 flex flex-wrap justify-center gap-2"
        >
          <Button
            disabled={result.page <= 1}
            onClick={() => onPageChange(result.page - 1)}
            type="button"
            variant="secondary"
          >
            Anterior
          </Button>
          {pageNumbers.map((page) => (
            <Button
              aria-current={result.page === page ? "page" : undefined}
              className="min-w-12"
              key={page}
              onClick={() => onPageChange(page)}
              type="button"
              variant={result.page === page ? "primary" : "secondary"}
            >
              {page}
            </Button>
          ))}
          <Button
            disabled={result.page >= result.totalPages}
            onClick={() => onPageChange(result.page + 1)}
            type="button"
            variant="secondary"
          >
            Próxima
          </Button>
        </nav>
      )}
    </div>
  );
}
