import { useEffect, useState } from "react";

import { authorOptions, type AuthorOption } from "./paperAuthor";
import { listPaperAuthors } from "./paperReconciliationService";

export interface PaperAuthors {
  options: AuthorOption[];
  retry: () => void;
  /** Without the list the name is typed, so an error never blocks the sheet. */
  status: "error" | "loading" | "ready";
}

export function usePaperAuthors(): PaperAuthors {
  const [authors, setAuthors] = useState<Omit<PaperAuthors, "retry">>({
    options: [],
    status: "loading",
  });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void listPaperAuthors(controller.signal).then(
      (list) => {
        if (!controller.signal.aborted)
          setAuthors({ options: authorOptions(list), status: "ready" });
      },
      () => {
        if (!controller.signal.aborted)
          setAuthors({ options: [], status: "error" });
      },
    );
    return () => controller.abort();
  }, [attempt]);
  return {
    ...authors,
    retry: () => {
      setAuthors({ options: [], status: "loading" });
      setAttempt((current) => current + 1);
    },
  };
}
