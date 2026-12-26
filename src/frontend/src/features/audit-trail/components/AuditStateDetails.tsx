import { auditStateFields } from "../model/auditPresentation";
import type { JsonValue } from "../types";

export function AuditStateDetails({
  entity,
  label,
  value,
}: {
  entity: string;
  label: string;
  value: JsonValue | null;
}) {
  const fields = auditStateFields(entity, value);
  return (
    <details className="audit-entry__disclosure">
      <summary>{label}</summary>
      {value === null ? (
        <p className="text-ink-soft">Não informado</p>
      ) : (
        <>
          {fields.length > 0 ? (
            <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
              {fields.map((field) => (
                <div className="min-w-0" key={field.key}>
                  <dt className="font-semibold text-ink">{field.label}</dt>
                  <dd className="text-ink-soft">{field.value}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-ink-soft">
              Conteúdo disponível nos dados originais.
            </p>
          )}
          <details className="audit-entry__disclosure mt-2">
            <summary>
              Dados originais — {label.toLocaleLowerCase("pt-BR")}
            </summary>
            <pre
              aria-label={`Dados originais — ${label.toLocaleLowerCase("pt-BR")}`}
              className="audit-entry__raw mt-1 rounded-lg bg-surface-subtle p-3 text-xs text-ink"
              tabIndex={0}
            >
              {JSON.stringify(value, null, 2)}
            </pre>
          </details>
        </>
      )}
    </details>
  );
}
