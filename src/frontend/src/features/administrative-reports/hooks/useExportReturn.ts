import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";

import { exportStatusParameter } from "../model/exportConfirmation";
import { getReportExportConfirmation } from "../services/administrativeReportsService";
import type { ReportExportConfirmation } from "../types";

type ExportReturn =
  | { status: "none" }
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; confirmation: ReportExportConfirmation };

/**
 * Finds out how the pass through Google ended. The address only says that there
 * was a pass; the server answers with the result, the report and its filters.
 */
export function useExportReturn() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [hint] = useState(() => searchParams.get(exportStatusParameter));
  const [state, setState] = useState<ExportReturn>({
    status: hint === null ? "none" : "loading",
  });
  const handled = useRef(false);

  const check = useCallback(
    () =>
      getReportExportConfirmation().then(
        (confirmation) =>
          setState(
            // Someone who came back after a finished download needs no message.
            hint === "pending" && confirmation.status === "none"
              ? { status: "none" }
              : { status: "ready", confirmation },
          ),
        () => setState({ status: "error" }),
      ),
    [hint],
  );

  useEffect(() => {
    if (hint === null || handled.current) return;
    handled.current = true;
    setSearchParams(
      (current) => {
        current.delete(exportStatusParameter);
        return current;
      },
      { replace: true },
    );
    void check();
  }, [check, hint, setSearchParams]);

  return {
    state,
    dismiss: () => setState({ status: "none" }),
    retry: () => {
      setState({ status: "loading" });
      void check();
    },
  };
}
