import { useCallback, useEffect, useRef, useState } from "react";

import { describeApiError } from "../../../services/api-errors";
import { wasNotSent } from "../../../services/writeOutcome";
import {
  describeConfirmation,
  toReportSelection,
  type ExportProblem,
  type ReportSelection,
} from "../model/exportConfirmation";
import {
  ReportExportConfirmationError,
  ReportExportReauthenticationError,
  exportConfirmedReport,
} from "../services/administrativeReportsService";
import type { ExportedReport, ReportExportConfirmation } from "../types";
import { downloadReport } from "../utils/downloadReport";

export type GoogleExportNotice =
  | { kind: "downloading"; selection: ReportSelection }
  | { kind: "done"; report: ExportedReport }
  | { kind: "problem"; problem: ExportProblem };

function describeExportError(error: unknown, email: string): ExportProblem {
  if (error instanceof ReportExportConfirmationError) {
    return describeConfirmation(error.status, email);
  }
  if (error instanceof ReportExportReauthenticationError) {
    return {
      message:
        "Sua conta não pode baixar este PDF agora. Avise o Administrador.",
      canRetry: false,
      tone: "error",
    };
  }
  const { kind, message } = describeApiError(error);
  if (kind === "rate-limited" || wasNotSent(error)) {
    // Both happen before the confirmation is used, so it may still be valid.
    return { message, canRetry: true, tone: "error" };
  }
  if (["access-denied", "session-expired", "validation"].includes(kind)) {
    return { message, canRetry: false, tone: "error" };
  }
  return {
    message:
      kind === "network"
        ? "A conexão falhou antes de o PDF chegar. Confirme de novo para baixar."
        : "Não foi possível gerar o PDF agora. A confirmação vale uma única vez, então confirme de novo para tentar outra vez.",
    canRetry: true,
    tone: "error",
  };
}

function initialNotice(
  returned: ReportExportConfirmation | undefined,
  email: string,
): GoogleExportNotice | null {
  if (!returned) return null;
  const selection = toReportSelection(returned.request);
  if (returned.status !== "confirmed") {
    return {
      kind: "problem",
      problem: describeConfirmation(returned.status, email),
    };
  }
  return selection
    ? { kind: "downloading", selection }
    : { kind: "problem", problem: describeConfirmation("none", email) };
}

export function useGoogleExport(
  returned: ReportExportConfirmation | undefined,
  accountEmail: string,
) {
  const [notice, setNotice] = useState(() =>
    initialNotice(returned, accountEmail),
  );
  const [confirmed] = useState(() =>
    notice?.kind === "downloading" ? notice.selection : null,
  );
  const busy = useRef(false);
  const started = useRef(false);

  const requestFile = useCallback(
    async (selection: ReportSelection) => {
      if (busy.current) return;
      busy.current = true;
      try {
        const report = await exportConfirmedReport(
          selection.filters,
          selection.kind,
        );
        // The file stays available on the page even if the browser blocks it.
        setNotice({ kind: "done", report });
        downloadReport(report);
      } catch (error) {
        setNotice((current) =>
          current?.kind === "done"
            ? current
            : {
                kind: "problem",
                problem: describeExportError(error, accountEmail),
              },
        );
      } finally {
        busy.current = false;
      }
    },
    [accountEmail],
  );

  useEffect(() => {
    // One confirmation gives one file, even when React repeats this effect.
    if (!confirmed || started.current) return;
    started.current = true;
    void requestFile(confirmed);
  }, [confirmed, requestFile]);

  return {
    clearNotice: () => setNotice(null),
    download: (selection: ReportSelection) => {
      setNotice({ kind: "downloading", selection });
      void requestFile(selection);
    },
    downloading: notice?.kind === "downloading",
    notice,
    saveAgain: () => {
      if (notice?.kind === "done") downloadReport(notice.report);
    },
    showProblem: (message: string) =>
      setNotice({
        kind: "problem",
        problem: { message, canRetry: true, tone: "error" },
      }),
  };
}
