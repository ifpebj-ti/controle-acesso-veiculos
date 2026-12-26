import { auditStateRows } from "../model/auditPresentation";
import type { AuditEntry } from "../types";

/** Compares what was stored before and after the action. */
export function AuditStateDetails({ entry }: { entry: AuditEntry }) {
  const rows = auditStateRows(entry.previousState, entry.newState);
  if (rows.length === 0) return null;

  return (
    <>
      <h4 className="audit-entry__data-title">Dados gravados</h4>
      <dl className="audit-entry__facts">
        {rows.map(({ after, before, key, label }) => (
          <div key={key}>
            <dt>{label}</dt>
            {before !== undefined && before !== after && (
              <dd className="whitespace-pre-wrap">
                <span className="font-normal">Antes: </span>
                {before}
              </dd>
            )}
            {after !== undefined && (
              <dd className="whitespace-pre-wrap">
                {before !== undefined && before !== after && (
                  <span className="font-normal">Depois: </span>
                )}
                {after}
              </dd>
            )}
          </div>
        ))}
      </dl>
    </>
  );
}
