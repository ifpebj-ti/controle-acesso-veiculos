import { useState } from "react";

import type { HourlyAccessTotals } from "../types";

interface HourlyMovementProps {
  /** Hour in progress at the campus. Absent when another date is shown. */
  currentHour?: number;
  values: HourlyAccessTotals[];
}

const count = (value: number, one: string, many: string) =>
  `${value} ${value === 1 ? one : many}`;

function describeHour({ entries, exits, hour }: HourlyAccessTotals) {
  return `${hour}h: ${count(entries, "entrada", "entradas")} e ${count(exits, "saída", "saídas")}`;
}

/** Entries rise from the axis and exits go down, hour by hour. */
export function HourlyMovement({ currentHour, values }: HourlyMovementProps) {
  const [selectedHour, setSelectedHour] = useState<number | null>(null);
  const active = values.filter(({ entries, exits }) => entries + exits > 0);
  // The usual opening hours, wider when something happened outside them.
  const first = Math.min(6, active[0]?.hour ?? 6);
  const last = Math.max(18, active.at(-1)?.hour ?? 18, currentHour ?? 18);
  const hours = values.filter(({ hour }) => hour >= first && hour <= last);
  const maximum = Math.max(
    1,
    ...hours.flatMap(({ entries, exits }) => [entries, exits]),
  );
  const busiest = active.reduce<HourlyAccessTotals | null>(
    (best, item) =>
      best && best.entries + best.exits >= item.entries + item.exits
        ? best
        : item,
    null,
  );
  const selected = hours.find(({ hour }) => hour === selectedHour);

  return (
    <section aria-labelledby="hourly-movement-title" className="day-card">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h3 className="text-lg font-bold" id="hourly-movement-title">
          Movimento por hora
        </h3>
        <ul
          aria-label="Legenda do gráfico"
          className="flex gap-4 text-sm text-text-muted"
        >
          <li className="hour-legend">Entradas</li>
          <li className="hour-legend" data-kind="exits">
            Saídas
          </li>
        </ul>
      </div>
      <p className="hour-readout">
        {selected
          ? describeHour(selected)
          : busiest
            ? `Mais movimento ${busiest.hour === 1 ? "à" : "às"} ${describeHour(busiest)}`
            : "O gráfico aparece com o primeiro registro do dia."}
      </p>
      <div
        aria-hidden="true"
        className="hour-chart"
        onPointerLeave={() => setSelectedHour(null)}
      >
        {hours.map(({ entries, exits, hour }) => (
          <div
            className="hour-column"
            data-current={hour === currentHour || undefined}
            data-selected={hour === selectedHour || undefined}
            key={hour}
            onPointerDown={() => setSelectedHour(hour)}
            onPointerEnter={() => setSelectedHour(hour)}
          >
            <span className="hour-half">
              <span
                className="hour-bar"
                style={{ height: `${(entries / maximum) * 100}%` }}
              />
            </span>
            <span className="hour-half" data-kind="exits">
              <span
                className="hour-bar"
                style={{ height: `${(exits / maximum) * 100}%` }}
              />
            </span>
            <span className="hour-label">{hour}h</span>
          </div>
        ))}
      </div>
      <table className="sr-only">
        <caption>Entradas e saídas por hora</caption>
        <thead>
          <tr>
            <th scope="col">Hora</th>
            <th scope="col">Entradas por hora</th>
            <th scope="col">Saídas por hora</th>
          </tr>
        </thead>
        <tbody>
          {hours.map(({ entries, exits, hour }) => (
            <tr key={hour}>
              <th scope="row">{hour}h</th>
              <td>{entries}</td>
              <td>{exits}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
