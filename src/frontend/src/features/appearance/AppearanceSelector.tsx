import { useId } from "react";

import { Icon, type IconName } from "../../components/ui/Icon";
import { withViewTransition } from "../../lib/viewTransition";
import type { AppearancePreference } from "./types";
import { useAppearance } from "./useAppearance";

const options: Array<{
  icon: IconName;
  label: string;
  value: AppearancePreference;
}> = [
  { icon: "sun", label: "Claro", value: "light" },
  { icon: "moon", label: "Escuro", value: "dark" },
];

export function AppearanceSelector({ className = "" }: { className?: string }) {
  const { preference, resolvedTheme, setPreference } = useAppearance();
  const statusId = useId();
  const resolvedThemeLabel = resolvedTheme === "dark" ? "Escuro" : "Claro";

  return (
    <div
      aria-describedby={statusId}
      aria-label="Aparência"
      className={`appearance-selector ${className}`}
      data-theme-choice={resolvedTheme}
      role="group"
    >
      {options.map((option) => (
        <button
          aria-pressed={resolvedTheme === option.value}
          className="appearance-selector-option"
          key={option.value}
          onClick={() => withViewTransition(() => setPreference(option.value))}
          title={`Tema ${option.label.toLocaleLowerCase("pt-BR")}`}
          type="button"
        >
          <Icon name={option.icon} size={18} />
          <span>{option.label}</span>
        </button>
      ))}
      <p aria-live="polite" className="sr-only" id={statusId} role="status">
        Preferência{" "}
        {preference === "system" ? "do dispositivo" : resolvedThemeLabel}. Tema
        aplicado: {resolvedThemeLabel}.
      </p>
    </div>
  );
}
