import { useEffect, type FormEvent } from "react";

import { CorrectionDialog } from "../../access-corrections/CorrectionDialog";
import { CorrectionFeedback } from "../../access-corrections/CorrectionFeedback";
import { Button } from "../../../components/ui/Button";
import { TextArea, TextField } from "../../../components/ui/TextField";
import { formatKilometres, vehicleName } from "./mileageFormat";
import type { MileageDraft } from "./schemas";
import type { MileageIntent } from "./useMileageCorrections";

const fieldOrder = [
  "departureMileage",
  "returnMileage",
  "justification",
] as const satisfies readonly (keyof MileageDraft)[];

interface MileageRequestFormProps {
  intent: MileageIntent;
  onChange: (field: keyof MileageDraft, value: string) => void;
  onClose: () => void;
  onSubmit: () => void;
  returnFocusTo: HTMLElement | null;
}

export function MileageRequestForm({
  intent,
  onChange,
  onClose,
  onSubmit,
  returnFocusTo,
}: MileageRequestFormProps) {
  const { draft, fieldErrors, phase, usage } = intent;
  const locked = phase !== "draft";
  const completed = usage.returnMileage !== null;

  useEffect(() => {
    const first = fieldOrder.find((field) => fieldErrors[field]);
    // Editing one field removes its error and must not move the focus away.
    if (first && !document.activeElement?.id.startsWith("mileage-correction-"))
      document.getElementById(`mileage-correction-${first}`)?.focus();
  }, [fieldErrors]);

  function submit(event: FormEvent) {
    event.preventDefault();
    // A held or repeated Enter must find the first invalid field again.
    if (document.activeElement instanceof HTMLElement)
      document.activeElement.blur();
    onSubmit();
  }

  function mileageField(
    field: "departureMileage" | "returnMileage",
    label: string,
    registered: number,
  ) {
    const id = `mileage-correction-${field}`;
    const error = fieldErrors[field];
    return (
      <div>
        <label className="field-label" htmlFor={id}>
          {label} <span className="text-danger-text">*</span>
        </label>
        <TextField
          aria-describedby={error ? `${id}-hint ${id}-error` : `${id}-hint`}
          aria-invalid={Boolean(error)}
          className="mt-2"
          disabled={locked}
          id={id}
          inputMode="numeric"
          min={0}
          onChange={(event) => onChange(field, event.target.value)}
          type="number"
          value={draft[field]}
        />
        <p className="mt-1.5 text-sm text-text-muted" id={`${id}-hint`}>
          Registrada agora: {formatKilometres(registered)}
        </p>
        {error && (
          <p className="mt-1.5 text-sm text-danger-text" id={`${id}-error`}>
            {error}
          </p>
        )}
      </div>
    );
  }

  return (
    <CorrectionDialog
      onClose={onClose}
      returnFocusTo={returnFocusTo}
      title="Corrigir quilometragem"
    >
      <p className="mt-3 text-text">
        {vehicleName(usage)}· {usage.driverName}
      </p>
      <p className="mt-3 rounded-xl border border-line bg-surface-subtle p-4 text-text">
        <strong>Nada muda agora.</strong> A viagem só é corrigida depois que
        outra pessoa, do Transporte ou da Administração, aprovar o pedido.
        {intent.refusedReturn !== null &&
          ` O retorno com ${formatKilometres(intent.refusedReturn)} só pode ser registrado depois da aprovação.`}
      </p>
      <form className="mt-5 grid gap-5" noValidate onSubmit={submit}>
        <div className="grid gap-5 sm:grid-cols-2">
          {mileageField(
            "departureMileage",
            "Quilometragem correta de saída",
            usage.departureMileage,
          )}
          {usage.returnMileage !== null &&
            mileageField(
              "returnMileage",
              "Quilometragem correta de retorno",
              usage.returnMileage,
            )}
        </div>
        {completed && (
          <p className="text-sm text-text-muted">
            Mude só o valor que está errado.
          </p>
        )}
        <div>
          <label
            className="field-label"
            htmlFor="mileage-correction-justification"
          >
            Motivo <span className="text-danger-text">*</span>
          </label>
          <TextArea
            aria-describedby={`mileage-correction-justification-hint${fieldErrors.justification ? " mileage-correction-justification-error" : ""}`}
            aria-invalid={Boolean(fieldErrors.justification)}
            className="mt-2"
            disabled={locked}
            id="mileage-correction-justification"
            maxLength={500}
            onChange={(event) => onChange("justification", event.target.value)}
            value={draft.justification}
          />
          <p
            className="mt-1.5 text-sm text-text-muted"
            id="mileage-correction-justification-hint"
          >
            Conte o que aconteceu, com 10 a 500 caracteres.
          </p>
          {fieldErrors.justification && (
            <p
              className="mt-1.5 text-sm text-danger-text"
              id="mileage-correction-justification-error"
            >
              {fieldErrors.justification}
            </p>
          )}
        </div>
        <CorrectionFeedback message={intent.error} />
        <div className="flex flex-col gap-3 border-t border-line pt-4 sm:flex-row">
          {phase !== "outdated" && (
            <Button disabled={phase === "sending"} type="submit">
              {phase === "sending"
                ? "Enviando…"
                : phase === "uncertain"
                  ? "Tentar de novo"
                  : "Enviar pedido"}
            </Button>
          )}
          <Button onClick={onClose} variant="secondary">
            Fechar
          </Button>
        </div>
      </form>
    </CorrectionDialog>
  );
}
