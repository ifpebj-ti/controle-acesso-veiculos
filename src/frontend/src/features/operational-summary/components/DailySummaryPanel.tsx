import type { ReactNode } from "react";
import { Link } from "react-router-dom";

import { Icon, type IconName } from "../../../components/ui/Icon";
import type { DailyOperationalSummary } from "../types";
import { DayRoad } from "./DayRoad";
import { HourlyMovement } from "./HourlyMovement";

interface DailySummaryPanelProps {
  currentHour: number;
  isCurrentDate: boolean;
  summary: DailyOperationalSummary;
}

interface Total {
  icon: IconName;
  label: string;
  value: number;
}

function DayCard({
  children,
  icon,
  link,
  title,
}: {
  children: ReactNode;
  icon: IconName;
  link?: ReactNode;
  title: string;
}) {
  return (
    <section className="day-card">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="icon-tile">
          <Icon name={icon} size={24} />
        </span>
        <h3 className="text-lg font-bold">{title}</h3>
        {link}
      </div>
      {children}
    </section>
  );
}

function TotalList({ totals }: { totals: Total[] }) {
  return (
    <dl className="day-list">
      {totals.map(({ icon, label, value }) => (
        <div key={label}>
          <dt>
            <Icon name={icon} size={20} />
            {label}
          </dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The day at the gatehouse: people, hours, fleet and events. */
export function DailySummaryPanel({
  currentHour,
  isCurrentDate,
  summary,
}: DailySummaryPanelProps) {
  const { eventAccess, generalAccess, institutionalUsages } = summary;
  const totalMovements =
    generalAccess.entries +
    generalAccess.exits +
    institutionalUsages.departures +
    institutionalUsages.returns;
  return (
    <>
      {totalMovements === 0 && (
        <p
          className="mt-4 rounded-xl border border-line bg-surface-subtle p-4 text-sm text-text-muted"
          role="status"
        >
          Nenhuma movimentação foi contabilizada nesta data. Os registros
          abertos no início ou no fim do período continuam indicados abaixo.
        </p>
      )}

      <DayRoad
        isCurrentDate={isCurrentDate}
        link={{ label: "Ver histórico", to: "/acessos/historico" }}
        title="Acessos gerais"
        totals={generalAccess}
      />

      <div className="day-details">
        <section className="day-card">
          <h3 className="text-lg font-bold">Movimento por hora</h3>
          <HourlyMovement
            currentHour={isCurrentDate ? currentHour : undefined}
            values={summary.hourlyAccess}
          />
        </section>
        <DayCard
          icon="key"
          link={
            <Link
              className="ml-auto inline-flex min-h-11 items-center rounded-md font-semibold text-primary underline underline-offset-4 focus:outline-3 focus:outline-offset-2 focus:outline-focus"
              to="/utilizacoes-institucionais"
              viewTransition
            >
              Ver utilizações
            </Link>
          }
          title="Frota institucional"
        >
          <TotalList
            totals={[
              {
                icon: "clock",
                label: "Já estavam em uso",
                value: institutionalUsages.openAtStart,
              },
              {
                icon: "gate-exit",
                label: "Saídas da frota",
                value: institutionalUsages.departures,
              },
              {
                icon: "gate-open",
                label: "Retornos da frota",
                value: institutionalUsages.returns,
              },
              {
                icon: "van",
                label: isCurrentDate ? "Em uso agora" : "Ainda estavam em uso",
                value: institutionalUsages.openAtEnd,
              },
            ]}
          />
        </DayCard>
        <DayCard icon="calendar" title="Eventos">
          <TotalList
            totals={[
              {
                icon: "gate-open",
                label: "Entradas vinculadas",
                value: eventAccess.entries,
              },
              {
                icon: "users",
                label: "Eventos com entradas",
                value: eventAccess.eventsWithEntries,
              },
            ]}
          />
        </DayCard>
      </div>
    </>
  );
}
