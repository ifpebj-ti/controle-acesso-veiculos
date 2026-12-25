import type { ReactNode } from "react";
import { Link } from "react-router-dom";

import { Icon, type IconName } from "../../../components/ui/Icon";
import { SectionPanel } from "../../../components/ui/SectionPanel";
import { getAccessCategoryLabel } from "../../access-records/model/accessCategories";
import { accessCategoryIcon } from "../../access-records/model/accessCategoryIcons";
import { getVehiclePresentation } from "../../access-records/model/vehicleTypePresentation";
import type {
  DailyAccessTotals,
  DailyOperationalSummary,
  NamedOperationalCount,
} from "../types";
import { DayRoad } from "./DayRoad";
import { HourlyMovement } from "./HourlyMovement";
import { MovementBars } from "./MovementBars";

interface AdministrativeSummaryPanelProps {
  currentHour: number;
  isCurrentDate: boolean;
  summary: DailyOperationalSummary;
}

const percentageFormatter = new Intl.NumberFormat("pt-BR", {
  maximumFractionDigits: 1,
  minimumFractionDigits: 0,
});

const shortDateFormatter = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

const compactDateFormatter = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
});

function parseLocalDate(value: string) {
  return new Date(`${value}T12:00:00`);
}

function formatShortDate(value: string) {
  return shortDateFormatter.format(parseLocalDate(value));
}

function PanelLink({ children, to }: { children: string; to: string }) {
  return (
    <Link
      className="inline-flex min-h-11 items-center rounded-md font-semibold text-primary underline underline-offset-4 focus:outline-3 focus:outline-offset-2 focus:outline-focus"
      to={to}
      viewTransition
    >
      {children}
    </Link>
  );
}

function EmptyChart({ children }: { children: ReactNode }) {
  return (
    <p
      className="grid min-h-44 place-items-center text-center text-text-muted"
      role="status"
    >
      {children}
    </p>
  );
}

const hasMovement = (values: { entries: number; exits: number }[]) =>
  values.some(({ entries, exits }) => entries + exits > 0);

/** One row per item, from the most to the least frequent. */
function Distribution({
  emptyMessage,
  values,
}: {
  emptyMessage: string;
  values: (NamedOperationalCount & { icon: IconName })[];
}) {
  const items = values
    .filter(({ count }) => count > 0)
    .sort((a, b) => b.count - a.count);
  if (items.length === 0) return <EmptyChart>{emptyMessage}</EmptyChart>;
  const total = items.reduce((sum, { count }) => sum + count, 0);

  return (
    <dl className="share-list">
      {items.map(({ count, icon, label }) => (
        <div key={label}>
          <dt>
            <Icon name={icon} size={32} />
            {label}
          </dt>
          <dd>
            {count} ({percentageFormatter.format((count / total) * 100)}%)
          </dd>
          <dd aria-hidden="true" className="share-list__track">
            <span style={{ width: `${(count / total) * 100}%` }} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

function RecentDays({ values }: { values: DailyAccessTotals[] }) {
  if (!hasMovement(values)) {
    const firstDate = values[0]?.localDate;
    const lastDate = values.at(-1)?.localDate;
    return (
      <EmptyChart>
        {firstDate && lastDate
          ? `Nenhuma entrada ou saída foi registrada entre ${formatShortDate(firstDate)} e ${formatShortDate(lastDate)}.`
          : "Nenhuma entrada ou saída foi registrada no período informado."}
      </EmptyChart>
    );
  }

  return (
    <MovementBars
      emptyMessage=""
      points={values.map(({ entries, exits, localDate }, index) => ({
        current: index === values.length - 1,
        entries,
        exits,
        label: compactDateFormatter.format(parseLocalDate(localDate)),
        name: formatShortDate(localDate),
      }))}
      table={{
        caption: "Entradas e saídas nos 14 dias do período apresentado",
        columns: ["Data", "Entradas por dia", "Saídas por dia"],
      }}
      whenBusiest={() => "em"}
    />
  );
}

function recentPeriodDescription(values: DailyAccessTotals[]) {
  const firstDate = values[0]?.localDate;
  const lastDate = values.at(-1)?.localDate;
  if (!firstDate || !lastDate) return "Período informado pela API";
  return `14 dias: ${formatShortDate(firstDate)} a ${formatShortDate(lastDate)}`;
}

export function AdministrativeSummaryPanel({
  currentHour,
  isCurrentDate,
  summary,
}: AdministrativeSummaryPanelProps) {
  const localDate = formatShortDate(summary.localDate);
  const selectedPeriod = `Dados de ${localDate}`;
  const historyLink = <PanelLink to="/acessos/historico">Ver todos</PanelLink>;

  return (
    <div className="administrative-summary mt-4">
      <DayRoad
        isCurrentDate={isCurrentDate}
        link={{
          label: `Frota em uso: ${summary.institutionalUsages.openAtEnd}`,
          to: "/utilizacoes-institucionais",
        }}
        title="Acessos do dia"
        totals={summary.generalAccess}
      />

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <SectionPanel
          action={historyLink}
          description={selectedPeriod}
          title="Fluxo de acessos"
        >
          {hasMovement(summary.hourlyAccess) ? (
            <HourlyMovement
              caption={`Entradas e saídas por hora em ${localDate}`}
              currentHour={isCurrentDate ? currentHour : undefined}
              values={summary.hourlyAccess}
            />
          ) : (
            <EmptyChart>
              {`Nenhuma entrada ou saída foi registrada em ${localDate}.`}
            </EmptyChart>
          )}
        </SectionPanel>
        <SectionPanel
          action={historyLink}
          description={selectedPeriod}
          title="Tipos de acesso"
        >
          <Distribution
            emptyMessage={`Nenhuma categoria de acesso foi contabilizada em ${localDate}.`}
            values={summary.accessCategories.map((item) => ({
              count: item.count,
              icon: accessCategoryIcon(item.label),
              label: getAccessCategoryLabel(item.label),
            }))}
          />
        </SectionPanel>
        <SectionPanel
          action={historyLink}
          description={recentPeriodDescription(summary.recentDailyAccess)}
          title="Acessos por dia"
        >
          <RecentDays values={summary.recentDailyAccess} />
        </SectionPanel>
        <SectionPanel
          action={<PanelLink to="/frota">Ver frota</PanelLink>}
          description={selectedPeriod}
          title="Veículos por tipo"
        >
          <Distribution
            emptyMessage={`Nenhum tipo de veículo foi contabilizado nos acessos de ${localDate}.`}
            values={summary.vehicleTypes.map((item) => ({
              ...item,
              icon: getVehiclePresentation(item.label).icon,
            }))}
          />
        </SectionPanel>
      </div>
    </div>
  );
}
