import type {
  FieldErrors,
  UseFormRegister,
  UseFormSetValue,
} from "react-hook-form";

import { SelectField } from "../../components/ui/SelectField";
import { PaperAuthorField } from "./PaperAuthorField";
import { PaperTextField, PaperTimeField } from "./PaperFields";
import {
  emptyPaperLine,
  nextLineOf,
  periodDays,
  otherReason,
  otherReasonLimit,
  outageReasons,
  type PaperLineValues,
} from "./paperLine";
import {
  incidentPageSize,
  type PaperIncident,
} from "./paperReconciliationService";
import { describePeriod, onlyDayOf } from "./paperTime";
import type { PaperAuthors } from "./usePaperAuthors";

interface LineFormProps {
  errors: FieldErrors<PaperLineValues>;
  register: UseFormRegister<PaperLineValues>;
}

/** What repeats on every line of the sheet. Typed once. */
export function PaperSheetFields({
  authors,
  errors,
  incidents,
  onSheetChange,
  register,
  setValue,
  values,
}: LineFormProps & {
  authors: PaperAuthors;
  incidents: PaperIncident[];
  onSheetChange: () => void;
  setValue: UseFormSetValue<PaperLineValues>;
  values: Pick<
    PaperLineValues,
    "author" | "authorIsOther" | "incidentId" | "reason"
  >;
}) {
  const { incidentId } = values;

  function chooseSheet(nextId: string) {
    if (nextId === incidentId) return;
    const next = incidents.find((item) => item.incidentId === nextId)!;
    // Days, line numbers, who wrote and why belong to the sheet chosen before.
    // The first choice has none of them, and keeps what was already typed.
    if (incidentId)
      for (const field of [
        "author",
        "authorIsOther",
        "entryDay",
        "exitDay",
        "reason",
        "reasonOther",
      ] as const)
        setValue(field, emptyPaperLine[field]);
    setValue("lineNumber", nextLineOf(next), { shouldValidate: true });
    setValue("incidentId", nextId, { shouldValidate: true });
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
              : "A folha é cadastrada pelo Setor de Transporte."}
          </p>
        )}
      </div>
      <PaperAuthorField
        authors={authors}
        error={errors.author?.message}
        onChange={(author, isOther) => {
          setValue("authorIsOther", isOther);
          setValue("author", author, { shouldValidate: Boolean(author) });
        }}
        other={values.authorIsOther}
        value={values.author}
      />
      <div className="min-w-0">
        <label className="field-label" htmlFor="paper-reason">
          Motivo <span className="text-danger-text">*</span>
        </label>
        <SelectField
          aria-describedby={errors.reason ? "paper-reason-error" : undefined}
          aria-invalid={Boolean(errors.reason)}
          className="mt-2"
          id="paper-reason"
          onValueChange={(value) => {
            setValue("reason", value as PaperLineValues["reason"], {
              shouldValidate: true,
            });
          }}
          options={[...outageReasons, otherReason].map((value) => ({
            label: value,
            value,
          }))}
          required
          value={values.reason}
        />
        {errors.reason && (
          <p
            className="mt-1.5 text-sm text-danger-text"
            id="paper-reason-error"
          >
            {errors.reason.message}
          </p>
        )}
        {values.reason === otherReason && (
          <PaperTextField
            className="mt-4"
            error={errors.reasonOther?.message}
            help="Exemplo: troca do computador da portaria."
            id="paper-reason-other"
            label="Qual motivo?"
            maxLength={otherReasonLimit}
            {...register("reasonOther")}
          />
        )}
      </div>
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
        acesso fica em aberto, a não ser que o veículo tenha outro registro
        depois.
      </p>
    </div>
  );
}
