import { useEffect, useRef, type ReactNode } from "react";

import { Icon } from "./Icon";

interface ActionFeedbackProps {
  /** What can be done next about this message. */
  action?: ReactNode;
  className?: string;
  floating?: boolean;
  focusOnChange?: boolean;
  message?: string | null;
  onDismiss?: () => void;
  /** Decorative drawing shown in place of the symbol. */
  scene?: ReactNode;
  tone: "error" | "info" | "success";
}

export function ActionFeedback({
  action,
  className = "",
  floating = false,
  focusOnChange = false,
  message,
  onDismiss,
  scene,
  tone,
}: ActionFeedbackProps) {
  const feedbackRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (message && focusOnChange) {
      // A floating message is always in view. Any other may be off screen.
      feedbackRef.current?.focus({ preventScroll: floating });
    }
  }, [floating, focusOnChange, message]);

  if (!message) return null;

  const error = tone === "error";
  return (
    <div
      aria-atomic="true"
      aria-live={error ? "assertive" : "polite"}
      className={`reveal flex gap-3 rounded-xl border p-4 text-base ${
        scene ? "flex-wrap items-center" : "items-start"
      } ${
        floating
          ? "fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 max-h-[min(50vh,20rem)] overflow-auto shadow-lg md:left-auto md:max-w-xl"
          : "relative"
      } ${
        error
          ? "border-danger-border bg-danger-surface text-danger-text"
          : tone === "info"
            ? "border-line bg-surface text-text"
            : "border-success-border bg-success-surface text-success-text"
      } ${className}`}
      ref={feedbackRef}
      role={error ? "alert" : "status"}
      tabIndex={focusOnChange ? -1 : undefined}
    >
      {scene ??
        (tone !== "info" && (
          <Icon
            className="mt-0.5 shrink-0"
            name={error ? "alert-triangle" : "check"}
            size={20}
          />
        ))}
      <div className={`min-w-0 flex-1 break-words ${scene ? "basis-48" : ""}`}>
        <p>{message}</p>
        {action && <div className="mt-2">{action}</div>}
      </div>
      {onDismiss && (
        <button
          aria-label="Fechar mensagem"
          className="min-h-10 shrink-0 rounded-lg px-2 font-bold underline underline-offset-4 focus:outline-none focus-visible:ring-3 focus-visible:ring-focus"
          onClick={onDismiss}
          type="button"
        >
          Fechar
        </button>
      )}
    </div>
  );
}
