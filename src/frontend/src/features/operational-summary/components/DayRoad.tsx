import type { ReactNode } from "react";
import { Link } from "react-router-dom";

import { Icon, type IconName } from "../../../components/ui/Icon";
import type { DailyOperationalSummary } from "../types";

/** The day as the campus road: who was in, came in, left and remains. */
export function DayRoad({
  isCurrentDate,
  link,
  title,
  totals,
}: {
  isCurrentDate: boolean;
  link: { label: ReactNode; to: string };
  title: string;
  totals: DailyOperationalSummary["generalAccess"];
}) {
  const stops: { icon: IconName; label: string; value: number }[] = [
    { icon: "clock", label: "Já estavam no campus", value: totals.openAtStart },
    { icon: "gate-open", label: "Entradas", value: totals.entries },
    { icon: "gate-exit", label: "Saídas", value: totals.exits },
    {
      icon: "car",
      label: isCurrentDate ? "No campus agora" : "Ainda estavam no campus",
      value: totals.openAtEnd,
    },
  ];

  return (
    <section className="day-road">
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <h3 className="text-lg font-bold">{title}</h3>
        <Link className="day-road__link" to={link.to} viewTransition>
          {link.label}
        </Link>
      </div>
      <dl className="day-stops">
        {stops.map(({ icon, label, value }) => (
          <div className="day-stop" key={label}>
            <dt>{label}</dt>
            <dd>
              <span className="day-stop__icon">
                <Icon name={icon} size={30} />
              </span>
              <span className="day-stop__value">{value}</span>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
