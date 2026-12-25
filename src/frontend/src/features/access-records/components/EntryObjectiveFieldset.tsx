import { useEffect, useRef } from "react";
import type {
  FieldErrors,
  UseFormClearErrors,
  UseFormRegister,
} from "react-hook-form";

import { ChoiceGroup } from "../../../components/ui/ChoiceGroup";
import { TextField } from "../../../components/ui/TextField";
import type { AccessEntryFormValues } from "../schemas/accessRecordSchemas";
import {
  customEntryOption,
  quickAccessObjectives,
} from "../model/entryOptions";

interface EntryObjectiveFieldsetProps {
  clearErrors: UseFormClearErrors<AccessEntryFormValues>;
  errors: FieldErrors<AccessEntryFormValues>;
  fieldRef: (element: HTMLButtonElement | null) => void;
  onBlur: () => void;
  onEditOther: () => void;
  onSelect: (objective: AccessEntryFormValues["objective"]) => void;
  register: UseFormRegister<AccessEntryFormValues>;
  selectedObjective: AccessEntryFormValues["objective"];
}

const objectiveChoices = quickAccessObjectives.map((value) => ({ value }));

export function EntryObjectiveFieldset({
  clearErrors,
  errors,
  fieldRef,
  onBlur,
  onEditOther,
  onSelect,
  register,
  selectedObjective,
}: EntryObjectiveFieldsetProps) {
  const previousObjective = useRef(selectedObjective);

  useEffect(() => {
    if (selectedObjective !== previousObjective.current) {
      clearErrors(["objective", "objectiveOther"]);
    }
    if (
      selectedObjective === customEntryOption &&
      previousObjective.current !== customEntryOption
    ) {
      window.requestAnimationFrame(() =>
        document.getElementById("objectiveOther")?.focus(),
      );
    }
    previousObjective.current = selectedObjective;
  }, [clearErrors, selectedObjective]);

  const objectiveError = errors.objective?.message;

  return (
    <fieldset
      aria-describedby={objectiveError ? "objective-error" : undefined}
      className="col-span-full"
    >
      <legend className="field-label" id="objective-label">
        Objetivo do acesso <span className="text-danger-text">*</span>
      </legend>
      <ChoiceGroup
        describedBy={objectiveError ? "objective-error" : undefined}
        firstOptionRef={fieldRef}
        invalid={Boolean(objectiveError)}
        labelledBy="objective-label"
        onBlur={onBlur}
        onSelect={(objective) => {
          clearErrors(["objective", "objectiveOther"]);
          onSelect(objective);
        }}
        options={objectiveChoices}
        value={selectedObjective}
      />

      {objectiveError && (
        <p className="mt-2 text-sm text-danger-text" id="objective-error">
          {objectiveError}
        </p>
      )}

      {selectedObjective === customEntryOption && (
        <div className="mt-4 max-w-2xl">
          <label
            className="text-sm font-semibold text-ink"
            htmlFor="objectiveOther"
          >
            Outro objetivo <span className="text-danger-text">*</span>
          </label>
          <TextField
            aria-describedby={
              errors.objectiveOther ? "objectiveOther-error" : undefined
            }
            aria-invalid={Boolean(errors.objectiveOther)}
            className="mt-2"
            id="objectiveOther"
            maxLength={500}
            placeholder="Informe a finalidade da entrada"
            {...register("objectiveOther", { onChange: onEditOther })}
          />
          {errors.objectiveOther?.message && (
            <p
              className="mt-1.5 text-sm text-danger-text"
              id="objectiveOther-error"
            >
              {errors.objectiveOther.message}
            </p>
          )}
        </div>
      )}
    </fieldset>
  );
}
