import type { ReactNode } from "react";

import { Icon, type IconName } from "../../../components/ui/Icon";

interface TripEnd {
  actor: string;
  /** Label of the person who recorded this end. */
  actorLabel: string;
  icon: IconName;
  label: string;
  time: string;
}

/** Both ends of a movement, with the road and its details between them. */
export function ReportTrip({
  children,
  end,
  start,
}: {
  children?: ReactNode;
  end: TripEnd;
  start: TripEnd;
}) {
  return (
    <div className="trip">
      <TripStop {...start} />
      <div className="trip__road">{children}</div>
      <TripStop {...end} />
    </div>
  );
}

function TripStop({ actor, actorLabel, icon, label, time }: TripEnd) {
  return (
    <div className="trip__end">
      <Icon name={icon} size={24} />
      <p className="text-text-muted">{label}</p>
      <p className="trip__time">{time}</p>
      <p className="text-sm text-text-muted">
        <span className="sr-only">{actorLabel}: </span>
        {actor}
      </p>
    </div>
  );
}
