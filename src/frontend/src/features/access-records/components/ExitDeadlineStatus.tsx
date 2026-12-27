import { StatusBadge } from "../../../components/ui/StatusBadge";
import { formatCampusTime } from "../../../lib/campusTime";
import { describeExitDeadline, openDeadline } from "../model/exitDeadline";
import type { AccessRecord } from "../types";

/** Without the server time there is only the hour of the deadline to show. */
export function ExitDeadlineStatus({
  now,
  record,
}: {
  now: number | null;
  record: AccessRecord;
}) {
  const deadline = openDeadline(record);
  if (deadline === null) return null;

  const label =
    now === null
      ? `Prazo de saída às ${formatCampusTime(deadline)}`
      : describeExitDeadline(deadline, now);
  return (
    <div className="mt-2 text-sm font-semibold text-text">
      {now !== null && deadline <= now ? (
        <StatusBadge label={label} tone="warning" />
      ) : (
        label
      )}
    </div>
  );
}
