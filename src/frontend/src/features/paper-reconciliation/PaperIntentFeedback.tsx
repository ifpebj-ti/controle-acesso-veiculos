import { useEffect, useRef } from "react";

import { ActionFeedback } from "../../components/ui/ActionFeedback";
import type { PaperFailure } from "./paperFailure";

/** What happened and what to do next. Typed values are never cleared here. */
export function PaperIntentFeedback({
  failure,
  recovered,
}: {
  failure: PaperFailure | null;
  recovered?: boolean;
}) {
  const wrapper = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (failure) wrapper.current?.scrollIntoView?.({ block: "nearest" });
  }, [failure]);

  if (!failure && !recovered) return null;
  return (
    <div className="basis-full" ref={wrapper}>
      <ActionFeedback
        message={
          failure?.message ??
          "O que você digitou antes está aqui. Confira e salve."
        }
        tone={failure ? "error" : "success"}
      />
    </div>
  );
}
