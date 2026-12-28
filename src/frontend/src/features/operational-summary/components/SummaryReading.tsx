import { Button } from "../../../components/ui/Button";
import { Icon } from "../../../components/ui/Icon";
import {
  campusDay,
  formatCampusDate,
  formatCampusTime,
} from "../../../lib/campusTime";

interface SummaryReadingProps {
  isRefreshing: boolean;
  onRefresh: () => void;
  readAt: number | null;
  refreshFailed: boolean;
  today: string;
}

/** When the numbers of today were read. They are read again without a click. */
export function SummaryReading({
  isRefreshing,
  onRefresh,
  readAt,
  refreshFailed,
  today,
}: SummaryReadingProps) {
  if (readAt === null) return null;
  // After midnight, the hour alone would pass for the end of the day.
  const day =
    campusDay(readAt) === today
      ? ""
      : `${formatCampusDate(new Date(readAt).toISOString())}, `;

  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
      <p className="text-text-muted">
        Última atualização:{" "}
        <span className="font-semibold tabular-nums text-text">
          {day}
          {formatCampusTime(readAt)}
        </span>
      </p>
      <Button onClick={onRefresh} variant="secondary">
        <Icon
          className={
            isRefreshing ? "animate-spin motion-reduce:animate-none" : ""
          }
          name="refresh"
          size={18}
        />
        Atualizar números
      </Button>
      {/* Only a failure is announced, once, and never each consultation. */}
      <p className="basis-full font-semibold text-warning-text" role="status">
        {refreshFailed &&
          "Não foi possível atualizar. Os números abaixo são da última atualização. O sistema tenta de novo sozinho."}
      </p>
    </div>
  );
}
