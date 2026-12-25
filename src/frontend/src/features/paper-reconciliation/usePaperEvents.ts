import { useEffect, useState } from "react";

import {
  searchEventAuthorizations,
  type CurrentEventAuthorizationsStatus,
  type EventAuthorization,
} from "../event-authorizations";
import { describePaperReadError } from "./usePaperIncidents";

/** Authorizations in force when the vehicle entered, not while typing. */
export function usePaperEvents(instant: string | null, enabled: boolean) {
  const [revision, setRevision] = useState(0);
  const request = enabled && instant ? `${instant}#${revision}` : null;
  const [answer, setAnswer] = useState<{
    errorMessage: string | null;
    events: EventAuthorization[];
    request: string;
  } | null>(null);

  useEffect(() => {
    if (!request || !instant) return;
    let current = true;
    const at = Date.parse(instant);
    void searchEventAuthorizations({
      active: "true",
      fromUtc: new Date(at).toISOString(),
      name: "",
      page: 1,
      pageSize: 100,
      toUtc: new Date(at + 1_000).toISOString(),
    }).then(
      ({ items }) => {
        if (current)
          setAnswer({
            errorMessage: null,
            events: items.filter(
              (event) =>
                Date.parse(event.startsAtUtc) <= at &&
                Date.parse(event.endsAtUtc) >= at,
            ),
            request,
          });
      },
      (error: unknown) => {
        if (current)
          setAnswer({
            errorMessage: describePaperReadError(
              error,
              "Não foi possível conferir as autorizações recebidas.",
            ),
            events: [],
            request,
          });
      },
    );
    return () => {
      current = false;
    };
  }, [instant, request]);

  const ready = answer?.request === request ? answer : null;
  const status: CurrentEventAuthorizationsStatus = !ready
    ? "loading"
    : ready.errorMessage
      ? "error"
      : ready.events.length > 0
        ? "ready"
        : "empty";
  return {
    errorMessage: ready?.errorMessage ?? null,
    events: ready?.events ?? [],
    retry: () => setRevision((value) => value + 1),
    status,
  };
}
