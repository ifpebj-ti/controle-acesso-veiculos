import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";

import { Button } from "../../components/ui/Button";
import { Icon } from "../../components/ui/Icon";
import { TextField } from "../../components/ui/TextField";
import { filterDriversByName } from "../institutional-drivers";
import { PaperTextField } from "./PaperFields";
import { authorLimit } from "./paperAuthor";
import type { PaperAuthors } from "./usePaperAuthors";

const inputId = "paper-author";
const label = "Quem anotou na folha";

interface PaperAuthorFieldProps {
  authors: PaperAuthors;
  error?: string;
  onChange: (author: string, isOther: boolean) => void;
  /** The person is not in the list, so the name is only text. */
  other: boolean;
  value: string;
}

/** Who wrote the sheet: a person of the gatehouse, or any other name. */
export function PaperAuthorField({
  authors,
  error,
  onChange,
  other,
  value,
}: PaperAuthorFieldProps) {
  const fromList = authors.options.length > 0 && !other;
  const focused = useRef(false);
  const shownFromList = useRef(fromList);

  // The list may arrive, or be left, while the person is in the field. The
  // input is another one then, so it takes the focus and the end of the text.
  useLayoutEffect(() => {
    if (shownFromList.current === fromList) return;
    shownFromList.current = fromList;
    if (!focused.current) return;
    const input = document.getElementById(inputId) as HTMLInputElement | null;
    input?.focus();
    input?.setSelectionRange(input.value.length, input.value.length);
  }, [fromList]);

  return (
    <div
      className="min-w-0"
      onBlur={() => (focused.current = false)}
      onFocus={() => (focused.current = true)}
    >
      {fromList ? (
        <AuthorCombobox
          error={error}
          onChange={onChange}
          options={authors.options}
          value={value}
        />
      ) : (
        <PaperTextField
          error={error}
          help={
            authors.status === "error"
              ? "A lista de nomes não abriu. Escreva o nome de quem anotou."
              : "O nome de quem escreveu no papel, não o seu."
          }
          id={inputId}
          label={label}
          maxLength={authorLimit}
          onChange={(event) => onChange(event.target.value, other)}
          value={value}
        />
      )}
      {authors.status === "error" && (
        <Button
          className="mt-2"
          onClick={() => {
            // This button leaves the screen. The name can still be typed.
            document.getElementById(inputId)?.focus();
            authors.retry();
          }}
          variant="secondary"
        >
          Tentar de novo
        </Button>
      )}
      {other && authors.options.length > 0 && (
        <Button
          className="mt-2"
          onClick={() => {
            // Safari does not focus a clicked button.
            focused.current = true;
            onChange("", false);
          }}
          variant="secondary"
        >
          Escolher da lista
        </Button>
      )}
    </div>
  );
}

function AuthorCombobox({
  error,
  onChange,
  options,
  value,
}: Pick<PaperAuthorFieldProps, "error" | "onChange" | "value"> & {
  options: PaperAuthors["options"];
}) {
  const listId = `paper-authors-${useId().replaceAll(":", "")}`;
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const chosen = options.some((option) => option.value === value);
  // With a person already chosen, the list opens whole to change it.
  const matches = chosen ? options : filterDriversByName(options, value);
  const optionId = (index: number) => `${listId}-${index}`;
  const expanded = open ? activeIndex : -1;

  useEffect(() => {
    if (expanded >= 0)
      document
        .getElementById(`${listId}-${expanded}`)
        ?.scrollIntoView?.({ block: "nearest" });
  }, [expanded, listId]);

  function close() {
    setOpen(false);
    setActiveIndex(-1);
  }

  /** The option after the last person is the free text. */
  function choose(index: number) {
    close();
    if (index < matches.length) onChange(matches[index].value, false);
    else onChange(chosen ? "" : value, true);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") close();
    else if (event.key === "Enter" && open) {
      // Chooses instead of sending the form.
      event.preventDefault();
      if (!event.repeat && activeIndex >= 0) choose(activeIndex);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const count = matches.length + 1;
      const step = event.key === "ArrowDown" ? 1 : -1;
      setOpen(true);
      setActiveIndex((current) =>
        current < 0
          ? step > 0
            ? 0
            : count - 1
          : (current + step + count) % count,
      );
    }
  }

  return (
    <>
      <label className="field-label" htmlFor={inputId}>
        {label} <span className="text-danger-text">*</span>
      </label>
      <div className="relative mt-2">
        <TextField
          aria-activedescendant={
            open && activeIndex >= 0 ? optionId(activeIndex) : undefined
          }
          aria-autocomplete="list"
          aria-controls={open ? listId : undefined}
          aria-describedby={`${inputId}-help${error ? ` ${inputId}-error` : ""}`}
          aria-expanded={open}
          aria-invalid={Boolean(error)}
          aria-required
          autoComplete="off"
          className="pr-11"
          id={inputId}
          maxLength={authorLimit}
          onBlur={() => {
            close();
            // A whole name typed by hand is the same choice.
            const typed = value.trim().toLocaleLowerCase("pt-BR");
            const same = options.find(
              (option) => option.value.toLocaleLowerCase("pt-BR") === typed,
            );
            if (same && !chosen) onChange(same.value, false);
          }}
          onChange={(event) => {
            onChange(event.target.value, false);
            setOpen(true);
            setActiveIndex(event.target.value.trim() ? 0 : -1);
          }}
          onClick={() => setOpen(true)}
          onKeyDown={handleKeyDown}
          role="combobox"
          spellCheck={false}
          value={value}
        />
        <Icon
          aria-hidden="true"
          className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2"
          name="chevron-down"
          size={19}
        />
        {open && (
          <ul
            aria-label="Pessoas da portaria"
            className="absolute z-20 mt-2 max-h-72 w-full overflow-y-auto rounded-xl border border-line bg-surface-raised p-1.5 shadow-lg shadow-shadow"
            id={listId}
            role="listbox"
          >
            {[...matches, null].map((option, index) => (
              <li
                aria-selected={activeIndex === index}
                className={`min-h-12 cursor-pointer rounded-lg px-3 py-2.5 text-base text-text [overflow-wrap:anywhere] ${
                  activeIndex === index ? "bg-surface-subtle" : ""
                }`}
                id={optionId(index)}
                key={option?.value ?? "other"}
                onClick={() => choose(index)}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActiveIndex(index)}
                role="option"
              >
                {option ? (
                  <>
                    <span className="font-semibold">{option.name}</span>
                    <span className="text-text-muted"> · {option.profile}</span>
                  </>
                ) : (
                  <span className="font-semibold">
                    Outra pessoa: escrever o nome
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className="mt-1.5 text-sm text-text-muted" id={`${inputId}-help`}>
        Quem escreveu no papel, não você. Digite para filtrar.
      </p>
      {error && (
        <p className="mt-1.5 text-sm text-danger-text" id={`${inputId}-error`}>
          {error}
        </p>
      )}
    </>
  );
}
