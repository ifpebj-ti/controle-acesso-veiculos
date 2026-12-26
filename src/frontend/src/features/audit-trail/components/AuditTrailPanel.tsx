import { AccessDeniedState } from "../../../components/ui/AccessDeniedState";
import { ContentState } from "../../../components/ui/ContentState";
import { SectionHeader } from "../../../components/ui/SectionHeader";
import { AuditTrailFilters } from "./AuditTrailFilters";
import { AuditTrailResults } from "./AuditTrailResults";
import { useAuditTrail } from "../hooks/useAuditTrail";

export function AuditTrailPanel({
  allSubjects,
  enabled,
}: {
  /** Accounts and reports are audited too, but only the full trail shows them. */
  allSubjects: boolean;
  enabled: boolean;
}) {
  const audit = useAuditTrail(enabled);

  if (audit.status === "denied") {
    return (
      <div className="mt-7">
        <AccessDeniedState
          message={
            audit.errorMessage ??
            "Seu perfil não possui permissão para consultar a auditoria."
          }
        />
      </div>
    );
  }

  return (
    <section
      aria-busy={audit.status === "loading"}
      aria-labelledby="audit-trail-title"
      className="mt-4"
    >
      <div className="sr-only">
        <SectionHeader
          description="Consulte ações registradas pelo sistema sem alterar ou excluir a autoria histórica."
          title="Trilha de auditoria"
          titleId="audit-trail-title"
        />
      </div>

      <section className="institutional-catalog">
        <AuditTrailFilters
          allSubjects={allSubjects}
          disabled={audit.status === "loading"}
          draft={audit.draft}
          errors={audit.filterErrors}
          onApply={audit.applyFilters}
          onChange={audit.setDraft}
          onClear={audit.clearFilters}
        />
      </section>

      {audit.status === "error" && audit.errorMessage ? (
        <ContentState
          action={
            <button
              className="ui-button ui-button--secondary"
              onClick={audit.retry}
              type="button"
            >
              Tentar novamente
            </button>
          }
          className="mt-4"
          title={audit.errorMessage}
          variant="error"
        />
      ) : (
        <div className="institutional-catalog mt-4">
          <AuditTrailResults
            onPageChange={audit.goToPage}
            page={audit.page}
            status={audit.status}
          />
        </div>
      )}
    </section>
  );
}
