import { isEntrySuggestionCurrent as unexpired } from "../../person-preregistration/model/entrySuggestionExpiry";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";

import {
  formatVehiclePlateInput,
  isValidVehiclePlate,
} from "../../vehicle-plates/vehiclePlate";
import { PlateBadge } from "../../vehicle-plates/PlateBadge";
import { VehicleTypeIndicator } from "./VehicleTypeIndicator";
import { Button } from "../../../components/ui/Button";
import { Icon } from "../../../components/ui/Icon";
import { TextField } from "../../../components/ui/TextField";
import { currentInstant } from "../../../services/serverTime";
import { searchEntrySuggestions } from "../../person-preregistration/services/campusDriversService";
import { affiliationLabel } from "../../person-preregistration/model/preregistrationPresentation";
import type { EntrySuggestion as AccessEntryCandidate } from "../../person-preregistration/schemas/campusDriverSchemas";

type SearchStatus = "idle" | "loading" | "ready" | "empty" | "error";

// Stable so the route and the next entry can place the cursor here.
const inputId = "entry-search";

type ReusableField = "plate" | "driverName";

interface EntryCandidateSearchProps {
  /** Off when the operator starts in another field of the same form. */
  autoFocus?: boolean;
  /** Confirmations shown with the selected person. */
  children?: ReactNode;
  onClear: () => void;
  onSelect: (candidate: AccessEntryCandidate) => void;
  selectedCandidate: AccessEntryCandidate | null;
  onReuse?: (field: ReusableField, value: string) => void;
  reusableFields?: readonly ReusableField[];
  onExpire?: () => void;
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
  autoFocus = true,
  onClear,
  onReuse,
  reusableFields = ["plate", "driverName"],
  onExpire,
  onSelect,
  selectedCandidate,
  children,
}: EntryCandidateSearchProps) {
  const generatedId = useId().replaceAll(":", "");
  const listId = `entry-candidate-results-${generatedId}`;
  const guidanceId = `entry-candidate-guidance-${generatedId}`;
  const statusId = `entry-candidate-status-${generatedId}`;
  const requestId = useRef(0);
  const focusSequence = useRef(0);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<AccessEntryCandidate[]>([]);
  const [status, setStatus] = useState<SearchStatus>("idle");
  const [attempt, setAttempt] = useState(0);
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
      Math.max(0, Math.min(...expiring) - currentInstant() + 1),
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
  }, [attempt, normalizedQuery]);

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
          // The confirmation is the next required action. The plate is filled.
          (
            document.getElementById("current-driver-confirmation") ??
            document.getElementById("plate")
          )?.focus();
        }
      }),
    );
  }

  const reusable = (() => {
    if (!onReuse || selectedCandidate) return null;
    if (status !== "empty" && status !== "error") return null;
    if (isValidVehiclePlate(normalizedQuery)) {
      return reusableFields.includes("plate")
        ? {
            field: "plate" as const,
            label: "Usar placa",
            value: formatVehiclePlateInput(normalizedQuery),
          }
        : null;
    }
    return reusableFields.includes("driverName") &&
      /^\p{L}[\p{L}\p{M}\s'.-]*$/u.test(normalizedQuery)
      ? {
          field: "driverName" as const,
          label: "Usar nome",
          value: normalizedQuery,
        }
      : null;
  })();

  function reuseQuery() {
    if (!reusable) return;
    onReuse?.(reusable.field, reusable.value);
    handleQueryChange("");
    setOpen(false);
  }

  function retrySearch() {
    // This button leaves the screen. The results are chosen from the field.
    document.getElementById(inputId)?.focus();
    setStatus("loading");
    setAttempt((current) => current + 1);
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
      // A key held down must not run through the next steps.
      if (event.repeat) return;
      if (status === "ready" && open) {
        // Typed data is only replaced after the result was highlighted.
        const onlyResult = results.length === 1 && reusableFields.length === 2;
        const candidate =
          results[activeIndex] ?? (onlyResult ? results[0] : null);
        if (candidate) selectCandidate(candidate);
        else setActiveIndex(0);
      } else reuseQuery();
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
        ? reusable
          ? "Nenhum resultado encontrado. Aproveite o que você digitou:"
          : "Nenhum resultado encontrado. Continue preenchendo manualmente."
        : status === "error"
          ? ""
          : status === "ready"
            ? `${results.length} ${results.length === 1 ? "resultado encontrado" : "resultados encontrados"}.`
            : normalizedQuery.length > 0 && normalizedQuery.length < 3
              ? "Digite pelo menos 3 caracteres para buscar."
              : "";

  return (
    <section aria-labelledby={`${inputId}-title`}>
      <div className="entry-search-band">
        <h2 className="font-display text-2xl font-bold" id={`${inputId}-title`}>
          <label htmlFor={inputId}>Buscar por placa ou nome</label>
        </h2>
        <p className="sr-only" id={guidanceId}>
          {open && status === "ready"
            ? "Selecione o condutor para conferir os dados."
            : "A busca começa com 3 caracteres."}
        </p>
        <div className="relative mt-2">
          <Icon
            className="pointer-events-none absolute left-4 top-7 z-10 -translate-y-1/2 text-text-muted"
            name="search"
            size={24}
          />
          <TextField
            aria-activedescendant={activeOptionId}
            aria-label="Buscar por placa ou nome do condutor"
            aria-autocomplete="list"
            aria-controls={listId}
            aria-describedby={`${guidanceId} ${statusId}`}
            aria-expanded={open && status === "ready"}
            autoFocus={autoFocus}
            autoComplete="off"
            className="entry-search-input"
            enterKeyHint="search"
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
            placeholder="Ex.: DEM1A23"
            role="combobox"
            type="search"
            value={query}
          />

          {open && status === "ready" && (
            <ul
              className="absolute z-20 mt-2 max-h-80 w-full overflow-y-auto rounded-xl border border-line bg-surface p-2 shadow-lg"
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
                    <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-lg text-text [overflow-wrap:anywhere]">
                      <PlateBadge plate={candidate.plate} />
                      <span className="font-semibold">
                        {candidate.driverName}
                      </span>
                    </span>
                    <span className="mt-1 block text-sm text-ink-soft [overflow-wrap:anywhere]">
                      {describeVehicle(candidate)} · {sourceLabel(candidate)}
                      {candidate.hasOpenAccess && " · Acesso já em aberto"}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      <p
        aria-live="polite"
        className={
          status === "loading" || status === "empty"
            ? "mt-3 text-sm text-ink-soft"
            : "sr-only"
        }
        id={statusId}
        role="status"
      >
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
      {status === "error" && (
        <div
          className="mt-3 rounded-xl border border-warning-border bg-warning-surface p-3 text-sm text-warning-text"
          role="alert"
        >
          Não foi possível realizar a busca. Continue preenchendo manualmente ou
          tente outra vez.
        </div>
      )}

      {(reusable || status === "error") && (
        <div className="mt-3 flex flex-wrap gap-3">
          {reusable && (
            <Button
              className="max-w-full [overflow-wrap:anywhere]"
              onClick={reuseQuery}
              variant="secondary"
            >
              {reusable.label} {reusable.value}
            </Button>
          )}
          {status === "error" && (
            <Button onClick={retrySearch} variant="secondary">
              Tentar de novo
            </Button>
          )}
        </div>
      )}

      {selectedCandidate && (
        <div className="reveal mt-4 rounded-xl border border-primary bg-surface-subtle p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1 basis-56 [overflow-wrap:anywhere]">
              <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-2">
                <PlateBadge plate={selectedCandidate.plate} />
                <VehicleTypeIndicator
                  iconSize={44}
                  showLabel={false}
                  vehicleType={selectedCandidate.vehicleType}
                />
              </div>
              <p className="text-xl font-bold text-text">
                {selectedCandidate.driverName}
              </p>
              <p className="mt-0.5 text-sm text-ink-soft">
                {sourceLabel(selectedCandidate)}
              </p>
              {selectedCandidate.previousObjective && (
                <p className="mt-0.5 text-sm text-text-muted">
                  Objetivo anterior: {selectedCandidate.previousObjective}
                </p>
              )}
            </div>
            <Button
              className="shrink-0"
              onClick={onClear}
              type="button"
              variant="secondary"
            >
              Limpar seleção
            </Button>
          </div>
          {children}
        </div>
      )}
    </section>
  );
}
