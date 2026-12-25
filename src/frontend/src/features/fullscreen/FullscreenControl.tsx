import { useId } from "react";
import { ActionFeedback } from "../../components/ui/ActionFeedback";
import { Button } from "../../components/ui/Button";
import { Icon } from "../../components/ui/Icon";
import type { FullscreenController } from "./useFullscreen";

export function FullscreenControl({
  fullscreen,
  className = "",
  presentation = "button",
  showError = true,
}: {
  fullscreen: FullscreenController;
  className?: string;
  /** "floating" and "icon" show only the symbol. */
  presentation?: "button" | "floating" | "icon" | "sidebar";
  showError?: boolean;
}) {
  const hintId = useId();
  const compact = presentation !== "button";
  const sidebar = presentation === "sidebar";
  const floating = presentation === "floating";
  const actionName = fullscreen.active
    ? "Sair da tela cheia"
    : "Entrar em tela cheia";
  if (!fullscreen.available) return null;
  return (
    <div className={className} data-fullscreen-control="">
      <Button
        aria-label={
          floating
            ? fullscreen.active
              ? "Desativar tela cheia"
              : "Ativar tela cheia"
            : compact
              ? actionName
              : undefined
        }
        title={compact ? actionName : undefined}
        aria-describedby={hintId}
        aria-pressed={fullscreen.active}
        aria-busy={fullscreen.pending}
        aria-disabled={fullscreen.pending}
        className={`${floating ? "shell-icon-button size-12 shrink-0 shadow-lg shadow-shadow" : sidebar ? "sidebar-fullscreen" : compact ? "sidebar-icon-button" : "w-full"} ${fullscreen.pending ? "opacity-60" : ""}`}
        onClick={() => void fullscreen.toggle()}
        variant="secondary"
      >
        <Icon
          className="shrink-0"
          name={fullscreen.active ? "minimize" : "maximize"}
          size={compact ? 22 : 20}
        />
        {sidebar ? (
          <span aria-hidden="true" className="sidebar-label">
            {fullscreen.active ? "Sair da tela cheia" : "Tela cheia"}
          </span>
        ) : (
          !compact && actionName
        )}
      </Button>
      <p
        id={hintId}
        className={compact ? "sr-only" : "mt-2 text-xs text-text-muted"}
      >
        {fullscreen.active
          ? "Para voltar, use este botão ou Esc."
          : "Use toda a tela para trabalhar com mais espaço."}
      </p>
      {showError && (
        <div
          className={
            compact
              ? `absolute bottom-16 z-10 ${floating ? "right-0 w-[min(24rem,calc(100vw-2rem))]" : "inset-x-4"}`
              : ""
          }
        >
          <ActionFeedback
            className={compact ? "text-sm" : "mt-2 text-sm"}
            message={fullscreen.error}
            tone="error"
          />
        </div>
      )}
    </div>
  );
}
