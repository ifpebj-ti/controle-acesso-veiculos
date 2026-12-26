import { useEffect, useState } from "react";

import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { ContentState } from "../components/ui/ContentState";
import { PageHeader } from "../components/ui/PageHeader";
import { useAuthenticatedSession } from "../features/authentication";
import {
  PaperImportContractError,
  paperReviewStatuses,
  searchPaperImports,
  type PaperImportPage,
  type PaperReviewStatus,
} from "../features/paper-reconciliation/paperImportService";
import { describeApiError } from "../services/api-errors";

const dateTime = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Recife",
});

type Result = { data: PaperImportPage } | { message: string };

export function PaperImportsPage() {
  const { user } = useAuthenticatedSession();
  return <PaperImports key={`${user.id}:${user.profileName}`} />;
}

function PaperImports() {
  const [status, setStatus] = useState<PaperReviewStatus | undefined>();
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void searchPaperImports(page, status, controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setResult({ data });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        const description = describeApiError(error);
        const unavailable =
          error instanceof PaperImportContractError ||
          description.status === 404;
        setResult({
          message: unavailable
            ? "A consulta de transcrições está indisponível nesta versão."
            : description.message,
        });
      },
    );
    return () => controller.abort();
  }, [page, status, attempt]);

  function changePage(nextPage: number) {
    setResult(null);
    setPage(nextPage);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        icon="clipboard"
        title="Transcrições de contingência"
        description="Consulte os horários anotados na folha e a situação da conferência."
      />

      <label className="block max-w-xs font-semibold">
        Situação da conferência
        <select
          className="mt-2 block min-h-11 w-full rounded-xl border border-border bg-surface px-3 text-text"
          onChange={({ currentTarget }) => {
            const next = paperReviewStatuses.find(
              (item) => item === currentTarget.value,
            );
            if (next === status) return;
            setResult(null);
            setStatus(next);
            setPage(1);
          }}
          value={status ?? ""}
        >
          <option value="">Todas</option>
          {paperReviewStatuses.map((item) => (
            <option key={item}>{item}</option>
          ))}
        </select>
      </label>

      {!result ? (
        <ContentState title="Carregando transcrições" variant="loading" />
      ) : "message" in result ? (
        <ContentState
          title={result.message}
          variant="error"
          action={
            <Button
              variant="secondary"
              onClick={() => {
                setResult(null);
                setAttempt(attempt + 1);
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
              title="Nenhuma transcrição nesta página"
              variant="empty"
            />
          ) : (
            <ul className="space-y-3" aria-label="Transcrições encontradas">
              {result.data.items.map((item) => (
                <li key={item.accessRecordId}>
                  <Card>
                    <h2 className="break-words font-bold">
                      {item.driverName}, {item.plate || "sem placa"}
                    </h2>
                    <p>
                      {item.reviewStatus} · Linha {item.lineNumber}
                    </p>
                    <p>
                      Entrada observada:{" "}
                      {dateTime.format(new Date(item.observedEntryAtUtc))}
                    </p>
                    <p>
                      Saída observada:{" "}
                      {item.observedExitAtUtc
                        ? dateTime.format(new Date(item.observedExitAtUtc))
                        : "Não anotada"}
                    </p>
                    <details className="mt-3 break-words">
                      <summary className="cursor-pointer font-semibold">
                        Detalhes da transcrição
                      </summary>
                      <p>Autor na folha: {item.paperAuthorReference}</p>
                      <p>
                        Digitada em:{" "}
                        {dateTime.format(new Date(item.importedAtUtc))}
                      </p>
                      <p>Justificativa: {item.justification}</p>
                      {item.reviewedAtUtc && (
                        <p>
                          Decisão em:{" "}
                          {dateTime.format(new Date(item.reviewedAtUtc))}
                        </p>
                      )}
                      {item.reviewReason && (
                        <p>Motivo da decisão: {item.reviewReason}</p>
                      )}
                    </details>
                  </Card>
                </li>
              ))}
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
