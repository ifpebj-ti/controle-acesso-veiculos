import { ContentState } from "../../../components/ui/ContentState";
import { Button } from "../../../components/ui/Button";
import { Icon, type IconName } from "../../../components/ui/Icon";
import type { AuditEntry, AuditTrailPage } from "../types";
import {
  auditActionLabels,
  auditEntityLabel,
  auditSummary,
} from "../model/auditPresentation";
import { AuditStateDetails } from "./AuditStateDetails";

const dateTimeFormatter = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "medium",
});

const actionIcons: Record<AuditEntry["action"], IconName> = {
  Alteracao: "wrench",
  Consulta: "search",
  Exclusao: "x",
  Inclusao: "plus",
  Login: "user",
  Logout: "log-out",
};

interface AuditTrailResultsProps {
  onPageChange: (page: number) => void;
  page: AuditTrailPage | null;
  status: "idle" | "loading" | "ready" | "error" | "denied";
}

export function AuditTrailResults({
  onPageChange,
  page,
  status,
}: AuditTrailResultsProps) {
  if (status === "loading") {
    return (
      <ContentState
        className="mt-4 "
        title="Carregando eventos de auditoria…"
        variant="loading"
      />
    );
  }
  if (status !== "ready" || !page) return null;

  return (
    <>
      {page.items.length === 0 ? (
        <ContentState
          className="mt-4 "
          description="Ajuste os filtros ou consulte outro período."
          icon="history"
          title="Nenhum evento encontrado"
          variant="empty"
        />
      ) : (
        <ol className="audit-trail">
          {page.items.map((entry) => (
            <li key={entry.id}>
              <AuditEntryCard entry={entry} />
            </li>
          ))}
        </ol>
      )}
      <div className="institutional-catalog__footer flex flex-wrap items-center justify-between gap-3 pt-4">
        <p
          aria-live="polite"
          className="flex items-center gap-2 font-bold text-ink"
        >
          <Icon className="text-primary" name="clipboard" size={19} />
          {page.totalCount} evento(s) encontrado(s)
        </p>
        <p className="text-xs font-semibold text-ink-soft">
          Página {page.page} de {Math.max(page.totalPages, 1)}
        </p>
      </div>
      {page.totalPages > 1 && (
        <nav
          aria-label="Paginação da auditoria"
          className="flex items-center justify-between gap-4 pt-4"
        >
          <Button
            disabled={page.page <= 1}
            onClick={() => onPageChange(page.page - 1)}
            variant="secondary"
          >
            Anterior
          </Button>
          <Button
            disabled={page.page >= page.totalPages}
            onClick={() => onPageChange(page.page + 1)}
            variant="secondary"
          >
            Próxima
          </Button>
        </nav>
      )}
    </>
  );
}

function AuditEntryCard({ entry }: { entry: AuditEntry }) {
  const actor =
    entry.actorType === "System"
      ? "Sistema"
      : entry.actorUserId === null
        ? "Pessoa usuária — ID não informado"
        : `Usuário #${entry.actorUserId}`;
  return (
    <article
      aria-labelledby={`audit-entry-${entry.id}`}
      className="audit-entry"
      data-audit-action={entry.action.toLocaleLowerCase("pt-BR")}
    >
      <span className="audit-entry__icon">
        <Icon name={actionIcons[entry.action]} size={22} />
      </span>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h3
          className="text-xl font-bold leading-snug text-ink"
          id={`audit-entry-${entry.id}`}
        >
          {auditActionLabels[entry.action]}
        </h3>
        <time
          className="font-semibold tabular-nums text-text"
          dateTime={entry.occurredAtUtc}
        >
          {dateTimeFormatter.format(new Date(entry.occurredAtUtc))}
        </time>
      </div>
      <p className="mt-1 text-lg">{auditSummary(entry)}</p>
      <dl className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-text-muted">
        <div className="flex gap-1.5">
          <dt>{auditEntityLabel(entry.entity)}</dt>
          <dd className="font-semibold">registro #{entry.recordId}</dd>
        </div>
        <div className="flex gap-1.5">
          <dt>Por</dt>
          <dd className="font-semibold">{actor}</dd>
        </div>
        <div className="flex gap-1.5">
          <dt>Evento</dt>
          <dd className="font-semibold">#{entry.id}</dd>
        </div>
      </dl>
      <div className="audit-entry__disclosures">
        <details className="audit-entry__disclosure">
          <summary>Detalhes técnicos originais</summary>
          <dl className="grid gap-2">
            <div>
              <dt className="font-semibold">Entidade original</dt>
              <dd>{entry.entity}</dd>
            </div>
            <div>
              <dt className="font-semibold">Descrição original</dt>
              <dd className="whitespace-pre-wrap">
                {entry.details ?? "Não informado"}
              </dd>
            </div>
          </dl>
        </details>
        <AuditStateDetails
          entity={entry.entity}
          label="Estado anterior"
          value={entry.previousState}
        />
        <AuditStateDetails
          entity={entry.entity}
          label="Novo estado"
          value={entry.newState}
        />
      </div>
    </article>
  );
}
