import { useRef, useState } from "react";
import { Link } from "react-router-dom";

import { ActionFeedback } from "../../components/ui/ActionFeedback";
import { Button } from "../../components/ui/Button";
import { PaperIncidentForm } from "./PaperIncidentForm";
import type { PaperIncident } from "./paperReconciliationService";
import { describePeriod } from "./paperTime";
import type { usePaperIncidents } from "./usePaperIncidents";
import { hasPaperIntent } from "./usePaperIntent";

const recentSheets = 2;

/** The sheets kept in the drawer. The gatehouse types only registered ones. */
export function PaperIncidentsSection({
  canManage,
  onRegistered,
  onRetry,
  result,
  userId,
}: {
  canManage: boolean;
  onRegistered: (incident: PaperIncident) => void;
  onRetry: () => void;
  result: ReturnType<typeof usePaperIncidents>["result"];
  userId: number;
}) {
  const [open, setOpen] = useState(
    () => canManage && hasPaperIntent("incident", String(userId)),
  );
  const [registered, setRegistered] = useState<PaperIncident | null>(null);
  const [showAll, setShowAll] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);

  function close() {
    setOpen(false);
    window.requestAnimationFrame(() => trigger.current?.focus());
  }

  const incidents = result.status === "ready" ? result.incidents : [];
  const shown = showAll ? incidents : incidents.slice(0, recentSheets);

  return (
    <section
      aria-labelledby="paper-sheets-title"
      className="rounded-xl border border-line bg-surface p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 basis-60">
          <h2 className="text-lg font-bold text-text" id="paper-sheets-title">
            Folhas cadastradas
          </h2>
          {canManage && (
            <p className="text-sm text-text-muted">
              Cadastre a folha para a portaria poder digitar.
            </p>
          )}
        </div>
        {canManage && !open && (
          <Button
            onClick={() => {
              setRegistered(null);
              setOpen(true);
            }}
            ref={trigger}
            variant="secondary"
          >
            Cadastrar folha
          </Button>
        )}
      </div>

      {open && (
        <PaperIncidentForm
          onCancel={close}
          onRegistered={(incident) => {
            onRegistered(incident);
            setRegistered(incident);
            close();
          }}
          userId={userId}
        />
      )}
      <ActionFeedback
        className="mt-4"
        message={
          registered &&
          `Cadastrada: ${registered.paperReference}. A portaria já pode digitar as linhas.`
        }
        tone="success"
      />

      {result.status === "loading" && (
        <p className="mt-4 text-sm text-text-muted" role="status">
          Buscando as folhas…
        </p>
      )}
      {result.status === "error" && (
        <div className="mt-4 flex flex-wrap items-center gap-3" role="alert">
          <p className="text-sm text-danger-text">{result.message}</p>
          <Button onClick={onRetry} variant="secondary">
            Buscar folhas de novo
          </Button>
        </div>
      )}
      {result.status === "ready" && incidents.length === 0 && (
        <p className="mt-4 text-sm text-text-muted">
          Nenhuma folha cadastrada ainda.
        </p>
      )}
      {shown.length > 0 && (
        <ul className="mt-4 divide-y divide-line border-t border-line">
          {shown.map((incident) => (
            <li
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2"
              key={incident.incidentId}
            >
              <span className="min-w-0 flex-1 basis-60 [overflow-wrap:anywhere]">
                <strong className="text-text">{incident.paperReference}</strong>{" "}
                <span className="text-sm text-text-muted">
                  {describePeriod(incident)} ·{" "}
                  {incident.lastLineNumber
                    ? `digitada até a linha ${incident.lastLineNumber}`
                    : "nenhuma linha digitada"}
                </span>
              </span>
              {canManage && (
                <Link
                  className="inline-flex min-h-11 items-center font-semibold text-text underline underline-offset-4"
                  to={`/contingencia/transcricoes/nova?folha=${incident.incidentId}`}
                >
                  Digitar linhas{" "}
                  <span className="sr-only">
                    da folha {incident.paperReference}
                  </span>
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
      {incidents.length > shown.length && (
        <Button
          className="mt-3"
          onClick={() => setShowAll(true)}
          variant="secondary"
        >
          Ver todas ({incidents.length})
        </Button>
      )}
    </section>
  );
}
