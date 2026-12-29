import { useCallback, useEffect, useRef, useState } from "react";

import { describeApiError } from "../../../services/api-errors";
import { currentInstant } from "../../../services/serverTime";
import {
  EventAuthorizationsContractError,
  searchEventAuthorizations,
} from "../services/eventAuthorizationsService";
import type { EventAuthorization } from "../types";

export type CurrentEventAuthorizationsStatus =
  | "idle"
  | "loading"
  | "ready"
  | "empty"
  | "error"
  | "denied"
  | "contract-error";

function isCurrentAuthorization(event: EventAuthorization, now: number) {
  return (
    event.active &&
    new Date(event.startsAtUtc).getTime() <= now &&
    new Date(event.endsAtUtc).getTime() >= now
  );
}

export function useCurrentEventAuthorizations(enabled: boolean) {
  const requestId = useRef(0);
  const [events, setEvents] = useState<EventAuthorization[]>([]);
  const [status, setStatus] =
    useState<CurrentEventAuthorizationsStatus>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [readAt, setReadAt] = useState<number | null>(null);
  /** The last answer stays on screen while the list is read again. */
  const answered = useRef(false);

  const load = useCallback(async () => {
    const currentRequest = ++requestId.current;
    const now = currentInstant();
    if (answered.current) setIsRefreshing(true);
    else {
      setStatus("loading");
      setErrorMessage(null);
    }

    try {
      const filters = {
        active: "true",
        fromUtc: new Date(now).toISOString(),
        name: "",
        pageSize: 100,
        toUtc: new Date(now + 1_000).toISOString(),
      } as const;
      const firstPage = await searchEventAuthorizations({
        ...filters,
        page: 1,
      });
      if (requestId.current !== currentRequest) return;

      const items = [...firstPage.items];
      for (let page = 2; page <= firstPage.totalPages; page += 1) {
        const nextPage = await searchEventAuthorizations({ ...filters, page });
        if (requestId.current !== currentRequest) return;
        items.push(...nextPage.items);
      }

      const currentEvents = items.filter((event) =>
        isCurrentAuthorization(event, now),
      );
      answered.current = true;
      setEvents(currentEvents);
      setErrorMessage(null);
      setReadAt(currentInstant());
      setStatus(currentEvents.length > 0 ? "ready" : "empty");
    } catch (error) {
      if (requestId.current !== currentRequest) return;
      if (answered.current) {
        setErrorMessage("Não foi possível atualizar as vagas.");
        return;
      }

      if (error instanceof EventAuthorizationsContractError) {
        setStatus("contract-error");
        setErrorMessage(
          "A resposta das autorizações não pôde ser validada. Tente novamente.",
        );
        return;
      }

      const description = describeApiError(error);
      setStatus(description.kind === "access-denied" ? "denied" : "error");
      setErrorMessage(description.message);
    } finally {
      if (requestId.current === currentRequest) setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;

    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) void load();
    });

    return () => {
      cancelled = true;
    };
  }, [enabled, load]);

  useEffect(
    () => () => {
      requestId.current += 1;
    },
    [],
  );

  return { errorMessage, events, isRefreshing, readAt, retry: load, status };
}
