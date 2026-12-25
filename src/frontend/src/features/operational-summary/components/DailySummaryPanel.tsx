import { Link } from "react-router-dom";

import type { DailyOperationalSummary } from "../types";

interface DailySummaryPanelProps {
  isCurrentDate: boolean;
  summary: DailyOperationalSummary;
}

interface MovementStep {
  label: string;
  value: number;
}

function DayList({
  balance = false,
  linkLabel,
  linkTo,
  steps,
  title,
}: {
  /** The last total follows from the previous three. */
  balance?: boolean;
  linkLabel?: string;
  linkTo?: string;
  steps: MovementStep[];
  title: string;
}) {
  return (
    <section className="day-group" data-balance={balance || undefined}>
      <div className="flex min-h-11 flex-wrap items-center gap-x-4">
        <h3 className="text-lg font-bold text-text">{title}</h3>
        {linkLabel && linkTo && (
          <Link
            className="inline-flex min-h-11 items-center rounded-md font-semibold text-primary underline underline-offset-4 focus:outline-3 focus:outline-offset-2 focus:outline-focus"
            to={linkTo}
            viewTransition
          >
            {linkLabel}
          </Link>
        )}
      </div>
      <dl className="day-list" data-balance={balance || undefined}>
        {steps.map((step) => (
          <div key={step.label}>
            <dt>{step.label}</dt>
            <dd>{step.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** The day read as a path: who was already in, came in, left and remains. */
export function DailySummaryPanel({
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

      <div className="day-groups">
        <DayList
          balance
          linkLabel="Ver histórico"
          linkTo="/acessos/historico"
          steps={[
            { label: "Já estavam no campus", value: generalAccess.openAtStart },
            { label: "Entradas", value: generalAccess.entries },
            { label: "Saídas", value: generalAccess.exits },
            {
              label: isCurrentDate
                ? "No campus agora"
                : "Ainda estavam no campus",
              value: generalAccess.openAtEnd,
            },
          ]}
          title="Acessos gerais"
        />
        <DayList
          linkLabel="Ver utilizações"
          linkTo="/utilizacoes-institucionais"
          steps={[
            {
              label: "Já estavam em uso",
              value: institutionalUsages.openAtStart,
            },
            {
              label: "Saídas da frota",
              value: institutionalUsages.departures,
            },
            {
              label: "Retornos da frota",
              value: institutionalUsages.returns,
            },
            {
              label: isCurrentDate ? "Em uso agora" : "Ainda estavam em uso",
              value: institutionalUsages.openAtEnd,
            },
          ]}
          title="Frota institucional"
        />
        <DayList
          steps={[
            { label: "Entradas vinculadas", value: eventAccess.entries },
            {
              label: "Eventos com entradas",
              value: eventAccess.eventsWithEntries,
            },
          ]}
          title="Eventos"
        />
      </div>
    </>
  );
}
