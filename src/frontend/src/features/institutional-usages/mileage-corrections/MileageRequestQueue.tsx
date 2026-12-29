import { useEffect, useState } from "react";

import {
  correctionStatuses,
  type CorrectionStatus,
} from "../../access-corrections/schemas";
import { correctionReadError } from "../../access-corrections/useCorrectionSubmission";
import { ActionFeedback } from "../../../components/ui/ActionFeedback";
import { Button } from "../../../components/ui/Button";
import { SelectField } from "../../../components/ui/SelectField";
import type { InstitutionalVehicleUsage } from "../types";
import { formatKilometres, vehicleName } from "./mileageFormat";
import {
  isOutdated,
  type MileageCorrection,
  type MileageCorrectionPage,
} from "./schemas";
import { searchMileageCorrections } from "./service";
import type { MileageIntent } from "./useMileageCorrections";

const toggleId = "mileage-queue-toggle";

function change(request: MileageCorrection) {
  const { original, proposed } = request;
  return [
    original.departureMileage !== proposed.departureMileage &&
      `Saída: ${formatKilometres(original.departureMileage)} → ${formatKilometres(proposed.departureMileage)}`,
    original.returnMileage !== proposed.returnMileage &&
      `Retorno: ${formatKilometres(original.returnMileage)} → ${formatKilometres(proposed.returnMileage)}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

interface MileageRequestQueueProps {
  canReview: boolean;
  /** Sees the requests of everyone, which includes who only consults. */
  canViewAll: boolean;
  intents: Readonly<Record<number, MileageIntent>>;
  onOpen: (request: MileageCorrection, trigger: HTMLElement) => void;
  onResume: (usage: InstitutionalVehicleUsage, trigger: HTMLElement) => void;
  /** Asks again for what is pending, and for the open list. */
  onRetryPending: () => void;
  onShowUnderReview: () => void;
  pending: MileageCorrection[];
  pendingStatus: "loading" | "ready" | "error";
  /** Changes whenever a request may have changed. */
  revision: number;
  /** The person came from a link to what is pending. */
  startOpen?: boolean;
  /** Trips returned with a disputed departure, when known. */
  underReview?: number;
  userId: number;
}

export function MileageRequestQueue({
  canReview,
  canViewAll,
  intents,
  onOpen,
  onResume,
  onRetryPending,
  onShowUnderReview,
  pending,
  pendingStatus,
  revision,
  startOpen = false,
  underReview = 0,
  userId,
}: MileageRequestQueueProps) {
  const [open, setOpen] = useState(startOpen);
  // A supervisor looks for what awaits a decision; a requester, for the answer.
  const [status, setStatus] = useState<CorrectionStatus | "">(
    canViewAll ? "Pendente" : "",
  );
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const key = `${status}:${page}:${revision}:${attempt}`;
  const [completed, setCompleted] = useState<{
    error?: string;
    key: string;
    result?: MileageCorrectionPage;
  }>();
  const current = completed?.key === key ? completed : undefined;

  useEffect(() => {
    if (!open) return;
    let active = true;
    void searchMileageCorrections(status, page).then(
      (result) => {
        if (!active) return;
        const last = Math.max(1, result.totalPages);
        // Deciding the only request of the last page leaves that page empty.
        if (page > last) setPage(last);
        else setCompleted({ key, result });
      },
      (error: unknown) => {
        if (active) setCompleted({ error: correctionReadError(error), key });
      },
    );
    return () => {
      active = false;
    };
  }, [key, open, page, status]);

  const pendingFailed = pendingStatus === "error";

  const waiting = pending.filter(
    (request) => !canReview || request.requestedByUserId !== userId,
  ).length;
  const unconfirmed = Object.values(intents).filter(
    ({ phase }) => phase === "sending" || phase === "uncertain",
  );
  const summary =
    pendingStatus === "loading"
      ? "Consultando pedidos…"
      : pendingFailed
        ? "Não foi possível verificar os pedidos em análise."
        : waiting === 0
          ? canReview
            ? "Nenhum pedido aguarda sua decisão."
            : canViewAll
              ? "Nenhum pedido aguarda o Setor de Transporte."
              : "Você não tem pedidos em análise."
          : canReview
            ? `${waiting} ${waiting === 1 ? "pedido aguarda" : "pedidos aguardam"} sua decisão.`
            : canViewAll
              ? `${waiting} ${waiting === 1 ? "pedido aguarda" : "pedidos aguardam"} o Setor de Transporte.`
              : `${waiting} ${waiting === 1 ? "pedido seu está" : "pedidos seus estão"} em análise.`;

  return (
    <section
      aria-labelledby="mileage-queue-title"
      className="mt-7 rounded-xl border border-line bg-surface px-4 py-3 sm:px-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="text-lg font-bold text-text" id="mileage-queue-title">
            Correções de quilometragem
          </h2>
          <p
            className={
              waiting > 0 && canReview
                ? "font-semibold text-text"
                : "text-sm text-text-muted"
            }
            role="status"
          >
            {summary}
          </p>
        </div>
        {/* The open list has its own button, which asks for both. */}
        {pendingFailed && !(open && current?.error) && (
          <Button
            onClick={() => {
              // This button leaves the screen while it asks.
              document.getElementById(toggleId)?.focus();
              onRetryPending();
            }}
            variant="secondary"
          >
            Tentar de novo
          </Button>
        )}
        <Button
          aria-controls="mileage-queue-results"
          aria-expanded={open}
          id={toggleId}
          onClick={() => setOpen(!open)}
          variant="secondary"
        >
          {open ? "Recolher pedidos" : "Ver pedidos"}
        </Button>
      </div>
      {underReview > 0 && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-line pt-3">
          <p className="min-w-0 flex-1 basis-64 font-semibold text-text">
            {underReview}{" "}
            {underReview === 1
              ? "viagem com quilometragem em revisão."
              : "viagens com quilometragem em revisão."}
          </p>
          <Button onClick={onShowUnderReview} variant="secondary">
            Ver viagens
          </Button>
        </div>
      )}
      {unconfirmed.map(({ usage }) => (
        <div
          className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning-border bg-warning-surface p-3 text-warning-text"
          key={usage.id}
        >
          <span>Envio sem confirmação: {vehicleName(usage)}</span>
          <Button
            onClick={(event) => onResume(usage, event.currentTarget)}
            variant="secondary"
          >
            Conferir envio
          </Button>
        </div>
      ))}
      {open && (
        <div
          aria-busy={!current}
          className="mt-4 border-t border-line pt-4"
          id="mileage-queue-results"
        >
          <div className="sm:max-w-xs">
            <label className="field-label" htmlFor="mileage-queue-status">
              Situação do pedido
            </label>
            <SelectField
              className="mt-2"
              id="mileage-queue-status"
              onValueChange={(value) => {
                setStatus(value as CorrectionStatus | "");
                setPage(1);
              }}
              options={[
                { label: "Todas", value: "" },
                ...correctionStatuses.map((value) => ({ label: value, value })),
              ]}
              value={status}
            />
          </div>
          {!current && (
            <p className="mt-4 text-text" role="status">
              Consultando pedidos…
            </p>
          )}
          {current?.error && (
            <div className="mt-4 grid justify-items-start gap-3">
              <ActionFeedback message={current.error} tone="error" />
              <Button
                onClick={() =>
                  pendingFailed
                    ? onRetryPending()
                    : setAttempt((value) => value + 1)
                }
                variant="secondary"
              >
                Tentar de novo
              </Button>
            </div>
          )}
          {current?.result && (
            <>
              {current.result.items.length === 0 ? (
                <p className="my-4 text-text" role="status">
                  Nenhum pedido nesta situação.
                </p>
              ) : (
                <ul className="mt-4 divide-y divide-line">
                  {current.result.items.map((request) => (
                    <li
                      className="flex flex-wrap items-center justify-between gap-3 py-4 text-text"
                      key={request.id}
                    >
                      <div className="min-w-0 flex-1 basis-64 [overflow-wrap:anywhere]">
                        <p className="font-bold">
                          {vehicleName(request)} · {request.driverName}
                        </p>
                        <p className="tabular-nums">{change(request)}</p>
                        <p className="text-sm text-text-muted">
                          {request.status}
                          {canReview &&
                            request.requestedByUserId === userId &&
                            " · pedido por você, outra pessoa decide"}
                        </p>
                        {isOutdated(request) && (
                          <p className="font-semibold text-warning-text">
                            A viagem mudou depois do pedido. Só pode ser
                            rejeitado.
                          </p>
                        )}
                      </div>
                      <Button
                        aria-label={`Ver pedido #${request.id}`}
                        onClick={(event) =>
                          onOpen(request, event.currentTarget)
                        }
                        variant="secondary"
                      >
                        Ver pedido
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              {current.result.totalPages > 1 && (
                <nav
                  aria-label="Páginas dos pedidos de quilometragem"
                  className="flex flex-wrap items-center gap-3 border-t border-line pt-4"
                >
                  <Button
                    disabled={page <= 1}
                    onClick={() => setPage(page - 1)}
                    variant="secondary"
                  >
                    Pedidos anteriores
                  </Button>
                  <span className="text-sm text-text-muted">
                    Página {page} de {current.result.totalPages}
                  </span>
                  <Button
                    disabled={page >= current.result.totalPages}
                    onClick={() => setPage(page + 1)}
                    variant="secondary"
                  >
                    Próximos pedidos
                  </Button>
                </nav>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}
