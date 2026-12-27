import { useState } from "react";

import { SelectField } from "../../../components/ui/SelectField";
import { Button } from "../../../components/ui/Button";
import {
  auditActionLabels,
  auditSubjectOptions,
} from "../model/auditPresentation";
import { auditActions, type AuditTrailFilters } from "../types";
import type { AuditTrailFilterErrors } from "../types";

const fieldClass =
  "mt-2 min-h-11 w-full rounded-xl border border-border bg-surface px-3 text-sm text-ink outline-none focus:border-primary focus:ring-3 focus:ring-primary/15 disabled:opacity-60";

// The system deactivates instead of deleting, so this filter never finds any.
const filterActions = auditActions.filter((action) => action !== "Exclusao");

function optionalPositiveInteger(value: string) {
  return value === "" ? undefined : Number(value);
}

function describedBy(...ids: Array<string | false | undefined>) {
  return ids.filter(Boolean).join(" ") || undefined;
}

interface AuditTrailFiltersProps {
  allSubjects: boolean;
  disabled: boolean;
  draft: AuditTrailFilters;
  errors: AuditTrailFilterErrors;
  onApply: () => void;
  onChange: (next: AuditTrailFilters) => void;
  onClear: () => void;
}

export function AuditTrailFilters({
  allSubjects,
  disabled,
  draft,
  errors,
  onApply,
  onChange,
  onClear,
}: AuditTrailFiltersProps) {
  const periodDescription = describedBy(
    "audit-period-hint",
    errors.period && "audit-period-error",
  );
  const actorDescription = describedBy(errors.actor && "audit-actor-error");

  const [moreOpen, setMoreOpen] = useState(false);
  const moreInUse = [
    draft.entity || undefined,
    draft.recordId,
    draft.systemOnly,
    draft.actorUserId,
  ].filter((value) => value !== undefined).length;
  // A refused field never waits behind a closed section.
  const refused = Boolean(
    errors.entity || errors.recordId || errors.actorUserId || errors.actor,
  );

  return (
    <form
      className="filter-panel grid gap-4 p-4 sm:grid-cols-2 sm:p-5 xl:grid-cols-4"
      onSubmit={(event) => {
        event.preventDefault();
        onApply();
      }}
    >
      <h2 className="font-bold sm:col-span-2 xl:col-span-4">
        Filtros da trilha de auditoria
      </h2>
      <div>
        <label className="text-sm font-semibold" htmlFor="audit-from">
          Início do período
        </label>
        <input
          aria-describedby={periodDescription}
          aria-invalid={Boolean(errors.period)}
          className={fieldClass}
          disabled={disabled}
          id="audit-from"
          onChange={(event) =>
            onChange({ ...draft, fromUtc: event.target.value })
          }
          type="datetime-local"
          value={draft.fromUtc}
        />
      </div>
      <div>
        <label className="text-sm font-semibold" htmlFor="audit-to">
          Fim do período
        </label>
        <input
          aria-describedby={periodDescription}
          aria-invalid={Boolean(errors.period)}
          className={fieldClass}
          disabled={disabled}
          id="audit-to"
          onChange={(event) =>
            onChange({ ...draft, toUtc: event.target.value })
          }
          type="datetime-local"
          value={draft.toUtc}
        />
      </div>
      <div>
        <label className="text-sm font-semibold" htmlFor="audit-action">
          Ação
        </label>
        <SelectField
          aria-describedby={errors.action ? "audit-action-error" : undefined}
          aria-invalid={Boolean(errors.action)}
          className={fieldClass}
          disabled={disabled}
          id="audit-action"
          onValueChange={(value) =>
            onChange({
              ...draft,
              action: value as AuditTrailFilters["action"],
            })
          }
          options={[
            { label: "Todas", value: "" },
            ...filterActions.map((action) => ({
              label: auditActionLabels[action],
              value: action,
            })),
          ]}
          value={draft.action}
        />
        {errors.action && (
          <FieldError id="audit-action-error" message={errors.action} />
        )}
      </div>
      <div className="flex items-end gap-2">
        <Button className="flex-1" disabled={disabled} type="submit">
          Aplicar filtros
        </Button>
        <Button disabled={disabled} onClick={onClear} variant="secondary">
          Limpar
        </Button>
      </div>
      <details
        className="filter-more sm:col-span-2 xl:col-span-4"
        onToggle={(event) => setMoreOpen(event.currentTarget.open)}
        open={moreOpen || refused}
      >
        <summary>
          Mais filtros{moreInUse > 0 && ` (${moreInUse} em uso)`}
        </summary>
        <div className="mt-3 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div>
            <label className="text-sm font-semibold" htmlFor="audit-entity">
              Assunto
            </label>
            <SelectField
              aria-describedby={
                errors.entity ? "audit-entity-error" : undefined
              }
              aria-invalid={Boolean(errors.entity)}
              className={fieldClass}
              disabled={disabled}
              id="audit-entity"
              onValueChange={(entity) => onChange({ ...draft, entity })}
              options={[
                { label: "Todos", value: "" },
                ...auditSubjectOptions(allSubjects),
              ]}
              value={draft.entity}
            />
            {errors.entity && (
              <FieldError id="audit-entity-error" message={errors.entity} />
            )}
          </div>
          <div>
            <label className="text-sm font-semibold" htmlFor="audit-record-id">
              ID do registro
            </label>
            <input
              aria-describedby={
                errors.recordId ? "audit-record-id-error" : undefined
              }
              aria-invalid={Boolean(errors.recordId)}
              className={fieldClass}
              disabled={disabled}
              id="audit-record-id"
              min="1"
              onChange={(event) =>
                onChange({
                  ...draft,
                  recordId: optionalPositiveInteger(event.target.value),
                })
              }
              type="number"
              value={draft.recordId ?? ""}
            />
            {errors.recordId && (
              <FieldError
                id="audit-record-id-error"
                message={errors.recordId}
              />
            )}
          </div>
          <div>
            <label className="text-sm font-semibold" htmlFor="audit-actor-type">
              Origem
            </label>
            <SelectField
              aria-describedby={actorDescription}
              aria-invalid={Boolean(errors.actor)}
              className={fieldClass}
              disabled={disabled}
              id="audit-actor-type"
              onValueChange={(value) =>
                onChange({
                  ...draft,
                  systemOnly: value === "" ? undefined : value === "system",
                })
              }
              options={[
                { label: "Todas", value: "" },
                { label: "Pessoa usuária", value: "human" },
                { label: "Sistema", value: "system" },
              ]}
              value={
                draft.systemOnly === undefined
                  ? ""
                  : draft.systemOnly
                    ? "system"
                    : "human"
              }
            />
          </div>
          <div>
            <label className="text-sm font-semibold" htmlFor="audit-actor-id">
              ID do usuário
            </label>
            <input
              aria-describedby={describedBy(
                errors.actorUserId && "audit-actor-id-error",
                actorDescription,
              )}
              aria-invalid={Boolean(errors.actorUserId || errors.actor)}
              className={fieldClass}
              disabled={disabled}
              id="audit-actor-id"
              min="1"
              onChange={(event) =>
                onChange({
                  ...draft,
                  actorUserId: optionalPositiveInteger(event.target.value),
                })
              }
              type="number"
              value={draft.actorUserId ?? ""}
            />
            {errors.actorUserId && (
              <FieldError
                id="audit-actor-id-error"
                message={errors.actorUserId}
              />
            )}
          </div>
        </div>
      </details>
      <p
        className="text-xs text-ink-soft sm:col-span-2 xl:col-span-4"
        id="audit-period-hint"
      >
        Use a data e a hora do campus. A consulta inicia com os últimos 30 dias
        e aceita intervalos de até 90 dias.
      </p>
      {errors.period && (
        <FieldError id="audit-period-error" message={errors.period} wide />
      )}
      {errors.actor && (
        <FieldError id="audit-actor-error" message={errors.actor} wide />
      )}
      {(errors.page || errors.pageSize) && (
        <FieldError
          id="audit-pagination-error"
          message={errors.page ?? errors.pageSize ?? "A paginação é inválida."}
          wide
        />
      )}
    </form>
  );
}

function FieldError({
  id,
  message,
  wide = false,
}: {
  id: string;
  message: string;
  wide?: boolean;
}) {
  return (
    <p
      className={`mt-1.5 text-sm font-semibold text-red-800 ${wide ? "sm:col-span-2 xl:col-span-4" : ""}`}
      id={id}
      role="alert"
    >
      {message}
    </p>
  );
}
