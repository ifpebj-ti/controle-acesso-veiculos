import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";

import { AccessDeniedState } from "../components/ui/AccessDeniedState";
import { ContentState } from "../components/ui/ContentState";
import { Button } from "../components/ui/Button";
import { Icon } from "../components/ui/Icon";
import { PageHeader } from "../components/ui/PageHeader";
import {
  profileLabels,
  useAuthenticatedSession,
} from "../features/authentication";
import { FirstAccessGuide } from "../features/first-access/FirstAccessGuide";
import {
  AdministrativeSummaryPanel,
  DailySummaryPanel,
  SummaryDateFilter,
  SummaryReading,
  useOperationalSummary,
} from "../features/operational-summary";

import { PendingDecisions } from "../features/pending-decisions/PendingDecisions";
import { profileHasCapability } from "../routes/routeMetadata";
import { currentInstant } from "../services/serverTime";
import { CampusYard } from "../features/access-records/components/CampusYard";

function greetingForHour(hour: number) {
  if (hour < 12) return "Bom dia";
  if (hour < 18) return "Boa tarde";
  return "Boa noite";
}

function institutionalDateTime(date: Date, timeZoneId?: string) {
  const timeZone = timeZoneId ? { timeZone: timeZoneId } : {};
  const dateParts = new Intl.DateTimeFormat("pt-BR", {
    ...timeZone,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  })
    .formatToParts(date)
    .reduce<Record<string, string>>((parts, part) => {
      if (part.type !== "literal") parts[part.type] = part.value;
      return parts;
    }, {});
  const hour = Number(
    new Intl.DateTimeFormat("pt-BR", {
      ...timeZone,
      hour: "2-digit",
      hourCycle: "h23",
    }).format(date),
  );

  return {
    clock: new Intl.DateTimeFormat("pt-BR", {
      ...timeZone,
      hour: "2-digit",
      hourCycle: "h23",
      minute: "2-digit",
      second: "2-digit",
    }).format(date),
    hour,
    longDate: new Intl.DateTimeFormat("pt-BR", {
      ...timeZone,
      day: "numeric",
      month: "long",
      weekday: "long",
    }).format(date),
    localDate: `${dateParts.year}-${dateParts.month}-${dateParts.day}`,
  };
}

export function DashboardPage() {
  const { user } = useAuthenticatedSession();
  const isAdministrator = user.profileName === "Administrador";
  const isTransportation = user.profileName === "SetorTransporte";
  const showsConsolidatedIndicators = isAdministrator || isTransportation;
  const isGatehouse = !showsConsolidatedIndicators;
  const operationalSummary = useOperationalSummary();
  const [now, setNow] = useState(() => new Date(currentInstant()));
  const currentInstitutionalTime = useMemo(
    () => institutionalDateTime(now, operationalSummary.summary?.timeZoneId),
    [now, operationalSummary.summary?.timeZoneId],
  );

  useEffect(() => {
    const intervalId = window.setInterval(
      () => setNow(new Date(currentInstant())),
      1000,
    );
    return () => window.clearInterval(intervalId);
  }, []);

  if (operationalSummary.status === "denied") {
    return (
      <AccessDeniedState
        message={operationalSummary.errorMessage ?? undefined}
      />
    );
  }

  const isCurrentDate =
    operationalSummary.summary?.localDate ===
    currentInstitutionalTime.localDate;

  return (
    <div className="min-w-0">
      <PageHeader
        action={
          isGatehouse ? (
            <div className="gate-actions">
              <Link
                className="ui-button ui-button--primary ui-button--large"
                to="/acessos/novo"
              >
                <Icon name="gate-open" size={24} /> Registrar entrada
              </Link>
              <Link
                className="ui-button ui-button--secondary ui-button--large"
                to="/acessos/abertos"
              >
                <Icon name="gate-exit" size={24} /> Registrar saída
              </Link>
            </div>
          ) : isAdministrator ? (
            <Link className="ui-button ui-button--primary" to="/administracao">
              <Icon name="user" size={20} /> Usuários e permissões
            </Link>
          ) : undefined
        }
        photo
        title={
          isAdministrator
            ? "Visão geral administrativa"
            : `${greetingForHour(currentInstitutionalTime.hour)}, ${profileLabels[user.profileName]}.`
        }
      >
        <div className="mt-2 flex flex-wrap items-baseline gap-x-4 text-lg text-text-muted">
          <p className="first-letter:uppercase">
            {currentInstitutionalTime.longDate}
          </p>
          <time
            className="font-display text-3xl font-bold tabular-nums text-primary"
            dateTime={now.toISOString()}
          >
            {currentInstitutionalTime.clock}
          </time>
        </div>
      </PageHeader>

      {profileHasCapability(user.profileName, "decide-corrections") && (
        <PendingDecisions key={user.id} userId={user.id} />
      )}

      <FirstAccessGuide key={user.profileName} profile={user.profileName} />

      <div className={isGatehouse ? "mt-6 grid gap-6" : "mt-6"}>
        {isGatehouse && <CampusYard now={now} />}
        <section
          aria-labelledby="daily-summary-title"
          className={
            isGatehouse
              ? "min-w-0 rounded-xl border border-line bg-surface px-5 pb-3 pt-5 sm:px-6"
              : ""
          }
        >
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <h2
              className="text-xl font-bold text-text sm:text-2xl"
              id="daily-summary-title"
            >
              {isTransportation && "Painel do Setor de Transporte"}
              {isAdministrator && "Painel administrativo"}
              {isGatehouse && "Resumo do dia"}
            </h2>
            <SummaryDateFilter
              date={operationalSummary.dateInput}
              error={operationalSummary.dateError}
              onBlur={operationalSummary.validateDate}
              onChange={operationalSummary.changeDate}
            />
          </div>

          {operationalSummary.showsToday && (
            <SummaryReading
              isRefreshing={operationalSummary.isRefreshing}
              onRefresh={operationalSummary.refresh}
              readAt={operationalSummary.readAt}
              refreshFailed={operationalSummary.refreshFailed}
              today={currentInstitutionalTime.localDate}
            />
          )}

          {operationalSummary.status === "loading" && (
            <ContentState
              className="mt-6"
              title="Carregando resumo operacional…"
              variant="loading"
            />
          )}

          {operationalSummary.status === "error" && (
            <ContentState
              action={
                <Button
                  variant="secondary"
                  onClick={operationalSummary.retry}
                  type="button"
                >
                  Tentar novamente
                </Button>
              }
              className="mt-6"
              description={operationalSummary.errorMessage ?? undefined}
              title="Resumo indisponível"
              variant="error"
            />
          )}

          {operationalSummary.status === "ready" &&
            operationalSummary.summary &&
            (showsConsolidatedIndicators ? (
              <AdministrativeSummaryPanel
                currentHour={currentInstitutionalTime.hour}
                isCurrentDate={isCurrentDate}
                summary={operationalSummary.summary}
              />
            ) : (
              <DailySummaryPanel
                currentHour={currentInstitutionalTime.hour}
                isCurrentDate={isCurrentDate}
                summary={operationalSummary.summary}
              />
            ))}
          {isGatehouse && (
            <details className="day-help group">
              <summary className="flex min-h-12 w-fit cursor-pointer list-none items-center gap-2 rounded-lg px-1 font-semibold text-primary focus:outline-3 focus:outline-offset-[-3px] focus:outline-focus [&::-webkit-details-marker]:hidden">
                <span>Como ler o resumo</span>
                <Icon
                  className="shrink-0 transition-transform group-open:rotate-180"
                  name="chevron-down"
                  size={18}
                />
              </summary>
              <div className="pb-2 pt-3">
                <dl className="grid gap-4 md:grid-cols-2">
                  <div className="text-text-muted">
                    <dt className="font-bold text-ink">Já estavam no campus</dt>
                    <dd className="mt-1">
                      Veículos que entraram antes da data e ainda estavam no
                      campus quando o dia começou.
                    </dd>
                  </div>
                  <div className="text-text-muted">
                    <dt className="font-bold text-ink">
                      {isCurrentDate
                        ? "No campus agora"
                        : "Ainda estavam no campus"}
                    </dt>
                    <dd className="mt-1">
                      {isCurrentDate
                        ? "Acessos que continuam sem saída registrada agora."
                        : "Acessos que continuavam sem saída registrada ao encerrar aquele dia."}
                    </dd>
                  </div>
                  <div className="text-text-muted">
                    <dt className="font-bold text-ink">Já estavam em uso</dt>
                    <dd className="mt-1">
                      Veículos institucionais que saíram antes da data e ainda
                      não tinham retornado quando o dia começou.
                    </dd>
                  </div>
                  <div className="text-text-muted">
                    <dt className="font-bold text-ink">
                      {isCurrentDate ? "Em uso agora" : "Ainda estavam em uso"}
                    </dt>
                    <dd className="mt-1">
                      {isCurrentDate
                        ? "Veículos institucionais que continuam sem retorno registrado agora."
                        : "Veículos institucionais que continuavam sem retorno registrado ao encerrar aquele dia."}
                    </dd>
                  </div>
                </dl>
                <p className="mt-4 text-text-muted">
                  Esses indicadores não classificam atraso ou irregularidade.
                </p>
              </div>
            </details>
          )}
        </section>
      </div>
    </div>
  );
}
