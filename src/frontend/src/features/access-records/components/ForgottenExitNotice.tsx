import { Link } from "react-router-dom";

import { ActionFeedback } from "../../../components/ui/ActionFeedback";
import { Button } from "../../../components/ui/Button";
import { Icon } from "../../../components/ui/Icon";
import {
  formatCampusDateTime,
  formatCampusTime,
} from "../../../lib/campusTime";
import type { ForgottenExit } from "../hooks/useForgottenExit";
import { ExceptionalClosureDialog } from "./ExceptionalClosureDialog";

// Stable so a refused submission can place the cursor here.
export const forgottenExitNoticeId = "forgotten-exit";

function describe({
  isOpen,
  lookup,
  message,
  origin,
  record,
}: ForgottenExit): { details: string[]; title: string } | null {
  if (!isOpen) return null;
  if (record && origin === "own")
    return {
      details: ["O envio anterior chegou ao sistema. Não envie de novo."],
      title: `A entrada já foi registrada às ${formatCampusTime(record.entryAtUtc)}.`,
    };

  const guidance =
    lookup === "failed"
      ? "Não foi possível consultar a situação agora."
      : !record
        ? "Buscando a entrada anterior…"
        : origin === "recent"
          ? "Essa entrada pode ter sido registrada agora. Confira o acesso antes de continuar."
          : "Se ele já saiu e ninguém anotou, registre a saída esquecida. O que você preencheu continua aqui.";
  return {
    details: [
      ...(message ? [message] : []),
      ...(record
        ? [
            `Entrou com ${record.driverName} em ${formatCampusDateTime(record.entryAtUtc)}.`,
          ]
        : []),
      guidance,
    ],
    title: "Este veículo ainda consta dentro do campus.",
  };
}

/** Always on the page, because a live region added with its text may stay silent. */
export function ForgottenExitAnnouncement({
  forgottenExit,
}: {
  forgottenExit: ForgottenExit;
}) {
  const text = describe(forgottenExit);
  return (
    <p className="sr-only" role="status">
      {text && [text.title, ...text.details].join(" ")}
    </p>
  );
}

/** Goes inside the entry form. Its dialog cannot, because it has its own form. */
export function ForgottenExitNotice({
  className = "",
  forgottenExit,
  onNextVehicle,
}: {
  className?: string;
  forgottenExit: ForgottenExit;
  onNextVehicle: () => void;
}) {
  const {
    lookup,
    message,
    messageTone,
    openDialog,
    origin,
    plate,
    record,
    retry,
  } = forgottenExit;
  const text = describe(forgottenExit);

  if (!text)
    return (
      <ActionFeedback
        className={className}
        message={message}
        tone={messageTone}
      />
    );

  const own = origin === "own";
  const unanswered = lookup !== "idle";
  // An entry of moments ago is checked before anyone closes it.
  const checkFirst = origin === "recent" && !unanswered;
  const existingAccess = (
    <Link
      className={
        checkFirst
          ? "ui-button ui-button--primary"
          : "inline-flex min-h-11 items-center font-semibold underline underline-offset-2"
      }
      key="existing"
      state={{ plate: record?.plate ?? plate }}
      to="/acessos/abertos"
    >
      Conferir acesso existente
    </Link>
  );
  return (
    <div
      aria-labelledby="forgotten-exit-title"
      className={`reveal flex items-start gap-3 rounded-xl border p-4 text-base focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus ${
        own
          ? "border-success-border bg-success-surface text-success-text"
          : "border-warning-border bg-warning-surface text-warning-text"
      } ${className}`}
      id={forgottenExitNoticeId}
      role="group"
      tabIndex={-1}
    >
      <Icon
        className="mt-0.5 shrink-0"
        name={own ? "check" : "alert-triangle"}
        size={20}
      />
      <div className="min-w-0 flex-1 space-y-1 break-words">
        <p className="font-bold" id="forgotten-exit-title">
          {text.title}
        </p>
        {text.details.map((detail) => (
          <p
            className={detail === message ? "font-semibold" : undefined}
            key={detail}
          >
            {detail}
          </p>
        ))}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3 pt-2">
          {checkFirst && existingAccess}
          {own ? (
            <Button onClick={onNextVehicle}>Ir para o próximo veículo</Button>
          ) : (
            (record || unanswered) && (
              <Button
                aria-disabled={lookup === "loading"}
                key="action"
                onClick={(event) =>
                  unanswered ? void retry() : openDialog(event.currentTarget)
                }
                variant={checkFirst ? "secondary" : "primary"}
              >
                {lookup === "loading"
                  ? "Consultando…"
                  : unanswered
                    ? "Consultar de novo"
                    : "Registrar a saída esquecida"}
              </Button>
            )
          )}
          {!checkFirst && existingAccess}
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

  function cancel() {
    closeDialog();
    // Turning the device moves the notice, which replaces the button that opened this.
    window.requestAnimationFrame(() => {
      if (!selection?.trigger.isConnected)
        document.getElementById(forgottenExitNoticeId)?.focus();
    });
  }

  return (
    <ExceptionalClosureDialog
      initialValues={closureValues}
      onCancel={cancel}
      onClosed={closeDialog}
      onConfirm={close}
      record={selection.record}
      returnFocusTo={selection.trigger}
    />
  );
}
