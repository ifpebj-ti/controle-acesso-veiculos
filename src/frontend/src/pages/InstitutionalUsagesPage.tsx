import { AccessDeniedState } from "../components/ui/AccessDeniedState";
import { ActionFeedback } from "../components/ui/ActionFeedback";
import { ContentState } from "../components/ui/ContentState";
import { Icon } from "../components/ui/Icon";
import { PageHeader } from "../components/ui/PageHeader";
import { useAuthenticatedSession } from "../features/authentication";
import {
  InstitutionalDepartureForm,
  InstitutionalUsageHistory,
  OpenInstitutionalUsages,
  useInstitutionalUsageCatalogs,
  useInstitutionalUsageHistory,
  useInstitutionalUsageOperations,
} from "../features/institutional-usages";
import { FleetDailyIndicators } from "../features/institutional-usages/components/FleetDailyIndicators";
import { profileHasCapability } from "../routes/routeMetadata";

export function InstitutionalUsagesPage() {
  const { user } = useAuthenticatedSession();
  const canOperate = profileHasCapability(
    user.profileName,
    "operate-institutional-fleet",
  );
  const canReview = profileHasCapability(
    user.profileName,
    "review-institutional-fleet",
  );
  const catalogs = useInstitutionalUsageCatalogs();
  const history = useInstitutionalUsageHistory(canReview);
  const operations = useInstitutionalUsageOperations(
    canOperate,
    history.refresh,
  );

  if (
    catalogs.status === "denied" ||
    operations.status === "denied" ||
    history.status === "denied"
  ) {
    return (
      <AccessDeniedState
        message={
          catalogs.errorMessage ??
          operations.errorMessage ??
          history.errorMessage ??
          undefined
        }
      />
    );
  }

  return (
    <div>
      <PageHeader
        icon="van"
        action={
          canOperate ? (
            <button
              className={`ui-button ${operations.departureOpen ? "ui-button--secondary" : "ui-button--primary"}`}
              disabled={
                catalogs.status !== "ready" || operations.pendingAction !== null
              }
              onClick={operations.openDeparture}
              type="button"
            >
              <Icon name="plus" size={18} /> Registrar saída
            </button>
          ) : undefined
        }
        description={
          canOperate && canReview
            ? "Registre saídas e retornos da frota e consulte o histórico institucional."
            : canOperate
              ? "Registre saídas e retornos usando veículos e motoristas previamente autorizados."
              : "Consulte o histórico da frota sem executar movimentações operacionais."
        }
        title="Utilizações da frota"
      />

      {catalogs.status === "error" && catalogs.errorMessage && (
        <div
          className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning-border bg-warning-surface p-4 text-sm text-warning-text"
          role="alert"
        >
          <p>
            Os catálogos de veículos e motoristas estão indisponíveis. A
            consulta já carregada permanece independente.{" "}
            {catalogs.errorMessage}
          </p>
          <button
            className="ui-button ui-button--secondary"
            onClick={() => void catalogs.load()}
            type="button"
          >
            Recarregar catálogos
          </button>
        </div>
      )}

      {operations.notice && (
        <ActionFeedback
          className="mt-6"
          floating
          focusOnChange
          message={operations.notice}
          onDismiss={() => operations.setNotice(null)}
          tone="success"
        />
      )}

      {operations.status === "error" && operations.errorMessage && (
        <ContentState
          action={
            <button
              className="ui-button ui-button--secondary"
              onClick={() => void operations.load()}
              type="button"
            >
              Tentar novamente
            </button>
          }
          className="mt-6"
          title={operations.errorMessage}
          variant="error"
        />
      )}

      {canOperate && operations.departureOpen && (
        <InstitutionalDepartureForm
          busy={operations.pendingAction !== null}
          drivers={catalogs.drivers}
          formError={operations.formError}
          onCancel={operations.closeDeparture}
          onSubmit={operations.saveDeparture}
          openUsages={operations.usages}
          serverErrors={operations.serverErrors}
          vehicles={catalogs.vehicles}
        />
      )}

      {(canOperate || canReview) && (
        <FleetDailyIndicators
          key={`${user.id}:${user.profileName}`}
          movementRevision={operations.movementRevision}
        />
      )}

      {canOperate && (
        <OpenInstitutionalUsages
          formError={operations.formError}
          onCloseReturn={operations.closeReturn}
          onOpenReturn={operations.openReturn}
          onReturn={operations.saveReturn}
          pendingAction={operations.pendingAction}
          returningUsage={operations.returningUsage}
          serverErrors={operations.serverErrors}
          status={operations.status}
          usages={operations.usages}
          vehicles={catalogs.vehicles}
        />
      )}

      {canReview && (
        <InstitutionalUsageHistory
          catalogsReady={catalogs.status === "ready"}
          draft={history.draft}
          drivers={catalogs.drivers}
          errorMessage={history.errorMessage}
          onApply={history.applyFilters}
          onChange={history.setDraft}
          onClear={history.clearFilters}
          onPageChange={history.goToPage}
          onRetry={history.retry}
          page={history.page}
          periodError={history.filterError}
          serverErrors={history.serverFilterErrors}
          status={history.status}
          vehicles={catalogs.vehicles}
        />
      )}
    </div>
  );
}
