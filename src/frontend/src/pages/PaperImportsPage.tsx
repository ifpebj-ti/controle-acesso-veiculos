import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { ActionFeedback } from "../components/ui/ActionFeedback";
import { Button } from "../components/ui/Button";
import { ContentState } from "../components/ui/ContentState";
import { PageHeader } from "../components/ui/PageHeader";
import { useAuthenticatedSession } from "../features/authentication";
import {
  paperReviewStatuses,
  searchPaperImports,
  type PaperImport,
  type PaperImportPage,
  type PaperReviewStatus,
} from "../features/paper-reconciliation/paperImportService";
import { PaperImportCard } from "../features/paper-reconciliation/PaperImportCard";
import { PaperIncidentsSection } from "../features/paper-reconciliation/PaperIncidentsSection";
import type { PaperReceipt } from "../features/paper-reconciliation/paperReconciliationService";
import { describePeriod } from "../features/paper-reconciliation/paperTime";
import { PaperReview } from "../features/paper-reconciliation/PaperReviewForm";
import {
  describePaperReadError,
  usePaperIncidents,
} from "../features/paper-reconciliation/usePaperIncidents";
import {
  canProfileAccessRoute,
  profileHasCapability,
} from "../routes/routeMetadata";

const filterClass =
  "mt-2 block min-h-11 w-full min-w-0 rounded-xl border border-border bg-surface px-3 text-text";

type Result = { data: PaperImportPage } | { message: string };

export function PaperImportsPage() {
  const { user } = useAuthenticatedSession();
  return <PaperImports key={`${user.id}:${user.profileName}`} />;
}

function PaperImports() {
  const { user } = useAuthenticatedSession();
  const manager = profileHasCapability(
    user.profileName,
    "manage-paper-records",
  );
  const canCorrectType = profileHasCapability(
    user.profileName,
    "manage-institutional-catalogs",
  );
  const canType = canProfileAccessRoute(
    user.profileName,
    "/contingencia/transcricoes/nova",
  );
  const canViewAll = profileHasCapability(
    user.profileName,
    "view-supervision-records",
  );
  // The whole queue starts with what is waiting for a decision.
  const [status, setStatus] = useState<PaperReviewStatus | undefined>(
    canViewAll ? "Pendente" : undefined,
  );
  const [incidentId, setIncidentId] = useState<string>();
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [decided, setDecided] = useState<string | null>(null);
  const incidents = usePaperIncidents();

  useEffect(() => {
    const controller = new AbortController();
    void searchPaperImports(
      page,
      { incidentId, status },
      controller.signal,
    ).then(
      (data) => {
        if (controller.signal.aborted) return;
        // The last line of a page may have left it with the decision.
        if (data.items.length === 0 && data.totalCount > 0 && page > 1)
          setPage(Math.ceil(data.totalCount / data.pageSize));
        else setResult({ data });
      },
      (error: unknown) => {
        if (!controller.signal.aborted)
          setResult({
            message: describePaperReadError(
              error,
              "A consulta de registros em papel está indisponível nesta versão.",
            ),
          });
      },
    );
    return () => controller.abort();
  }, [page, status, incidentId, attempt]);

  function changePage(nextPage: number) {
    setResult(null);
    setDecided(null);
    setPage(nextPage);
  }

  function filter(apply: () => void) {
    changePage(1);
    apply();
  }

  function refresh() {
    setDecided(null);
    setAttempt((current) => current + 1);
  }

  function finishDecision(item: PaperImport, receipt: PaperReceipt) {
    // Shown from the receipt at once. The list is read again right after.
    setResult((current) =>
      current && "data" in current
        ? {
            data: {
              ...current.data,
              items: current.data.items.map((line) =>
                line.accessRecordId === receipt.accessRecordId
                  ? { ...line, reviewStatus: receipt.reviewStatus }
                  : line,
              ),
            },
          }
        : current,
    );
    refresh();
    setDecided(
      receipt.reviewStatus === "Conferida"
        ? `Linha ${item.lineNumber}, ${item.driverName}: conferida.`
        : `Linha ${item.lineNumber}, ${item.driverName}: recusada. O registro continua no sistema.`,
    );
  }

  const sheets =
    incidents.result.status === "ready" ? incidents.result.incidents : [];

  return (
    <div className="space-y-6">
      <PageHeader
        icon="clipboard"
        title="Registros em papel"
        description={
          manager
            ? "Compare cada linha com a folha e diga se confere."
            : canViewAll
              ? "Consulta. A portaria digita as linhas e o Setor de Transporte confere."
              : "Linhas que você copiou da folha e a situação da conferência."
        }
        action={
          canType ? (
            <Link
              className={`ui-button ${manager ? "ui-button--secondary" : "ui-button--primary"}`}
              to="/contingencia/transcricoes/nova"
            >
              Digitar folha
            </Link>
          ) : undefined
        }
      />

      {canViewAll && (
        <PaperIncidentsSection
          canManage={manager}
          onRegistered={incidents.add}
          onRetry={incidents.reload}
          result={incidents.result}
          userId={user.id}
        />
      )}

      <div className="grid gap-4 sm:max-w-2xl sm:grid-cols-2">
        <label className="block min-w-0 font-semibold">
          Folha
          <select
            className={filterClass}
            onChange={({ currentTarget }) => {
              const next = currentTarget.value || undefined;
              filter(() => setIncidentId(next));
            }}
            value={incidentId ?? ""}
          >
            <option value="">Todas</option>
            {sheets.map((sheet) => (
              <option key={sheet.incidentId} value={sheet.incidentId}>
                {sheet.paperReference} · {describePeriod(sheet)}
              </option>
            ))}
          </select>
        </label>
        <label className="block min-w-0 font-semibold">
          Situação da conferência
          <select
            className={filterClass}
            onChange={({ currentTarget }) => {
              const next = paperReviewStatuses.find(
                (item) => item === currentTarget.value,
              );
              if (next !== status) filter(() => setStatus(next));
            }}
            value={status ?? ""}
          >
            <option value="">Todas</option>
            {paperReviewStatuses.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
      </div>

      <ActionFeedback focusOnChange message={decided} tone="success" />

      {!result ? (
        <ContentState title="Buscando os registros" variant="loading" />
      ) : "message" in result ? (
        <ContentState
          title={result.message}
          variant="error"
          action={
            <Button
              variant="secondary"
              onClick={() => {
                setResult(null);
                refresh();
              }}
            >
              Tentar novamente
            </Button>
          }
        />
      ) : (
        <>
          {result.data.items.length === 0 ? (
            <ContentState
              title={
                status === "Pendente"
                  ? "Nada aguardando conferência"
                  : "Nenhum registro em papel aqui"
              }
              variant="empty"
            />
          ) : (
            <ul className="space-y-3" aria-label="Registros encontrados">
              {result.data.items.map((item) => {
                const pending = item.reviewStatus === "Pendente";
                const own = item.importedById === user.id;
                return (
                  <li key={item.accessRecordId}>
                    <PaperImportCard
                      canCorrectType={canCorrectType}
                      comparing={manager && pending && !own}
                      item={item}
                      userId={user.id}
                    >
                      {manager &&
                        pending &&
                        (own ? (
                          <p className="mt-4 text-sm font-semibold">
                            Você digitou esta linha. Outra pessoa precisa
                            conferir.
                          </p>
                        ) : (
                          <PaperReview
                            item={item}
                            onDecided={(receipt) =>
                              finishDecision(item, receipt)
                            }
                            onOutdated={refresh}
                            userId={user.id}
                          />
                        ))}
                    </PaperImportCard>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="secondary"
              disabled={page === 1}
              onClick={() => changePage(page - 1)}
            >
              Anterior
            </Button>
            <p role="status">
              Página {page} · {result.data.totalCount}{" "}
              {result.data.totalCount === 1 ? "registro" : "registros"}
            </p>
            <Button
              variant="secondary"
              disabled={
                page === 100_000 ||
                page * result.data.pageSize >= result.data.totalCount
              }
              onClick={() => changePage(page + 1)}
            >
              Próxima
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
