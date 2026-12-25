import type { ReactNode } from "react";
import type { UseFormRegister } from "react-hook-form";

import { TextField } from "../../../components/ui/TextField";
import {
  formatVehiclePlateInput,
  vehiclePlateFormatHint,
} from "../../vehicle-plates/vehiclePlate";
import type { AccessEntryFormValues } from "../schemas/accessRecordSchemas";

interface EntryIdentityFieldProps {
  error?: string;
  /** Editing drops whatever came from the person or vehicle chosen before. */
  onEdit: () => void;
  register: UseFormRegister<AccessEntryFormValues>;
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p className="mt-1.5 text-sm text-danger-text" id={id}>
      {message}
    </p>
  );
}

export function EntryPlateField({
  children,
  currentPlate,
  error,
  onEdit,
  register,
}: EntryIdentityFieldProps & {
  /** A notice shown under the plate. */
  children?: ReactNode;
  currentPlate: string;
}) {
  return (
    <div className="entry-fields__plate">
      <label className="field-label" htmlFor="plate">
        Placa do veículo <span className="text-danger-text">*</span>
      </label>
      <div
        className="plate-field"
        data-format={
          /^[A-Z]{3}-?\d{2}/.test(currentPlate) ? "previous" : "mercosur"
        }
      >
        <TextField
          aria-describedby={
            error ? "plate-format-hint plate-error" : "plate-format-hint"
          }
          aria-invalid={Boolean(error)}
          autoCapitalize="characters"
          autoComplete="off"
          id="plate"
          placeholder="Ex.: ABC1D23"
          spellCheck={false}
          onInput={(event) => {
            event.currentTarget.value = formatVehiclePlateInput(
              event.currentTarget.value,
            );
          }}
          {...register("plate", { onChange: onEdit })}
        />
      </div>
      <p className="mt-1.5 text-sm text-text-muted" id="plate-format-hint">
        {vehiclePlateFormatHint}
      </p>
      {children}
      <FieldError id="plate-error" message={error} />
    </div>
  );
}

export function EntryDriverField({
  error,
  onEdit,
  register,
}: EntryIdentityFieldProps) {
  return (
    <div>
      <label className="field-label" htmlFor="driverName">
        Nome do condutor <span className="text-danger-text">*</span>
      </label>
      <TextField
        aria-describedby={error ? "driverName-error" : undefined}
        aria-invalid={Boolean(error)}
        autoCapitalize="words"
        autoComplete="off"
        className="mt-2"
        id="driverName"
        maxLength={200}
        {...register("driverName", { onChange: onEdit })}
      />
      <FieldError id="driverName-error" message={error} />
    </div>
  );
}
