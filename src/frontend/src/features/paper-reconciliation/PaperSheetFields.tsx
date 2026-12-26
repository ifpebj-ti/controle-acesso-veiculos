import type {
  FieldErrors,
  UseFormGetValues,
  UseFormRegister,
  UseFormSetValue,
} from "react-hook-form";

import { SelectField } from "../../components/ui/SelectField";
import { PaperTextField, PaperTimeField } from "./PaperFields";
import {
  emptyPaperLine,
  nextLineOf,
  periodDays,
  suggestedJustification,
  type PaperLineValues,
} from "./paperLine";
import {
  incidentPageSize,
  type PaperIncident,
} from "./paperReconciliationService";
import { describePeriod, onlyDayOf } from "./paperTime";

interface LineFormProps {
  errors: FieldErrors<PaperLineValues>;
  register: UseFormRegister<PaperLineValues>;
}

/** What repeats on every line of the sheet. Typed once. */
export function PaperSheetFields({
  errors,
  getValues,
  incidentId,
  incidents,
  justification,
  onSheetChange,
  register,
  setValue,
}: LineFormProps & {
  getValues: UseFormGetValues<PaperLineValues>;
  incidentId: string;
  incidents: PaperIncident[];
  justification: string;
  onSheetChange: () => void;
  setValue: UseFormSetValue<PaperLineValues>;
}) {
  const selected = incidents.find((item) => item.incidentId === incidentId);
  const suggested =
    selected && justification === suggestedJustification(selected);

  function chooseSheet(nextId: string) {
    const next = incidents.find((item) => item.incidentId === nextId)!;
    // Days and line numbers belong to the sheet chosen before.
    for (const field of ["entryDay", "exitDay"] as const)
      setValue(field, emptyPaperLine[field]);
    setValue("lineNumber", nextLineOf(next), { shouldValidate: true });
    setValue("incidentId", nextId, { shouldValidate: true });
    if (!getValues("justification") || suggested)
      setValue("justification", suggestedJustification(next), {
        shouldValidate: true,
      });
    onSheetChange();
  }

  return (
    <div className="grid gap-5 md:grid-cols-2">
      <div className="min-w-0 md:col-span-2">
        <label className="field-label" htmlFor="paper-sheet">
          Folha <span className="text-danger-text">*</span>
        </label>
        <SelectField
          aria-describedby={
            errors.incidentId ? "paper-sheet-error" : "paper-sheet-help"
          }
          aria-invalid={Boolean(errors.incidentId)}
          className="mt-2"
          id="paper-sheet"
          onValueChange={chooseSheet}
          options={[
            { disabled: true, label: "Escolha a folha", value: "" },
            ...incidents.map((item) => ({
              label: `${item.paperReference} · ${describePeriod(item)}`,
              value: item.incidentId,
            })),
          ]}
          required
          value={incidentId}
        />
        {errors.incidentId ? (
          <p className="mt-1.5 text-sm text-danger-text" id="paper-sheet-error">
            {errors.incidentId.message}
          </p>
        ) : (
          <p className="mt-1.5 text-sm text-text-muted" id="paper-sheet-help">
            {incidents.length >= incidentPageSize
              ? `Estas são as ${incidentPageSize} folhas mais recentes.`
              : "A folha é cadastrada pelo Transporte ou pelo Administrador."}
          </p>
        )}
      </div>
      <PaperTextField
        error={errors.author?.message}
        help="O nome de quem escreveu no papel, não o seu."
        id="paper-author"
        label="Quem anotou na folha"
        maxLength={120}
        {...register("author")}
      />
      <PaperTextField
        error={errors.justification?.message}
        help={suggested ? "Texto sugerido. Mude se precisar." : undefined}
        id="paper-justification"
        label="Motivo"
        maxLength={500}
        {...register("justification")}
      />
    </div>
  );
}

/** The columns that open each line of the paper. */
export function PaperLineFields({
  errors,
  exitTyped,
  incident,
  onEntryChange,
  register,
}: LineFormProps & {
  exitTyped: boolean;
  incident?: PaperIncident;
  onEntryChange: () => void;
}) {
  const severalDays = incident !== undefined && !onlyDayOf(incident);
  const days = incident && periodDays(incident);
  return (
    <div className="grid grid-cols-2 items-start gap-x-4 gap-y-5 md:grid-cols-4">
      <PaperTextField
        className={severalDays ? undefined : "col-span-2 md:col-span-1"}
        error={errors.lineNumber?.message}
        help={
          incident &&
          (incident.lastLineNumber
            ? `Última digitada: ${incident.lastLineNumber}.`
            : "Nenhuma digitada ainda.")
        }
        id="paper-line"
        inputMode="numeric"
        label="Linha da folha"
        maxLength={6}
        {...register("lineNumber")}
      />
      {severalDays && (
        <PaperTextField
          {...days}
          error={errors.entryDay?.message}
          id="paper-entry-day"
          label="Dia da entrada"
          type="date"
          {...register("entryDay", { onChange: onEntryChange })}
        />
      )}
      <PaperTimeField
        error={errors.entryTime?.message}
        id="paper-entry-time"
        label="Entrada"
        {...register("entryTime", { onChange: onEntryChange })}
      />
      <PaperTimeField
        error={errors.exitTime?.message}
        id="paper-exit-time"
        label="Saída"
        optional
        {...register("exitTime")}
      />
      {severalDays && exitTyped && (
        <PaperTextField
          {...days}
          help="Vazio: mesmo dia da entrada."
          id="paper-exit-day"
          label="Dia da saída"
          optional
          type="date"
          {...register("exitDay")}
        />
      )}
      <p className="col-span-full text-sm text-text-muted">
        Copie os horários da folha. Se a saída não está anotada, deixe vazio: o
        acesso fica em aberto.
      </p>
    </div>
  );
}
