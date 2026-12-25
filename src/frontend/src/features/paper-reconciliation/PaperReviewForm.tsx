import { useState } from "react";

import { Button } from "../../components/ui/Button";
import { TextArea } from "../../components/ui/TextField";
import { PaperIntentFeedback } from "./PaperIntentFeedback";
import type { PaperImport } from "./paperImportService";
import {
  reviewPaperImport,
  type PaperReceipt,
  type PaperReviewInput,
} from "./paperReconciliationService";
import { paperText } from "./paperText";
import { hasPaperIntent, usePaperIntent } from "./usePaperIntent";

const reasonSchema = paperText(10, 500);

const ownerOf = (item: PaperImport, userId: number) =>
  `${userId}:${item.accessRecordId}`;

/** The decision of who compared the typed line with the sheet of paper. */
export function PaperReview({
  item,
  onDecided,
  onOutdated,
  sheet,
  userId,
}: {
  item: PaperImport;
  onDecided: (receipt: PaperReceipt) => void;
  onOutdated: () => void;
  sheet: string | null;
  userId: number;
}) {
  const [choice, setChoice] = useState<"accept" | "refuse" | null>(() =>
    hasPaperIntent("review", ownerOf(item, userId)) ? "accept" : null,
  );
  if (!choice)
    return (
      <div className="mt-4 flex flex-wrap gap-3">
        <Button onClick={() => setChoice("accept")} variant="secondary">
          Confere com a folha
        </Button>
        <Button onClick={() => setChoice("refuse")} variant="danger-quiet">
          Não confere
        </Button>
      </div>
    );
  return (
    <PaperReviewForm
      accept={choice === "accept"}
      item={item}
      onCancel={() => setChoice(null)}
      onDecided={onDecided}
      onOutdated={onOutdated}
      sheet={sheet}
      userId={userId}
    />
  );
}

function PaperReviewForm({
  accept,
  item,
  onCancel,
  onDecided,
  onOutdated,
  sheet,
  userId,
}: {
  accept: boolean;
  item: PaperImport;
  onCancel: () => void;
  onDecided: (receipt: PaperReceipt) => void;
  onOutdated: () => void;
  sheet: string | null;
  userId: number;
}) {
  const intent = usePaperIntent<
    PaperReviewInput,
    PaperReviewInput,
    PaperReceipt
  >({
    action: "review",
    owner: ownerOf(item, userId),
    send: (_key, input) => reviewPaperImport(item.accessRecordId, input),
  });
  // A recovered decision keeps its own answer.
  const accepting = intent.draft?.accept ?? accept;
  const [reason, setReason] = useState(
    intent.draft?.reason ??
      (accept
        ? `Conferido com o papel${sheet ? `: ${sheet}` : ""}, linha ${item.lineNumber}.`
        : ""),
  );
  const [reasonError, setReasonError] = useState<string>();
  const id = `paper-review-reason-${item.accessRecordId}`;
  const frozen = intent.phase === "uncertain";
  const sending = intent.phase === "sending";
  const outdated =
    intent.failure?.status === 409 || intent.failure?.status === 404;
  const error = reasonError ?? intent.failure?.fields.reason;

  async function decide() {
    const parsed = reasonSchema.safeParse(reason);
    if (!parsed.success) {
      setReasonError(parsed.error.issues[0].message);
      document.getElementById(id)?.focus();
      return;
    }
    const input = { accept: accepting, reason: parsed.data };
    const result = await intent.submit(input, input);
    if (result && "receipt" in result) onDecided(result.receipt);
  }

  return (
    <form
      aria-label={`Decisão da linha ${item.lineNumber}`}
      className="mt-4 space-y-3 border-t border-line pt-4"
      noValidate
      onKeyDown={(event) => {
        // The key that opened the decision, still held, must not confirm it.
        if (event.key === "Enter" && event.repeat) event.preventDefault();
      }}
      onSubmit={(event) => {
        event.preventDefault();
        void decide();
      }}
    >
      <label className="field-label" htmlFor={id}>
        {accepting ? "Observação da conferência" : "O que está diferente?"}{" "}
        <span className="text-danger-text">*</span>
      </label>
      <TextArea
        aria-describedby={`${id}-help${error ? ` ${id}-error` : ""}`}
        aria-invalid={Boolean(error)}
        aria-required
        autoFocus={!accepting}
        className="min-h-20"
        disabled={frozen}
        id={id}
        maxLength={500}
        onChange={(event) => {
          setReason(event.target.value);
          setReasonError(undefined);
        }}
        readOnly={sending}
        value={reason}
      />
      <p className="text-sm text-text-muted" id={`${id}-help`}>
        {accepting
          ? "Texto sugerido. Mude se precisar."
          : "O registro continua no sistema, marcado como recusado."}
      </p>
      {error && (
        <p className="text-sm text-danger-text" id={`${id}-error`}>
          {error}
        </p>
      )}
      <PaperIntentFeedback
        failure={intent.failure}
        recovered={intent.recovered}
      />
      <div className="flex flex-wrap gap-3">
        {outdated ? (
          <Button onClick={onOutdated}>Atualizar a lista</Button>
        ) : (
          <Button
            autoFocus={accepting}
            disabled={sending}
            type="submit"
            variant={accepting ? "primary" : "danger"}
          >
            {sending
              ? "Salvando…"
              : frozen
                ? "Tentar de novo"
                : accepting
                  ? "Confirmar que confere"
                  : "Confirmar que não confere"}
          </Button>
        )}
        {!frozen && (
          <Button disabled={sending} onClick={onCancel} variant="secondary">
            Voltar
          </Button>
        )}
      </div>
    </form>
  );
}
