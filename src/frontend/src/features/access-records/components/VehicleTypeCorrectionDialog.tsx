import { useEffect, useId, useRef } from "react";
import { Link } from "react-router-dom";

import { ActionFeedback } from "../../../components/ui/ActionFeedback";
import { Button } from "../../../components/ui/Button";
import { SelectField } from "../../../components/ui/SelectField";
import { TextArea, TextField } from "../../../components/ui/TextField";
import { CorrectionDialog } from "../../access-corrections/CorrectionDialog";
import { PlateBadge } from "../../vehicle-plates/PlateBadge";
import { useVehicleTypeCorrection } from "../hooks/useVehicleTypeCorrection";
import { customEntryOption, vehicleTypeOptions } from "../model/entryOptions";
import type { CorrectableVehicle } from "../model/vehicleTypeCorrection";

interface VehicleTypeCorrectionDialogProps {
  onClose: () => void;
  onCorrected: (vehicleType: string) => void;
  onReload: () => Promise<{ vehicleType: string | null } | null>;
  returnFocusTo: HTMLElement | null;
  vehicle: CorrectableVehicle;
}

const typeOptions = [
  { disabled: true, label: "Selecione o tipo", value: "" },
  ...vehicleTypeOptions.map((type) => ({ label: type, value: type })),
];

export function VehicleTypeCorrectionDialog({
  onClose,
  onCorrected,
  onReload,
  returnFocusTo,
  vehicle,
}: VehicleTypeCorrectionDialogProps) {
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const comparisonRef = useRef<HTMLParagraphElement>(null);
  const correction = useVehicleTypeCorrection({
    onCorrected,
    onReload,
    vehicle,
  });
  const { comparison, draft, errors, pending, problem, reviewRequest } =
    correction;
  const busy = pending !== null;
  const custom = draft.option === customEntryOption;

  const answeredReview = useRef(0);
  useEffect(() => {
    if (busy || reviewRequest === answeredReview.current) return;
    answeredReview.current = reviewRequest;
    formRef.current
      ?.querySelector<HTMLElement>('[aria-invalid="true"]')
      ?.focus();
  }, [busy, reviewRequest]);

  useEffect(() => {
    if (comparison) comparisonRef.current?.focus();
  }, [comparison]);

  return (
    <CorrectionDialog
      onClose={() => {
        // The answer of a sent correction would be lost.
        if (!busy) onClose();
      }}
      returnFocusTo={returnFocusTo}
      title="Corrigir tipo do veículo"
    >
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <PlateBadge plate={vehicle.plate} />
        <p className="text-text">
          Tipo gravado:{" "}
          <strong>{correction.storedType ?? "não informado"}</strong>
        </p>
      </div>
      {comparison && (
        <p
          className="mt-4 rounded-xl border border-warning-border bg-warning-surface p-4 text-warning-text"
          ref={comparisonRef}
          role="status"
          tabIndex={-1}
        >
          {comparison}
        </p>
      )}
      <form
        className="mt-5 grid gap-5"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void correction.submit();
        }}
        ref={formRef}
      >
        <div>
          <label className="field-label" htmlFor={`${id}-type`}>
            Tipo correto
          </label>
          <SelectField
            aria-describedby={
              errors.vehicleType ? `${id}-type-error` : undefined
            }
            aria-invalid={Boolean(errors.vehicleType) && !custom}
            className="mt-2 w-full"
            disabled={busy}
            id={`${id}-type`}
            onValueChange={(option) => correction.change({ option })}
            options={typeOptions}
            required
            value={draft.option}
          />
          {custom && (
            <div className="mt-3">
              <label className="field-label" htmlFor={`${id}-custom`}>
                Outro tipo de veículo
              </label>
              <TextField
                aria-describedby={
                  errors.vehicleType ? `${id}-type-error` : undefined
                }
                aria-invalid={Boolean(errors.vehicleType)}
                autoComplete="off"
                className="mt-2 w-full"
                disabled={busy}
                id={`${id}-custom`}
                maxLength={50}
                onChange={(event) =>
                  correction.change({ customType: event.target.value })
                }
                value={draft.customType}
              />
            </div>
          )}
          {errors.vehicleType && (
            <p
              className="mt-2 text-sm text-danger-text"
              id={`${id}-type-error`}
            >
              {errors.vehicleType}
            </p>
          )}
        </div>
        <div>
          <label className="field-label" htmlFor={`${id}-reason`}>
            Motivo da correção
          </label>
          <TextArea
            aria-describedby={`${id}-reason-hint${errors.reason ? ` ${id}-reason-error` : ""}`}
            aria-invalid={Boolean(errors.reason)}
            className="mt-2 w-full"
            disabled={busy}
            id={`${id}-reason`}
            maxLength={500}
            onChange={(event) =>
              correction.change({ reason: event.target.value })
            }
            required
            rows={3}
            value={draft.reason}
          />
          <p className="mt-2 text-sm text-text-muted" id={`${id}-reason-hint`}>
            De 10 a 500 caracteres. Não escreva nome, documento ou outro dado
            pessoal.
          </p>
          {errors.reason && (
            <p
              className="mt-2 text-sm text-danger-text"
              id={`${id}-reason-error`}
            >
              {errors.reason}
            </p>
          )}
        </div>
        <p className="border-l-4 border-line-strong pl-3 text-text">
          A correção vale para o veículo. Os acessos anteriores e os relatórios
          também passam a mostrar o novo tipo.
        </p>
        <ActionFeedback
          action={
            problem?.canReload ? (
              <Button
                onClick={() => void correction.reload()}
                type="button"
                variant="secondary"
              >
                Conferir tipo gravado
              </Button>
            ) : problem?.destination ? (
              <Link
                className="inline-flex min-h-11 items-center font-bold underline underline-offset-4"
                state={{ plate: vehicle.plate }}
                to={problem.destination.to}
              >
                {problem.destination.label}
              </Link>
            ) : undefined
          }
          focusOnChange
          message={problem?.message}
          tone="error"
        />
        <div className="flex flex-col-reverse gap-3 border-t border-line pt-5 sm:flex-row sm:justify-end">
          <Button
            disabled={busy}
            onClick={onClose}
            type="button"
            variant="secondary"
          >
            Cancelar
          </Button>
          <Button disabled={busy} type="submit">
            {pending === "submit"
              ? "Corrigindo…"
              : pending === "reload"
                ? "Conferindo…"
                : "Corrigir tipo"}
          </Button>
        </div>
      </form>
    </CorrectionDialog>
  );
}
