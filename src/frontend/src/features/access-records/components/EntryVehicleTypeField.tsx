import type {
  Control,
  FieldErrors,
  UseFormClearErrors,
  UseFormRegister,
  UseFormSetFocus,
} from "react-hook-form";
import { Controller } from "react-hook-form";

import { ChoiceGroup } from "../../../components/ui/ChoiceGroup";
import { TextField } from "../../../components/ui/TextField";
import type { AccessEntryFormValues } from "../schemas/accessRecordSchemas";
import { customEntryOption, vehicleTypeOptions } from "../model/entryOptions";
import { getVehiclePresentation } from "../model/vehicleTypePresentation";

interface EntryVehicleTypeFieldProps {
  clearErrors: UseFormClearErrors<AccessEntryFormValues>;
  control: Control<AccessEntryFormValues>;
  errors: FieldErrors<AccessEntryFormValues>;
  /** Where a value that the person did not choose came from. */
  origin?: string;
  register: UseFormRegister<AccessEntryFormValues>;
  selectedVehicleType: AccessEntryFormValues["vehicleType"];
  setFocus: UseFormSetFocus<AccessEntryFormValues>;
}

const vehicleTypeChoices = vehicleTypeOptions.map((value) => ({
  icon: getVehiclePresentation(value).icon,
  value,
}));

export function EntryVehicleTypeField({
  clearErrors,
  control,
  errors,
  origin,
  register,
  selectedVehicleType,
  setFocus,
}: EntryVehicleTypeFieldProps) {
  const typeError = errors.vehicleType?.message;
  const describedBy = typeError
    ? "vehicleType-error"
    : origin
      ? "vehicleType-origin"
      : undefined;

  return (
    <fieldset aria-describedby={describedBy} className="col-span-full">
      <legend className="field-label" id="vehicleType-label">
        Tipo do veículo{" "}
        <span className="font-normal text-text-muted">(opcional)</span>
      </legend>
      <Controller
        control={control}
        name="vehicleType"
        render={({ field }) => (
          <ChoiceGroup
            clearable
            describedBy={describedBy}
            firstOptionRef={field.ref}
            invalid={Boolean(typeError)}
            labelledBy="vehicleType-label"
            onBlur={field.onBlur}
            onSelect={(value) => {
              clearErrors(["vehicleType", "vehicleTypeOther"]);
              field.onChange(value);
              if (value === customEntryOption)
                window.requestAnimationFrame(() =>
                  setFocus("vehicleTypeOther"),
                );
            }}
            options={vehicleTypeChoices}
            value={field.value}
          />
        )}
      />
      {origin && (
        <p className="mt-1.5 text-sm text-text-muted" id="vehicleType-origin">
          {origin}
        </p>
      )}
      {errors.vehicleType?.message && (
        <p className="mt-1.5 text-sm text-danger-text" id="vehicleType-error">
          {errors.vehicleType.message}
        </p>
      )}

      {selectedVehicleType === customEntryOption && (
        <div className="mt-4 max-w-2xl">
          <label
            className="text-sm font-semibold text-ink"
            htmlFor="vehicleTypeOther"
          >
            Outro tipo de veículo <span className="text-danger-text">*</span>
          </label>
          <TextField
            aria-describedby={
              errors.vehicleTypeOther ? "vehicleTypeOther-error" : undefined
            }
            aria-invalid={Boolean(errors.vehicleTypeOther)}
            className="mt-2"
            id="vehicleTypeOther"
            maxLength={50}
            placeholder="Informe o tipo do veículo"
            {...register("vehicleTypeOther")}
          />
          {errors.vehicleTypeOther?.message && (
            <p
              className="mt-1.5 text-sm text-danger-text"
              id="vehicleTypeOther-error"
            >
              {errors.vehicleTypeOther.message}
            </p>
          )}
        </div>
      )}
    </fieldset>
  );
}
