import { useState, type FormEvent } from "react";

import { accountLabel } from "../../access-corrections/schemas";
import { CorrectionDialog } from "../../access-corrections/CorrectionDialog";
import { CorrectionFeedback } from "../../access-corrections/CorrectionFeedback";
import {
  correctionReasonSchema,
  type CorrectionAction,
} from "../../access-corrections/schemas";
import { Button } from "../../../components/ui/Button";
import { TextArea } from "../../../components/ui/TextField";
import { formatCampusDateTime } from "../../../lib/campusTime";
import {
  checkAfterWrite,
  withinCheckLimit,
} from "../../../services/writeOutcome";
import { MileageComparison } from "./MileageComparison";
import { readMileageFailure } from "./mileageErrors";
import { formatKilometres, vehicleName } from "./mileageFormat";
import { isOutdated, type MileageCorrection } from "./schemas";
import { decideMileageCorrection, getMileageCorrection } from "./service";

const actionLabels: Record<CorrectionAction, string> = {
  Approve: "Aprovar correção",
  Cancel: "Cancelar pedido",
  Reject: "Rejeitar pedido",
};

interface MileageRequestReviewProps {
  canRequest: boolean;
  canReview: boolean;
  onClose: () => void;
  onDecided: (request: MileageCorrection) => void;
  request: MileageCorrection;
  returnFocusTo: HTMLElement | null;
  userId: number;
}

export function MileageRequestReview({
  canRequest,
  canReview,
  onClose,
  onDecided,
  request: initial,
  returnFocusTo,
  userId,
}: MileageRequestReviewProps) {
  const [request, setRequest] = useState(initial);
  const [action, setAction] = useState<CorrectionAction | null>(null);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<"draft" | "sending" | "uncertain">(
    "draft",
  );
  const own = request.requestedByUserId === userId;
  const pending = request.status === "Pendente";
  const outdated = isOutdated(request);
  const actions: CorrectionAction[] = !pending
    ? []
    : own
      ? canRequest
        ? ["Cancel"]
        : []
      : canReview
        ? outdated
          ? ["Reject"]
          : ["Approve", "Reject"]
        : [];

  function choose(next: CorrectionAction) {
    setAction(next);
    setError(null);
    requestAnimationFrame(() =>
      document.getElementById("mileage-review-reason")?.focus(),
    );
  }

  async function decide(event: FormEvent) {
    event.preventDefault();
    if (!action || phase === "sending") return;
    const checked = correctionReasonSchema.safeParse(reason);
    if (!checked.success) {
      setReasonError(checked.error.issues[0].message);
      document.getElementById("mileage-review-reason")?.focus();
      return;
    }
    const retrying = phase === "uncertain";
    setPhase("sending");
    setError(null);
    try {
      const known = retrying
        ? await withinCheckLimit(() => getMileageCorrection(request.id))
        : null;
      onDecided(
        known && known.status !== "Pendente"
          ? known
          : await decideMileageCorrection(request.id, action, checked.data),
      );
    } catch (failure) {
      const described = readMileageFailure(failure);
      if (described.kind === "uncertain") {
        setPhase("uncertain");
        setError(
          `${described.message} A decisão pode ter sido recebida. Tentar de novo não decide duas vezes.`,
        );
        return;
      }
      setPhase("draft");
      if (described.kind === "refused") {
        setReasonError(described.fields.justification ?? null);
        setError(described.message);
        return;
      }
      // The answer is about the present state, so it is shown to the reviewer.
      const latest = await checkAfterWrite(() =>
        getMileageCorrection(request.id),
      );
      if (latest) setRequest(latest);
      setAction(null);
      setError(
        described.code === "MileageCorrectionBaseChanged"
          ? "A aprovação não foi aplicada, porque a viagem mudou depois do pedido."
          : described.message,
      );
    }
  }

  return (
    <CorrectionDialog
      onClose={onClose}
      returnFocusTo={returnFocusTo}
      title={`Pedido de correção #${request.id}`}
    >
      <p className="mt-3 text-text">
        {vehicleName(request)} · {request.driverName}
      </p>
      <p className="mt-1 text-sm text-text-muted">
        {own
          ? "Pedido por você"
          : `Pedido por ${accountLabel(request.requestedByName, request.requestedByUserId)}`}{" "}
        em {formatCampusDateTime(request.requestedAtUtc)} ·{" "}
        <strong className="text-text">{request.status}</strong>
      </p>
      <MileageComparison request={request} />
      <p className="whitespace-pre-wrap break-words text-text">
        <strong>Motivo do pedido: </strong>
        {request.justification}
      </p>
      {request.decidedAtUtc && (
        <p className="mt-3 whitespace-pre-wrap break-words text-text">
          <strong>
            {request.status} em {formatCampusDateTime(request.decidedAtUtc)}
            {request.decidedByUserId !== null &&
              ` por ${accountLabel(request.decidedByName, request.decidedByUserId)}`}
            :{" "}
          </strong>
          {request.decisionReason}
        </p>
      )}
      {outdated && (
        <p
          className="mt-4 rounded-xl border border-warning-border bg-warning-surface p-4 text-warning-text"
          role="status"
        >
          A viagem mudou depois deste pedido. Agora: saída{" "}
          {formatKilometres(request.current.departureMileage)}
          {request.current.returnMileage !== null &&
            `, retorno ${formatKilometres(request.current.returnMileage)}`}
          . Ele não pode mais ser aprovado.
          {actions.includes("Cancel") &&
            " Cancele e peça de novo com os valores atuais."}
          {actions.includes("Reject") &&
            " Rejeite e peça um novo pedido com os valores atuais."}
        </p>
      )}
      {pending && own && (
        <p className="mt-4 rounded-xl border border-line bg-surface-subtle p-4 text-text">
          Outra pessoa do Setor de Transporte precisa decidir este pedido. Até
          lá, a viagem continua como está.
        </p>
      )}
      {!action && (
        <div className="mt-4">
          <CorrectionFeedback message={error} />
        </div>
      )}
      {action && (
        <form
          className="mt-5 grid gap-3"
          noValidate
          onSubmit={(event) => void decide(event)}
        >
          <label className="field-label" htmlFor="mileage-review-reason">
            Motivo para {actionLabels[action].toLocaleLowerCase("pt-BR")}{" "}
            <span className="text-danger-text">*</span>
          </label>
          <TextArea
            aria-describedby={`mileage-review-hint${reasonError ? " mileage-review-error" : ""}`}
            aria-invalid={Boolean(reasonError)}
            disabled={phase !== "draft"}
            id="mileage-review-reason"
            maxLength={500}
            onChange={(event) => {
              setReason(event.target.value);
              setReasonError(null);
            }}
            value={reason}
          />
          <p className="text-sm text-text-muted" id="mileage-review-hint">
            De 10 a 500 caracteres.
          </p>
          {reasonError && (
            <p className="text-sm text-danger-text" id="mileage-review-error">
              {reasonError}
            </p>
          )}
          <CorrectionFeedback message={error} />
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button
              disabled={phase === "sending"}
              type="submit"
              variant={action === "Approve" ? "primary" : "danger"}
            >
              {phase === "sending"
                ? "Enviando…"
                : phase === "uncertain"
                  ? "Tentar de novo"
                  : actionLabels[action]}
            </Button>
            {phase === "draft" && (
              <Button onClick={() => setAction(null)} variant="secondary">
                Voltar
              </Button>
            )}
          </div>
        </form>
      )}
      {!action && (
        <div className="mt-5 flex flex-col gap-3 border-t border-line pt-4 sm:flex-row">
          {actions.map((item) => (
            <Button
              key={item}
              onClick={() => choose(item)}
              variant={item === "Approve" ? "primary" : "danger-quiet"}
            >
              {actionLabels[item]}
            </Button>
          ))}
          <Button onClick={onClose} variant="secondary">
            Fechar
          </Button>
        </div>
      )}
    </CorrectionDialog>
  );
}
