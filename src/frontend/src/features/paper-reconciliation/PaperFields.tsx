import type { ComponentProps } from "react";

import { TextField } from "../../components/ui/TextField";
import { formatTimeInput } from "./paperTime";

type InputProps = ComponentProps<"input"> & {
  error?: string;
  help?: string;
  id: string;
  label: string;
  optional?: boolean;
};

export function PaperTextField({
  className = "",
  error,
  help,
  id,
  label,
  optional = false,
  ...props
}: InputProps) {
  const described = [help && `${id}-help`, error && `${id}-error`]
    .filter(Boolean)
    .join(" ");
  return (
    <div className={`min-w-0 ${className}`}>
      <label className="field-label" htmlFor={id}>
        {label}{" "}
        {optional ? (
          <span className="font-normal text-text-muted">(opcional)</span>
        ) : (
          <span className="text-danger-text">*</span>
        )}
      </label>
      <TextField
        {...props}
        aria-describedby={described || undefined}
        aria-invalid={Boolean(error)}
        aria-required={!optional}
        autoComplete="off"
        className="mt-2"
        id={id}
      />
      {help && (
        <p className="mt-1.5 text-sm text-text-muted" id={`${id}-help`}>
          {help}
        </p>
      )}
      {error && (
        <p className="mt-1.5 text-sm text-danger-text" id={`${id}-error`}>
          {error}
        </p>
      )}
    </div>
  );
}

/** Four digits on the number keys. The phone clock would need more taps. */
export function PaperTimeField(props: InputProps) {
  return (
    <PaperTextField
      {...props}
      inputMode="numeric"
      maxLength={5}
      onInput={(event) => {
        event.currentTarget.value = formatTimeInput(event.currentTarget.value);
      }}
      placeholder="Ex.: 07:10"
    />
  );
}
