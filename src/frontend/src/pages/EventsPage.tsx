import { AccessDeniedState } from "../components/ui/AccessDeniedState";
import { ActionFeedback } from "../components/ui/ActionFeedback";
import { ContentState } from "../components/ui/ContentState";
import { Icon } from "../components/ui/Icon";
import { MetricCard, type MetricCardTone } from "../components/ui/MetricCard";
import { PageHeader } from "../components/ui/PageHeader";
import { SectionHeader } from "../components/ui/SectionHeader";
import { useAuthenticatedSession } from "../features/authentication";
import {
  EventAuthorizationCatalog,
  EventAuthorizationFilterForm,
  EventAuthorizationForm,
  type EventAuthorizationPage,
  sumOccupancy,
  useEventAuthorizations,
} from "../features/event-authorizations";
import {
  consultOnlyDescription,
  profileHasCapability,
} from "../routes/routeMetadata";

export function EventsPage() {
  const { user } = useAuthenticatedSession();
  const canManage = profileHasCapability(
    user.profileName,
    "manage-event-authorizations",
  );
  const supervises = profileHasCapability(
    user.profileName,
    "view-supervision-records",
  );
  const events = useEventAuthorizations();

  if (events.status === "denied") {
    return <AccessDeniedState message={events.errorMessage ?? undefined} />;
  }

  return (
    <div>
      <PageHeader
        icon="calendar"
        action={
          canManage ? (
            <button
              className="ui-button ui-button--primary"
              disabled={events.pendingAction !== null}
              onClick={() => events.openForm()}
              type="button"
            >
              <Icon name="plus" size={18} /> Nova autorização
            </button>
          ) : undefined
        }
        description={
          canManage
            ? "Planeje autorizações antecipadas e acompanhe os veículos no campus."
            : supervises
              ? consultOnlyDescription
              : "Consulte períodos, organizadores, veículos autorizados e vagas livres."
        }
        title={
          supervises
            ? "Eventos e autorizações"
            : "Consultar eventos e autorizações"
        }
      />

      {events.notice && (
        <ActionFeedback
          className="mt-6"
          floating
          focusOnChange
          message={events.notice}
          onDismiss={() => events.setNotice(null)}
          tone="success"
        />
      )}

      {events.errorMessage && events.status !== "loading" && (
        <ContentState
          action={
            events.status === "error" ? (
              <button
                className="ui-button ui-button--secondary"
                onClick={events.retry}
                type="button"
              >
                Tentar novamente
              </button>
            ) : undefined
          }
          className="mt-6"
          title={events.errorMessage}
          variant="error"
        />
      )}

      {canManage && events.formOpen && (
        <EventAuthorizationForm
          busy={events.pendingAction !== null}
          event={events.selectedEvent}
          formError={events.formError}
          key={`${events.selectedEvent?.id ?? "new"}:${events.formRevision}`}
          onCancel={events.closeForm}
          onReload={() => void events.reloadSelectedEvent()}
          onSubmit={events.saveEvent}
          serverErrors={events.serverErrors}
        />
      )}

      <EventAuthorizationSummary page={events.page} status={events.status} />

      <EventAuthorizationFilterForm
        disabled={events.pendingAction !== null || events.status === "loading"}
        draft={events.draft}
        onApply={events.applyFilters}
        onChange={events.setDraft}
        onClear={events.clearFilters}
        periodError={events.filterError}
      />

      <section className="institutional-catalog mt-4">
        <SectionHeader title="Eventos e autorizações cadastrados" />
        <EventAuthorizationCatalog
          canManage={canManage}
          onCancel={(event) => void events.cancelAuthorization(event)}
          onEdit={events.openForm}
          onPageChange={events.goToPage}
          page={events.page}
          pendingAction={events.pendingAction}
          status={events.status}
        />
      </section>
    </div>
  );
}

function EventAuthorizationSummary({
  page,
  status,
}: {
  page: EventAuthorizationPage | null;
  status: "loading" | "ready" | "error" | "denied";
}) {
  if (status !== "ready" || !page) return null;

  const { entries, free, limit, present } = sumOccupancy(
    page.items.flatMap((event) => event.vehicleRules),
  );

  const metrics = [
    {
      description: "no período e filtros aplicados",
      icon: "calendar" as const,
      label: "Eventos encontrados",
      tone: "forest" as MetricCardTone,
      value: page.totalCount,
    },
    {
      description: `${present > limit ? "acima do limite de" : "do limite de"} ${limit}, na página atual`,
      icon: "car" as const,
      label: "Veículos no campus agora",
      tone: "leaf" as MetricCardTone,
      value: present,
    },
    {
      description: "agora, na página atual",
      icon: "clock" as const,
      label: "Vagas livres",
      tone: "amber" as MetricCardTone,
      value: free,
    },
    {
      description: "com os retornos, na página atual",
      icon: "gate-open" as const,
      label: "Total de entradas",
      tone: "teal" as MetricCardTone,
      value: entries,
    },
  ];

  return (
    <section
      aria-label="Resumo dos eventos e autorizações"
      className="institutional-metric-grid mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
    >
      {metrics.map((metric) => (
        <MetricCard
          description={metric.description}
          icon={metric.icon}
          key={metric.label}
          label={metric.label}
          tone={metric.tone}
          value={metric.value}
        />
      ))}
    </section>
  );
}
