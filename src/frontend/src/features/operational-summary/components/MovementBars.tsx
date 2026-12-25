import { useState } from "react";

export interface MovementPoint {
  current?: boolean;
  entries: number;
  exits: number;
  /** Short text below the bars. */
  label: string;
  /** Full text, for the readout and the table. */
  name: string;
}

interface MovementBarsProps {
  /** Shown while no point has movement. */
  emptyMessage: string;
  points: MovementPoint[];
  table: { caption: string; columns: [string, string, string] };
  /** Introduces the point with the most movement, such as "às" for an hour. */
  whenBusiest: (point: MovementPoint) => string;
}

const count = (value: number, one: string, many: string) =>
  `${value} ${value === 1 ? one : many}`;

const describe = ({ entries, exits, name }: MovementPoint) =>
  `${name}: ${count(entries, "entrada", "entradas")} e ${count(exits, "saída", "saídas")}`;

/** Entries rise from the axis and exits go down, one column per moment. */
export function MovementBars({
  emptyMessage,
  points,
  table,
  whenBusiest,
}: MovementBarsProps) {
  const [selectedName, setSelectedName] = useState<string | null>(null);
  const maximum = Math.max(
    1,
    ...points.flatMap(({ entries, exits }) => [entries, exits]),
  );
  const busiest = points.reduce<MovementPoint | null>((best, point) => {
    const total = point.entries + point.exits;
    return total > (best ? best.entries + best.exits : 0) ? point : best;
  }, null);
  const selected = points.find(({ name }) => name === selectedName);

  return (
    <div className="movement-bars">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="hour-readout">
          {selected
            ? describe(selected)
            : busiest
              ? `Mais movimento ${whenBusiest(busiest)} ${describe(busiest)}`
              : emptyMessage}
        </p>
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
      <div
        aria-hidden="true"
        className="hour-chart"
        onPointerLeave={() => setSelectedName(null)}
      >
        {points.map(({ current, entries, exits, label, name }) => (
          <div
            className="hour-column"
            data-current={current || undefined}
            data-selected={name === selectedName || undefined}
            key={name}
            onPointerDown={() => setSelectedName(name)}
            onPointerEnter={() => setSelectedName(name)}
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
            <span className="hour-label">{label}</span>
          </div>
        ))}
      </div>
      <table className="sr-only">
        <caption>{table.caption}</caption>
        <thead>
          <tr>
            {table.columns.map((column) => (
              <th key={column} scope="col">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {points.map(({ entries, exits, name }) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              <td>{entries}</td>
              <td>{exits}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
