import { useCallback, useEffect, useState } from "react";

import { describeApiError } from "../../services/api-errors";
import { PaperImportContractError } from "./paperImportService";
import {
  listPaperIncidents,
  type PaperIncident,
} from "./paperReconciliationService";

type Result =
  | { incidents: PaperIncident[]; status: "ready" }
  | { message: string; status: "error" }
  | { status: "loading" };

/** Reads fail apart from the sheets already on screen, which stay usable. */
export function describePaperReadError(error: unknown, unavailable: string) {
  const description = describeApiError(error);
  return error instanceof PaperImportContractError || description.status === 404
    ? unavailable
    : description.message;
}

export function usePaperIncidents() {
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<Result>({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    void listPaperIncidents(controller.signal).then(
      (incidents) => {
        if (!controller.signal.aborted)
          setResult({ incidents, status: "ready" });
      },
      (error: unknown) => {
        if (!controller.signal.aborted)
          setResult({
            message: describePaperReadError(
              error,
              "As folhas não estão disponíveis nesta versão do sistema.",
            ),
            status: "error",
          });
      },
    );
    return () => controller.abort();
  }, [revision]);

  const reload = useCallback(() => {
    setResult({ status: "loading" });
    setRevision((current) => current + 1);
  }, []);

  /** The server answer is shown at once; the list keeps the newest first. */
  const add = useCallback((incident: PaperIncident) => {
    setResult((current) =>
      current.status === "ready"
        ? {
            incidents: [
              incident,
              ...current.incidents.filter(
                ({ incidentId }) => incidentId !== incident.incidentId,
              ),
            ].sort(
              (first, second) =>
                Date.parse(second.startedAtUtc) -
                Date.parse(first.startedAtUtc),
            ),
            status: "ready",
          }
        : current,
    );
  }, []);

  /** Coming back to this sheet continues after the line just saved. */
  const recordLine = useCallback((incidentId: string, line: number) => {
    setResult((current) =>
      current.status === "ready"
        ? {
            incidents: current.incidents.map((incident) =>
              incident.incidentId === incidentId
                ? {
                    ...incident,
                    lastLineNumber: Math.max(
                      incident.lastLineNumber ?? 0,
                      line,
                    ),
                  }
                : incident,
            ),
            status: "ready",
          }
        : current,
    );
  }, []);

  return { add, recordLine, reload, result };
}
