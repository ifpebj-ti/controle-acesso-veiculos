import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";

import { AccessDeniedState } from "../components/ui/AccessDeniedState";
import { ActionFeedback } from "../components/ui/ActionFeedback";
import { ContentState } from "../components/ui/ContentState";
import { Icon } from "../components/ui/Icon";
import { PageHeader } from "../components/ui/PageHeader";
import { useAuthenticatedSession } from "../features/authentication";
import {
  InstitutionalDepartureForm,
  InstitutionalUsageHistory,
  MileageRequestForm,
  MileageRequestQueue,
  MileageRequestReview,
  MileageTripAction,
  OpenInstitutionalUsages,
  useInstitutionalUsageCatalogs,
  useInstitutionalUsageHistory,
  useInstitutionalUsageOperations,
  useMileageCorrections,
  type InstitutionalVehicleUsage,
} from "../features/institutional-usages";
import type { MileageCorrection } from "../features/institutional-usages/mileage-corrections/schemas";
import { FleetDailyIndicators } from "../features/institutional-usages/components/FleetDailyIndicators";
import { asksForPending } from "../features/pending-decisions/showPending";
import { profileHasCapability } from "../routes/routeMetadata";

type MileageDialog = { trigger: HTMLElement } & (
  { request: MileageCorrection } | { usageId: number }
);

const decisionNotices: Record<MileageCorrection["status"], string> = {
  Aprovada: "Correção aprovada. A viagem já mostra a quilometragem corrigida.",
  Cancelada: "Pedido cancelado. A viagem continua como estava.",
  Pendente: "O pedido continua em análise.",
  Rejeitada: "Pedido rejeitado. A viagem continua como estava.",
};

export function InstitutionalUsagesPage() {
  const location = useLocation();
  const { user } = useAuthenticatedSession();
  const canOperate = profileHasCapability(
    user.profileName,
    "operate-institutional-fleet",
  );
  const canReview = profileHasCapability(
    user.profileName,
    "decide-corrections",
  );
  const canViewAll = profileHasCapability(
    user.profileName,
    "view-supervision-records",
  );
  const catalogs = useInstitutionalUsageCatalogs();
  const history = useInstitutionalUsageHistory(canViewAll);
  const goToTrips = useRef(false);
  useEffect(() => {
    // The filters are taller than a phone, so go past them to the answer.
    if (!goToTrips.current || history.status === "loading") return;
    goToTrips.current = false;
    const results = document.getElementById("institutional-history-results");
    results?.focus({ preventScroll: true });
    results?.scrollIntoView?.({ block: "start" });
  }, [history.status]);
  const mileage = useMileageCorrections(true, canViewAll);
  const [mileageDialog, setMileageDialog] = useState<MileageDialog | null>(
    null,
  );
  const operations = useInstitutionalUsageOperations(true, () => {
    history.refresh();
    mileage.refresh();
    void catalogs.refreshVehicles();
  });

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

  const pendingByTrip = new Map(
    mileage.pending.map((request) => [request.usageId, request]),
  );
  const requestIntent =
    mileageDialog && "usageId" in mileageDialog
      ? mileage.intents[mileageDialog.usageId]
      : undefined;

  function openDeparture() {
    operations.openDeparture();
    // Another gatehouse may have registered the last return of a vehicle.
    void catalogs.refreshVehicles();
  }

  function refreshTrips() {
    void operations.refreshSilently();
    history.refresh();
    void catalogs.refreshVehicles();
  }

  function correctMileage(
    usage: InstitutionalVehicleUsage,
    trigger: HTMLElement,
  ) {
    mileage.begin(usage);
    setMileageDialog({ trigger, usageId: usage.id });
  }

  function reviewMileage(request: MileageCorrection, trigger: HTMLElement) {
    setMileageDialog({ request, trigger });
  }

  function closeMileageRequest() {
    setMileageDialog(null);
    if (requestIntent?.phase === "outdated") {
      operations.setNotice(null);
      refreshTrips();
    }
  }

  async function submitMileage(usageId: number) {
    const request = await mileage.submit(usageId);
    if (!request) return;
    setMileageDialog((current) =>
      current && "usageId" in current && current.usageId === usageId
        ? null
        : current,
    );
    operations.setNotice(
      "Pedido de correção enviado. A viagem continua como está até outra pessoa aprovar.",
    );
  }

  function finishMileageReview(request: MileageCorrection) {
    setMileageDialog(null);
    mileage.refresh();
    if (request.status === "Aprovada") refreshTrips();
    operations.setNotice(decisionNotices[request.status]);
  }

  function renderMileageAction(usage: InstitutionalVehicleUsage) {
    return (
      <MileageTripAction
        onCorrect={
          canOperate ? (trigger) => correctMileage(usage, trigger) : undefined
        }
        onOpen={reviewMileage}
        pending={pendingByTrip.get(usage.id)}
        usage={usage}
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
              onClick={openDeparture}
              type="button"
            >
              <Icon name="plus" size={18} /> Registrar saída
            </button>
          ) : undefined
        }
        description={
          canOperate && canViewAll
            ? "Registre saídas e retornos da frota e consulte o histórico institucional."
            : canOperate
              ? "Registre saídas e retornos usando veículos e motoristas previamente autorizados."
              : "Consulte as viagens em andamento e o histórico da frota."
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
          action={
            operations.returnedUsage &&
            renderMileageAction(operations.returnedUsage)
          }
          className="mt-6"
          floating
          focusOnChange={operations.noticeTakesFocus}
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
          formErrorTakesFocus={operations.formErrorTakesFocus}
          onCancel={operations.closeDeparture}
          onSubmit={operations.saveDeparture}
          openUsages={operations.usages}
          serverErrors={operations.serverErrors}
          vehicles={catalogs.vehicles}
        />
      )}

      <FleetDailyIndicators
        key={`${user.id}:${user.profileName}`}
        movementRevision={operations.movementRevision}
      />

      <OpenInstitutionalUsages
        formError={operations.formError}
        onCloseReturn={operations.closeReturn}
        onOpenReturn={operations.openReturn}
        onReturn={operations.saveReturn}
        pendingAction={operations.pendingAction}
        readOnly={!canOperate}
        renderMileageAction={renderMileageAction}
        returningUsage={operations.returningUsage}
        serverErrors={operations.serverErrors}
        status={operations.status}
        usages={operations.usages}
        vehicles={catalogs.vehicles}
      />

      <MileageRequestQueue
        canReview={canReview}
        canViewAll={canViewAll}
        intents={mileage.intents}
        onOpen={reviewMileage}
        onResume={correctMileage}
        onRetryPending={mileage.retryPending}
        onShowUnderReview={() => {
          goToTrips.current = true;
          history.showUnderReview();
        }}
        pending={mileage.pending}
        pendingStatus={mileage.pendingStatus}
        revision={mileage.revision}
        startOpen={asksForPending(location.state)}
        underReview={mileage.underReview}
        userId={user.id}
      />

      {canViewAll && (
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
          renderMileageAction={renderMileageAction}
          serverErrors={history.serverFilterErrors}
          status={history.status}
          vehicles={catalogs.vehicles}
        />
      )}

      {mileageDialog && requestIntent && (
        <MileageRequestForm
          intent={requestIntent}
          onChange={(field, value) =>
            mileage.change(requestIntent.usage.id, field, value)
          }
          onClose={closeMileageRequest}
          onSubmit={() => void submitMileage(requestIntent.usage.id)}
          returnFocusTo={mileageDialog.trigger}
        />
      )}
      {mileageDialog && "request" in mileageDialog && (
        <MileageRequestReview
          canRequest={canOperate}
          canReview={canReview}
          onClose={() => {
            setMileageDialog(null);
            // An unconfirmed decision may already be on the server.
            mileage.refresh();
          }}
          onDecided={finishMileageReview}
          request={mileageDialog.request}
          returnFocusTo={mileageDialog.trigger}
          userId={user.id}
        />
      )}
    </div>
  );
}
