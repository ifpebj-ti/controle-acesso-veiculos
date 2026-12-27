import { Link } from "react-router-dom";

import { ActionFeedback } from "../../../components/ui/ActionFeedback";
import { Button } from "../../../components/ui/Button";
import { Icon } from "../../../components/ui/Icon";
import { formatCampusDateTime } from "../../../lib/campusTime";
import type { ForgottenExit } from "../hooks/useForgottenExit";
import { ExceptionalClosureDialog } from "./ExceptionalClosureDialog";

// Stable so a refused submission can place the cursor here.
export const forgottenExitNoticeId = "forgotten-exit";

/** Goes inside the entry form. Its dialog cannot, because it has its own form. */
export function ForgottenExitNotice({
  className = "",
  forgottenExit,
}: {
  className?: string;
  forgottenExit: ForgottenExit;
}) {
  const { isOpen, lookup, message, openDialog, plate, record, retry } =
    forgottenExit;

  if (!isOpen)
    return (
      <ActionFeedback className={className} message={message} tone="success" />
    );

  const unanswered = lookup !== "idle";
  return (
    <div
      aria-labelledby="forgotten-exit-title"
      className={`reveal flex items-start gap-3 rounded-xl border border-warning-border bg-warning-surface p-4 text-base text-warning-text focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus ${className}`}
      id={forgottenExitNoticeId}
      role="group"
      tabIndex={-1}
    >
      <Icon className="mt-0.5 shrink-0" name="alert-triangle" size={20} />
      <div className="min-w-0 flex-1 break-words">
        <div role="status">
          <p className="font-bold" id="forgotten-exit-title">
            Este veículo ainda consta dentro do campus.
          </p>
          {message && <p className="mt-1 font-semibold">{message}</p>}
          {record && (
            <p className="mt-1">
              Entrou com {record.driverName} em{" "}
              {formatCampusDateTime(record.entryAtUtc)}.
            </p>
          )}
          <p className="mt-1">
            {lookup === "failed"
              ? "Não foi possível consultar a situação agora."
              : record
                ? "Se ele já saiu e ninguém anotou, registre a saída esquecida. O que você preencheu continua aqui."
                : "Buscando a entrada anterior…"}
          </p>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-3">
          {(record || unanswered) && (
            <Button
              aria-disabled={lookup === "loading"}
              onClick={(event) =>
                unanswered ? void retry() : openDialog(event.currentTarget)
              }
            >
              {lookup === "loading"
                ? "Consultando…"
                : unanswered
                  ? "Consultar de novo"
                  : "Registrar a saída esquecida"}
            </Button>
          )}
          <Link
            className="inline-flex min-h-11 items-center font-semibold underline underline-offset-2"
            state={{ plate: record?.plate ?? plate }}
            to="/acessos/abertos"
          >
            Conferir acesso existente
          </Link>
        </div>
      </div>
    </div>
  );
}

export function ForgottenExitDialog({
  forgottenExit: { close, closeDialog, closureValues, selection },
}: {
  forgottenExit: ForgottenExit;
}) {
  if (!selection) return null;
  return (
    <ExceptionalClosureDialog
      initialValues={closureValues}
      onCancel={closeDialog}
      onClosed={closeDialog}
      onConfirm={close}
      record={selection.record}
      returnFocusTo={selection.trigger}
    />
  );
}
