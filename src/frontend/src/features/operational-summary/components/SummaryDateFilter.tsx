import { useRef } from "react";

import { Button } from "../../../components/ui/Button";
import { Icon } from "../../../components/ui/Icon";
import { TextField } from "../../../components/ui/TextField";
import { formatSummaryDate, parseSummaryDate } from "../summaryDate";

interface SummaryDateFilterProps {
  date: string;
  error: string | null;
  onBlur: () => void;
  onChange: (date: string) => void;
}

export function SummaryDateFilter({
  date,
  error,
  onBlur,
  onChange,
}: SummaryDateFilterProps) {
  const calendar = useRef<HTMLInputElement>(null);
  const supportsPicker =
    typeof HTMLInputElement !== "undefined" &&
    typeof HTMLInputElement.prototype.showPicker === "function";

  return (
    <div className="min-w-0 w-full max-w-full sm:w-auto">
      <label
        className="block text-xs font-bold text-ink-soft"
        htmlFor="summary-date"
      >
        Data do resumo
      </label>
      <div className="mt-1 flex items-start gap-2">
        <TextField
          aria-describedby={
            error ? "summary-date-error" : "summary-date-format"
          }
          aria-invalid={!!error}
          className="min-w-0 text-base sm:w-44"
          id="summary-date"
          inputMode="numeric"
          maxLength={10}
          onBlur={onBlur}
          onChange={(event) =>
            onChange(
              event.target.value
                .replace(/^(\d{2})(\d)/, "$1/$2")
                .replace(/^(\d{2}\/\d{2})(\d)/, "$1/$2"),
            )
          }
          placeholder="dd/mm/aaaa"
          type="text"
          value={date}
        />
        {supportsPicker && (
          <div className="relative shrink-0">
            <Button
              aria-label="Abrir calendário da data do resumo"
              onClick={() => calendar.current?.showPicker()}
              type="button"
              variant="secondary"
            >
              <Icon name="calendar" size={18} />
            </Button>
            <input
              aria-hidden="true"
              className="sr-only"
              onChange={(event) => {
                if (event.target.value) {
                  onChange(formatSummaryDate(event.target.value));
                }
              }}
              ref={calendar}
              tabIndex={-1}
              type="date"
              value={parseSummaryDate(date) ?? ""}
            />
          </div>
        )}
      </div>
      <p className="mt-1 text-xs text-ink-soft" id="summary-date-format">
        Formato dd/mm/aaaa
      </p>
      {error && (
        <p
          className="mt-1 text-xs font-semibold text-danger-text"
          id="summary-date-error"
          role="alert"
        >
          {error}
        </p>
      )}
    </div>
  );
}
