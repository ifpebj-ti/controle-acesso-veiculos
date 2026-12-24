import { isEntrySuggestionCurrent as unexpired } from "../../person-preregistration/model/entrySuggestionExpiry";
import { useEffect, useId, useRef, useState } from "react";

import {
  formatVehiclePlateInput,
  isValidVehiclePlate,
} from "../../vehicle-plates/vehiclePlate";
import { Button } from "../../../components/ui/Button";
import { Icon } from "../../../components/ui/Icon";
import { TextField } from "../../../components/ui/TextField";
import { searchEntrySuggestions } from "../../person-preregistration/services/campusDriversService";
import { affiliationLabel } from "../../person-preregistration/model/preregistrationPresentation";
import type { EntrySuggestion as AccessEntryCandidate } from "../../person-preregistration/schemas/campusDriverSchemas";

type SearchStatus = "idle" | "loading" | "ready" | "empty" | "error";

interface EntryCandidateSearchProps {
  onClear: () => void;
  onSelect: (candidate: AccessEntryCandidate) => void;
  selectedCandidate: AccessEntryCandidate | null;
  onReusePlate?: (plate: string) => void;
  onExpire?: () => void;
  autoFocus?: boolean;
}

const debounceMilliseconds = 350;

function describeVehicle(candidate: AccessEntryCandidate) {
  return candidate.vehicleType ?? "Tipo do veículo não informado";
}
function sourceLabel(candidate: AccessEntryCandidate) {
  return candidate.source === "CampusRegistration"
    ? `Pré-cadastro conferido · ${affiliationLabel(candidate.affiliation ?? "")}`
    : "Retorno registrado por você hoje";
}

export function EntryCandidateSearch({
  onClear,
  onReusePlate,
  onExpire,
  onSelect,
  selectedCandidate,
  autoFocus = true,
}: EntryCandidateSearchProps) {
  const generatedId = useId().replaceAll(":", "");
  const inputId = `entry-candidate-search-${generatedId}`;
  const listId = `entry-candidate-results-${generatedId}`;
  const guidanceId = `entry-candidate-guidance-${generatedId}`;
  const statusId = `entry-candidate-status-${generatedId}`;
  const requestId = useRef(0);
  const focusSequence = useRef(0);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<AccessEntryCandidate[]>([]);
  const [status, setStatus] = useState<SearchStatus>("idle");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const normalizedQuery = query.trim();
  const [expiryNotice, setExpiryNotice] = useState("");
  useEffect(() => {
    const expiring = [
      ...results,
      ...(selectedCandidate ? [selectedCandidate] : []),
    ]
      .filter((item) => item.source === "SameDayVisit" && item.expiresAtUtc)
      .map((item) => Date.parse(item.expiresAtUtc!));
    if (!expiring.length) return;
    const timer = window.setTimeout(
      () => {
        requestId.current++;
        setResults((current) => current.filter(unexpired));
        setActiveIndex(-1);
        if (selectedCandidate && !unexpired(selectedCandidate)) {
          (onExpire ?? onClear)();
          setQuery("");
          setOpen(false);
          setStatus("idle");
        }
        setExpiryNotice(
          "As sugestões diárias expiraram. Faça uma nova busca e confira os dados.",
        );
      },
      Math.max(0, Math.min(...expiring) - Date.now() + 1),
    );
    return () => window.clearTimeout(timer);
  }, [results, selectedCandidate, onExpire, onClear]);

  useEffect(
    () => () => {
      focusSequence.current += 1;
    },
    [],
  );

  useEffect(() => {
    if (normalizedQuery.length < 3 || normalizedQuery.length > 80) {
      return;
    }

    const currentRequest = ++requestId.current;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setStatus("loading");
      setResults([]);
      setActiveIndex(-1);

      try {
        const candidates = await searchEntrySuggestions(
          normalizedQuery,
          controller.signal,
        );
        if (controller.signal.aborted || requestId.current !== currentRequest)
          return;
        const current = candidates.filter(unexpired);
        setResults(current);
        setStatus(current.length > 0 ? "ready" : "empty");
        setOpen(true);
      } catch {
        if (controller.signal.aborted || requestId.current !== currentRequest) {
          return;
        }
        setResults([]);
        setStatus("error");
        setOpen(true);
      }
    }, debounceMilliseconds);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [normalizedQuery]);

  function selectCandidate(candidate: AccessEntryCandidate) {
    if (!unexpired(candidate)) {
      setResults((current) => current.filter(unexpired));
      return;
    }
    requestId.current++;
    const selectionFocus = ++focusSequence.current;
    onSelect(candidate);
    setQuery("");
    setResults([]);
    setStatus("idle");
    setOpen(false);
    setActiveIndex(-1);
    window.requestAnimationFrame(() =>
      window.requestAnimationFrame(() => {
        if (
          selectionFocus === focusSequence.current &&
          document.activeElement === document.getElementById(inputId)
        ) {
          document.getElementById("plate")?.focus();
        }
      }),
    );
  }

  function handleQueryChange(value: string) {
    focusSequence.current += 1;
    requestId.current++;
    setExpiryNotice("");
    setResults([]);
    setStatus("idle");
    setActiveIndex(-1);
    setQuery(value);
    setOpen(true);
    if (value.trim().length < 3 || value.trim().length > 80) {
      requestId.current += 1;
      setResults([]);
      setStatus("idle");
      setActiveIndex(-1);
    }
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.preventDefault();
      if (status === "ready" && open && activeIndex >= 0) {
        selectCandidate(results[activeIndex]);
      }
      return;
    }

    if (event.key === "Escape") {
      setOpen(false);
      setActiveIndex(-1);
      return;
    }
    if (status !== "ready" || results.length === 0) return;

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      setActiveIndex((current) => {
        if (event.key === "ArrowDown") return (current + 1) % results.length;
        return current <= 0 ? results.length - 1 : current - 1;
      });
      return;
    }
  }

  const activeOptionId =
    open && activeIndex >= 0
      ? `${listId}-option-${results[activeIndex]?.vehicleId}-${results[activeIndex]?.personId}`
      : undefined;
  const statusMessage =
    status === "loading"
      ? "Buscando veículos e condutores…"
      : status === "empty"
        ? "Nenhum resultado encontrado. Continue preenchendo manualmente."
        : status === "error"
          ? ""
          : status === "ready"
            ? `${results.length} ${results.length === 1 ? "resultado encontrado" : "resultados encontrados"}.`
            : normalizedQuery.length > 0 && normalizedQuery.length < 3
              ? "Digite pelo menos 3 caracteres para buscar."
              : "";

  return (
    <section
      aria-labelledby={`${inputId}-title`}
      className="rounded-xl border border-success-border bg-success-surface p-4 sm:p-5"
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="grid size-11 shrink-0 place-items-center rounded-xl bg-surface text-primary"
        >
          <Icon name="search" size={23} />
        </span>
        <div className="min-w-0">
          <h3 className="text-lg font-bold text-text" id={`${inputId}-title`}>
            Buscar cadastro anterior
          </h3>
          <p className="mt-1 text-sm leading-6 text-ink-soft" id={guidanceId}>
            Digite ao menos 3 caracteres da placa ou do nome. Se não encontrar,
            preencha os campos normalmente.
          </p>
        </div>
      </div>
      <label className="sr-only" htmlFor={inputId}>
        Buscar por placa ou nome do condutor
      </label>
      <div className="relative mt-4 sm:ml-14">
        <TextField
          aria-activedescendant={activeOptionId}
          aria-autocomplete="list"
          aria-controls={listId}
          aria-describedby={`${guidanceId} ${statusId}`}
          aria-expanded={open && status === "ready"}
          autoFocus={autoFocus}
          autoComplete="off"
          id={inputId}
          maxLength={80}
          onBlur={() => setOpen(false)}
          onChange={(event) => handleQueryChange(event.target.value)}
          onFocus={() => {
            focusSequence.current += 1;
            setOpen(true);
          }}
          onPointerDown={() => {
            focusSequence.current += 1;
          }}
          onKeyDown={handleKeyDown}
          placeholder="Ex.: DEM-1A23 ou Pessoa de demonstração"
          role="combobox"
          type="search"
          value={query}
        />

        {open && status === "ready" && (
          <ul
            className="absolute z-20 mt-2 max-h-80 w-full overflow-y-auto rounded-xl border border-border bg-surface p-2 shadow-lg"
            id={listId}
            role="listbox"
          >
            {results.map((candidate, index) => {
              const optionId = `${listId}-option-${candidate.vehicleId}-${candidate.personId}`;
              return (
                <li
                  aria-selected={activeIndex === index}
                  className={`cursor-pointer rounded-xl px-3 py-3 text-left outline-none transition ${
                    activeIndex === index
                      ? "bg-surface-subtle"
                      : "hover:bg-surface-subtle"
                  }`}
                  id={optionId}
                  key={`${candidate.vehicleId}-${candidate.personId}`}
                  onClick={() => selectCandidate(candidate)}
                  onMouseEnter={() => setActiveIndex(index)}
                  onMouseDown={(event) => event.preventDefault()}
                  role="option"
                >
                  <span className="flex flex-wrap items-baseline gap-x-2 text-ink">
                    <strong>{candidate.plate}</strong>
                    <span>{candidate.driverName}</span>
                  </span>
                  <span className="mt-1 block text-sm text-ink-soft">
                    {describeVehicle(candidate)} · {sourceLabel(candidate)}
                    {candidate.hasOpenAccess && " · Acesso já em aberto"}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <p aria-live="polite" className="sr-only" id={statusId} role="status">
        {statusMessage}
      </p>

      <p aria-atomic="true" aria-live="assertive" className="sr-only">
        {selectedCandidate && (
          <>
            {selectedCandidate.plate} e {selectedCandidate.driverName}{" "}
            selecionados para conferência. Atenção: os dados recuperados não
            autorizam automaticamente a entrada.
          </>
        )}
      </p>

      {expiryNotice && (
        <p className="mt-3 text-sm text-text-muted" role="status">
          {expiryNotice}
        </p>
      )}
      {status === "empty" && (
        <p className="mt-3 text-sm text-ink-soft">{statusMessage}</p>
      )}
      {status === "error" && (
        <div
          className="mt-3 rounded-xl border border-warning-border bg-warning-surface p-3 text-sm text-warning-text"
          role="alert"
        >
          Não foi possível realizar a busca. Continue preenchendo manualmente ou
          tente outra vez.
        </div>
      )}

      {onReusePlate &&
        !selectedCandidate &&
        (status === "empty" || status === "error") &&
        isValidVehiclePlate(normalizedQuery) && (
          <Button
            className="mt-3"
            type="button"
            variant="secondary"
            onClick={() => {
              onReusePlate(formatVehiclePlateInput(normalizedQuery));
              handleQueryChange("");
              setOpen(false);
            }}
          >
            Usar placa {formatVehiclePlateInput(normalizedQuery)}
          </Button>
        )}

      {selectedCandidate && (
        <div className="mt-4 rounded-xl border border-border-strong bg-surface p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-bold text-ink">
                {selectedCandidate.plate} · {selectedCandidate.driverName}
              </p>
              <p className="mt-1 text-sm text-ink-soft">
                {sourceLabel(selectedCandidate)}
              </p>
              {selectedCandidate.previousObjective && (
                <p className="mt-1 text-sm text-text-muted">
                  Objetivo anterior: {selectedCandidate.previousObjective}
                </p>
              )}
              <p className="mt-1 text-sm text-ink-soft">
                Dados recuperados para conferência. A seleção não autoriza a
                entrada automaticamente.
              </p>
            </div>
            <Button onClick={onClear} type="button" variant="secondary">
              Usar preenchimento manual
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
