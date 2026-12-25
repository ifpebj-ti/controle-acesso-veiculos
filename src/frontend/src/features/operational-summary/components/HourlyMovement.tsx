import type { HourlyAccessTotals } from "../types";
import { MovementBars } from "./MovementBars";

interface HourlyMovementProps {
  caption?: string;
  /** Hour in progress at the campus. Absent when another date is shown. */
  currentHour?: number;
  values: HourlyAccessTotals[];
}

/** The usual opening hours, wider when something happened outside them. */
export function HourlyMovement({
  caption = "Entradas e saídas por hora",
  currentHour,
  values,
}: HourlyMovementProps) {
  const active = values.filter(({ entries, exits }) => entries + exits > 0);
  const first = Math.min(6, active[0]?.hour ?? 6);
  const last = Math.max(18, active.at(-1)?.hour ?? 18, currentHour ?? 18);

  return (
    <MovementBars
      emptyMessage="O gráfico aparece com o primeiro registro do dia."
      points={values
        .filter(({ hour }) => hour >= first && hour <= last)
        .map(({ entries, exits, hour }) => ({
          current: hour === currentHour,
          entries,
          exits,
          label: `${hour}h`,
          name: `${hour}h`,
        }))}
      table={{
        caption,
        columns: ["Hora", "Entradas por hora", "Saídas por hora"],
      }}
      whenBusiest={({ name }) => (name === "1h" ? "à" : "às")}
    />
  );
}
