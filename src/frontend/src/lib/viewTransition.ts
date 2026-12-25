import { flushSync } from "react-dom";

/** Cross-fades a visual change when the browser and the person allow motion. */
export function withViewTransition(update: () => void) {
  if (
    typeof document.startViewTransition !== "function" ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    update();
    return;
  }

  document.startViewTransition(() => flushSync(update));
}
