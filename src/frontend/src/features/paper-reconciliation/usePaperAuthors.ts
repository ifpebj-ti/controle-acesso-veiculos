import { useEffect, useState } from "react";

import { authorOptions, type AuthorOption } from "./paperAuthor";
import { listPaperAuthors } from "./paperReconciliationService";

export interface PaperAuthors {
  options: AuthorOption[];
  /** Without the list the name is typed, so an error never blocks the sheet. */
  status: "error" | "loading" | "ready";
}

export function usePaperAuthors(): PaperAuthors {
  const [authors, setAuthors] = useState<PaperAuthors>({
    options: [],
    status: "loading",
  });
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
  }, []);
  return authors;
}
