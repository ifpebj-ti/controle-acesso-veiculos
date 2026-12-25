import { useRef, type KeyboardEvent, type Ref } from "react";

import { Icon, type IconName } from "./Icon";

export interface Choice<Value extends string> {
  icon?: IconName;
  value: Value;
}

interface ChoiceGroupProps<Value extends string> {
  /** A second tap on the chosen option leaves the field empty again. */
  clearable?: boolean;
  describedBy?: string;
  firstOptionRef?: Ref<HTMLButtonElement>;
  invalid?: boolean;
  labelledBy: string;
  onBlur?: () => void;
  /** Arrow keys choose while moving, so focus must stay in the group. */
  onSelect: (value: Value | "", byArrowKey: boolean) => void;
  options: readonly Choice<Value>[];
  value: Value | "";
}

/** Every option in sight, chosen with one tap or with the arrow keys. */
export function ChoiceGroup<Value extends string>({
  clearable = false,
  describedBy,
  firstOptionRef,
  invalid,
  labelledBy,
  onBlur,
  onSelect,
  options,
  value,
}: ChoiceGroupProps<Value>) {
  const group = useRef<HTMLDivElement>(null);
  const withIcons = options.some((option) => option.icon);

  function handleKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    if (event.key === "Enter") {
      // Like a native radio: Enter on the chosen option submits the form.
      // The button is used so that a pending submission still blocks a repeat.
      if (event.repeat) event.preventDefault();
      else if (value === options[index].value) {
        event.preventDefault();
        event.currentTarget.form
          ?.querySelector<HTMLButtonElement>('button[type="submit"]')
          ?.click();
      }
      return;
    }

    const last = options.length - 1;
    const target = {
      ArrowDown: index === last ? 0 : index + 1,
      ArrowLeft: index === 0 ? last : index - 1,
      ArrowRight: index === last ? 0 : index + 1,
      ArrowUp: index === 0 ? last : index - 1,
      End: last,
      Home: 0,
    }[event.key];
    if (target === undefined) return;

    event.preventDefault();
    onSelect(options[target].value, true);
    const buttons =
      group.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]');
    buttons?.[target].focus();
  }

  return (
    <div
      aria-describedby={describedBy}
      aria-labelledby={labelledBy}
      className="choice-group"
      data-icons={withIcons || undefined}
      ref={group}
      role="radiogroup"
    >
      {options.map((option, index) => {
        const selected = value === option.value;
        return (
          <button
            aria-checked={selected}
            aria-describedby={describedBy}
            aria-invalid={invalid}
            className="choice"
            key={option.value}
            onBlur={onBlur}
            onClick={() =>
              onSelect(clearable && selected ? "" : option.value, false)
            }
            onKeyDown={(event) => handleKeyDown(event, index)}
            ref={index === 0 ? firstOptionRef : undefined}
            role="radio"
            tabIndex={selected || (!value && index === 0) ? 0 : -1}
            type="button"
          >
            {option.icon && <Icon name={option.icon} size={40} />}
            {option.value}
          </button>
        );
      })}
    </div>
  );
}
