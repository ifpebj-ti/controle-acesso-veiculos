import { ContentState } from "../../../components/ui/ContentState";
import { Button } from "../../../components/ui/Button";
import { Icon } from "../../../components/ui/Icon";
import { PlateBadge } from "../../vehicle-plates/PlateBadge";
import type { AuditEntry, AuditTrailPage } from "../types";
import {
  auditActionLabels,
  auditActor,
  auditEntityLabel,
  auditReportFacts,
  auditSubject,
  describeAuditEntry,
  formatAuditInstant,
  isOwnAccount,
} from "../model/auditPresentation";
import { AuditStateDetails } from "./AuditStateDetails";

const shortDateTimeFormatter = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
});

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
  const { aboutAccount, detailsAreReason, icon, sentence } =
    describeAuditEntry(entry);
  const subject = auditSubject(entry);
  const actor = auditActor(entry);

  return (
    <article
      aria-labelledby={`audit-entry-${entry.id}`}
      className="audit-entry"
      data-audit-action={entry.action.toLocaleLowerCase("pt-BR")}
    >
      <span className="audit-entry__icon">
        <Icon name={icon} size={22} />
      </span>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6">
        <h3
          className="text-lg font-bold leading-snug text-ink"
          id={`audit-entry-${entry.id}`}
        >
          {sentence}
        </h3>
        <time
          className="tabular-nums text-text-muted"
          dateTime={entry.occurredAtUtc}
        >
          {shortDateTimeFormatter.format(new Date(entry.occurredAtUtc))}
        </time>
      </div>
      {subject && (subject.plate || subject.text) && (
        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-semibold text-ink">
          {subject.plate && <PlateBadge plate={subject.plate} />}
          {subject.text && <span>{subject.text}</span>}
        </p>
      )}
      <p className="audit-entry__actor">
        {[
          aboutAccount ? "Conta de" : isOwnAccount(entry) ? null : actor.prefix,
          actor.name,
          actor.profile && `(${actor.profile})`,
        ]
          .filter(Boolean)
          .join(" ")}
      </p>
      <details className="audit-entry__details">
        <summary>
          Detalhes
          <span className="sr-only">
            {" de "}
            {[sentence, subject?.plate, subject?.text]
              .filter(Boolean)
              .join(", ")}
          </span>
        </summary>
        <dl className="audit-entry__facts">
          <div>
            <dt>Horário completo</dt>
            <dd>{formatAuditInstant(entry.occurredAtUtc)}</dd>
          </div>
          <div>
            <dt>Quem</dt>
            <dd>
              {actor.id}
              {entry.actorName && (
                <span className="font-normal"> (nome e perfil de hoje)</span>
              )}
            </dd>
          </div>
          <div>
            <dt>Registro</dt>
            <dd>
              {auditEntityLabel(entry.entity)} #{entry.recordId}
            </dd>
          </div>
          <div>
            <dt>Entidade e ação</dt>
            <dd>
              {entry.entity}, {auditActionLabels[entry.action]}
            </dd>
          </div>
          <div>
            <dt>Evento de auditoria</dt>
            <dd>#{entry.id}</dd>
          </div>
          {/* The stored text of a report repeats the consulted period. */}
          {entry.report
            ? auditReportFacts(entry).map(({ label, value }) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))
            : entry.details !== null &&
              entry.entity !== "AdministrativeReport" && (
                <div>
                  <dt>
                    {detailsAreReason ? "Justificativa" : "Descrição original"}
                  </dt>
                  <dd className="whitespace-pre-wrap">{entry.details}</dd>
                </div>
              )}
        </dl>
        <AuditStateDetails entry={entry} />
      </details>
    </article>
  );
}
