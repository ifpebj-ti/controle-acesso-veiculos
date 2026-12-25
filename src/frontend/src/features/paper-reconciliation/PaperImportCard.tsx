import type { ComponentProps, ReactNode } from "react";

import { Card } from "../../components/ui/Card";
import { StatusBadge } from "../../components/ui/StatusBadge";
import type { PaperImport, PaperReviewStatus } from "./paperImportService";
import { formatPaperDateTime } from "./paperTime";

const tones: Record<
  PaperReviewStatus,
  ComponentProps<typeof StatusBadge>["tone"]
> = { Conferida: "success", Pendente: "warning", Recusada: "danger" };

function person(id: number, userId: number) {
  return id === userId ? "você" : `usuário nº ${id}`;
}

/** One typed line. The times of the sheet never mix with the typing time. */
export function PaperImportCard({
  children,
  comparing,
  item,
  sheet,
  userId,
}: {
  /** What this person can do with the line now. */
  children?: ReactNode;
  /** Shows every fact at once, to be read next to the sheet. */
  comparing: boolean;
  item: PaperImport;
  sheet: string | null;
  userId: number;
}) {
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <h2 className="min-w-0 break-words text-lg font-bold">
          {item.driverName}, {item.plate || "sem placa"}
        </h2>
        <StatusBadge
          label={`${item.reviewStatus} · Linha ${item.lineNumber}`}
          tone={tones[item.reviewStatus]}
        />
      </div>
      <div className="mt-3 grid gap-x-6 gap-y-1 sm:grid-cols-2">
        <p>Entrada observada: {formatPaperDateTime(item.observedEntryAtUtc)}</p>
        <p>
          Saída observada:{" "}
          {item.observedExitAtUtc
            ? formatPaperDateTime(item.observedExitAtUtc)
            : "Não anotada"}
        </p>
        {sheet && <p className="sm:col-span-2">Papel: {sheet}</p>}
      </div>
      <details className="mt-3 break-words" open={comparing}>
        <summary className="cursor-pointer font-semibold">
          Detalhes da transcrição
        </summary>
        <div className="mt-1 text-sm text-text-muted">
          <p>Autor na folha: {item.paperAuthorReference}</p>
          <p>
            Digitada em: {formatPaperDateTime(item.importedAtUtc)}, por{" "}
            {person(item.importedById, userId)}
          </p>
          <p>Justificativa: {item.justification}</p>
        </div>
      </details>
      {item.reviewedAtUtc && (
        <div className="mt-3 break-words border-t border-line pt-3 text-sm">
          <p>
            Decisão em: {formatPaperDateTime(item.reviewedAtUtc)}
            {item.reviewedById && `, por ${person(item.reviewedById, userId)}`}
          </p>
          {item.reviewReason && <p>Motivo da decisão: {item.reviewReason}</p>}
        </div>
      )}
      {children}
    </Card>
  );
}
