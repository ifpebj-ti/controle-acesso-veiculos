import { getAccessCategoryLabel } from "../model/accessCategories";
import { useMemo } from "react";

import { Button } from "../../../components/ui/Button";
import { ContentState } from "../../../components/ui/ContentState";
import { PlateBadge } from "../../vehicle-plates/PlateBadge";
import { Icon } from "../../../components/ui/Icon";
import { StatusBadge } from "../../../components/ui/StatusBadge";
import { formatCampusDateTime } from "../../../lib/campusTime";
import type { AccessHistoryRequestStatus } from "../hooks/useAccessHistory";
import {
  exceptionalClosureReasonLabels,
  exceptionalClosureReasons,
} from "../model/exceptionalClosure";
import type { AccessRecord, PagedAccessRecords } from "../types";
import { PaperReviewStatusBadge } from "./PaperReviewStatusBadge";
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
          ? `Saída observada: ${formatCampusDateTime(record.exitAtUtc)}`
          : "Saída observada: horário desconhecido"}
      </p>
      {record.regularizedAtUtc && (
        <p>Regularizado em: {formatCampusDateTime(record.regularizedAtUtc)}</p>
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
      <div className="mt-5">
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
      <div className="mt-5" aria-busy="true">
        <ContentState title="Carregando histórico…" variant="loading" />
      </div>
    );
  }

  return (
    <div className="mt-5">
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
                className="history-record-card border border-line"
                key={record.id}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <VehicleTypeIndicator
                      iconSize={40}
                      showLabel={false}
                      vehicleType={record.vehicleType}
                    />
                    <div className="min-w-0 [overflow-wrap:anywhere]">
                      <PlateBadge plate={record.plate} />
                      <span className="mt-1 block text-sm text-text-muted">
                        {getAccessCategoryLabel(record.categoryName)} • #
                        {record.id}
                      </span>
                    </div>
                  </div>
                  <StatusBadge {...closureStatus(record)} />
                </div>
                <p className="mt-3 text-lg font-bold leading-snug text-text [overflow-wrap:anywhere]">
                  {record.driverName}
                </p>
                <PaperReviewStatusBadge status={record.paperReviewStatus} />
                <p className="mt-0.5 text-base text-text-muted [overflow-wrap:anywhere]">
                  {record.objective}
                </p>
                {linkedEventName(record) && (
                  <p className="mt-2 text-sm text-ink-soft">
                    <span className="font-bold text-ink">Evento:</span>{" "}
                    {linkedEventName(record)}
                  </p>
                )}
                <dl className="mt-3 grid grid-cols-2 gap-3 border-t border-line pt-3 text-sm">
                  <div>
                    <dt className="text-text-muted">Entrada</dt>
                    <dd className="font-semibold tabular-nums text-text">
                      {formatCampusDateTime(record.entryAtUtc)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-text-muted">Permanência</dt>
                    <dd className="font-semibold tabular-nums text-text">
                      {stayDuration(record)}
                    </dd>
                  </div>
                </dl>
                <ExceptionalClosureDetails record={record} />
                <div
                  className={`mt-3 grid gap-2 ${onCorrect ? "sm:grid-cols-2" : ""}`}
                >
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
                      className="history-record-card-action w-full border-transparent! bg-transparent! underline underline-offset-4"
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
                <tr className="history-table-heading border-b border-line bg-surface-subtle text-xs text-text-muted">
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
                    className="history-table-row border-b border-line align-middle last:border-0 hover:bg-surface-subtle"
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
                          <PlateBadge plate={record.plate} />
                          <span className="mt-1 block whitespace-nowrap text-xs text-ink-soft">
                            {formatCampusDateTime(record.entryAtUtc)}
                          </span>
                          <span className="mt-1 block text-xs font-bold text-brand-dark">
                            {getAccessCategoryLabel(record.categoryName)}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-4 text-base font-semibold text-text">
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
                    <td className="px-3 py-4 font-semibold tabular-nums text-text">
                      {stayDuration(record)}
                      {record.exitAtUtc && !isExceptionalClosure(record) && (
                        <span className="mt-1 block whitespace-nowrap text-xs text-ink-soft">
                          Saída {formatCampusDateTime(record.exitAtUtc)}
                        </span>
                      )}
                      <ExceptionalClosureDetails record={record} />
                    </td>
                    <td className="px-3 py-4">
                      <StatusBadge {...closureStatus(record)} />
                      <PaperReviewStatusBadge
                        status={record.paperReviewStatus}
                      />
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

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <p aria-live="polite" className="font-bold text-ink">
          {result?.totalCount ?? 0}{" "}
          {result?.totalCount === 1 ? "registro" : "registros"}
        </p>
        <p className="text-sm text-text-muted">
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
