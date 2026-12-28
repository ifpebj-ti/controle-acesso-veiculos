import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useRef, type ReactNode } from "react";
import { useForm } from "react-hook-form";

import { ActionFeedback } from "../../../components/ui/ActionFeedback";
import {
  formatVehiclePlateInput,
  normalizeVehiclePlate,
  vehiclePlateFormatHint,
} from "../../vehicle-plates/vehiclePlate";
import {
  institutionalVehicleFormSchema,
  type InstitutionalVehicleFormValues,
} from "../schemas/institutionalVehicleSchemas";
import type { InstitutionalVehicle, InstitutionalVehicleInput } from "../types";

const fieldClass =
  "mt-2 min-h-12 w-full rounded-xl border border-border bg-surface px-4 text-text outline-none transition placeholder:text-text-muted focus:border-primary focus:bg-surface-raised focus:ring-3 focus:ring-focus";

export type InstitutionalVehicleField = keyof InstitutionalVehicleFormValues;

interface InstitutionalVehicleFormProps {
  busy: boolean;
  /** False when the person is already typing somewhere else. */
  focusOnError?: boolean;
  formError?: string | null;
  /** What can be done next about `formError`. */
  formErrorAction?: ReactNode;
  mode: "create" | "edit";
  onCancel: () => void;
  onSubmit: (input: InstitutionalVehicleInput) => Promise<void>;
  serverErrors: Partial<Record<InstitutionalVehicleField, string>>;
  vehicle?: InstitutionalVehicle;
}

function optionalValue(value: string) {
  const normalized = value.trim();
  return normalized || null;
}

function initialValues(
  vehicle?: InstitutionalVehicle,
): InstitutionalVehicleFormValues {
  return {
    brand: vehicle?.brand ?? "",
    color: vehicle?.color ?? "",
    identification: vehicle?.identification ?? "",
    model: vehicle?.model ?? "",
    plate: vehicle?.plate ?? "",
    vehicleType: vehicle?.vehicleType ?? "",
    year: vehicle?.year?.toString() ?? "",
  };
}

function errorId(field: InstitutionalVehicleField) {
  return `fleet-${field}-error`;
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p className="mt-1.5 text-sm text-danger-text" id={id}>
      {message}
    </p>
  );
}

export function InstitutionalVehicleForm({
  busy,
  focusOnError = true,
  formError,
  formErrorAction,
  mode,
  onCancel,
  onSubmit,
  serverErrors,
  vehicle,
}: InstitutionalVehicleFormProps) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const {
    formState: { errors, isSubmitting },
    handleSubmit,
    register,
  } = useForm<InstitutionalVehicleFormValues>({
    defaultValues: initialValues(vehicle),
    mode: "onBlur",
    reValidateMode: "onChange",
    resolver: zodResolver(institutionalVehicleFormSchema),
  });

  const disabled = busy || isSubmitting;

  useEffect(() => {
    titleRef.current?.focus();
  }, []);

  // Take the person to the first field the server refused.
  useEffect(() => {
    if (Object.keys(serverErrors).length === 0) return;
    formRef.current
      ?.querySelector<HTMLElement>('[aria-invalid="true"]')
      ?.focus();
  }, [serverErrors]);

  async function submit(values: InstitutionalVehicleFormValues) {
    await onSubmit({
      brand: optionalValue(values.brand),
      color: optionalValue(values.color),
      identification: optionalValue(values.identification),
      model: optionalValue(values.model),
      plate: values.plate ? normalizeVehiclePlate(values.plate) : null,
      vehicleType: optionalValue(values.vehicleType),
      year: values.year ? Number(values.year) : null,
    });
  }

  function errorFor(field: InstitutionalVehicleField) {
    return errors[field]?.message ?? serverErrors[field];
  }

  return (
    <section
      aria-labelledby="vehicle-form-title"
      className="mt-6 overflow-hidden rounded-xl border border-line bg-surface"
    >
      <div className="border-b border-line bg-brand-soft/30 px-5 py-5 sm:px-7">
        <p className="text-xs font-bold text-brand-dark">
          Manutenção autorizada
        </p>
        <h2
          className="mt-3 font-bold text-2xl text-ink"
          id="vehicle-form-title"
          ref={titleRef}
          tabIndex={-1}
        >
          {mode === "create" ? "Cadastrar veículo" : "Editar veículo"}
        </h2>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-ink-soft">
          Informe ao menos a placa ou a identificação institucional. Os demais
          campos ajudam a equipe a conferir o veículo correto.
        </p>
      </div>

      <form
        className="grid gap-5 p-5 sm:grid-cols-2 sm:p-7 lg:grid-cols-3"
        noValidate
        onSubmit={handleSubmit(submit)}
        ref={formRef}
      >
        <div>
          <label
            className="text-sm font-semibold text-ink"
            htmlFor="fleet-plate"
          >
            Placa
          </label>
          <input
            aria-describedby={
              errorFor("plate")
                ? `fleet-plate-hint ${errorId("plate")}`
                : "fleet-plate-hint"
            }
            aria-invalid={Boolean(errorFor("plate"))}
            autoCapitalize="characters"
            className={fieldClass}
            id="fleet-plate"
            placeholder="Ex.: ABC-1234 ou ABC1D23"
            onInput={(event) => {
              event.currentTarget.value = formatVehiclePlateInput(
                event.currentTarget.value,
              );
            }}
            {...register("plate")}
          />
          <p className="mt-1.5 text-xs text-ink-soft" id="fleet-plate-hint">
            {vehiclePlateFormatHint}
          </p>
          <FieldError id={errorId("plate")} message={errorFor("plate")} />
        </div>

        <div>
          <label
            className="text-sm font-semibold text-ink"
            htmlFor="fleet-identification"
          >
            Identificação institucional
          </label>
          <input
            aria-describedby={
              errorFor("identification") ? errorId("identification") : undefined
            }
            aria-invalid={Boolean(errorFor("identification"))}
            className={fieldClass}
            id="fleet-identification"
            maxLength={100}
            placeholder="Ex.: VEÍCULO 01"
            {...register("identification")}
          />
          <FieldError
            id={errorId("identification")}
            message={errorFor("identification")}
          />
        </div>

        <div>
          <label
            className="text-sm font-semibold text-ink"
            htmlFor="fleet-type"
          >
            Tipo <span className="font-normal text-ink-soft">(opcional)</span>
          </label>
          <input
            aria-describedby={
              errorFor("vehicleType") ? errorId("vehicleType") : undefined
            }
            aria-invalid={Boolean(errorFor("vehicleType"))}
            className={fieldClass}
            id="fleet-type"
            maxLength={50}
            placeholder="Ex.: Automóvel"
            {...register("vehicleType")}
          />
          <FieldError
            id={errorId("vehicleType")}
            message={errorFor("vehicleType")}
          />
        </div>

        <div>
          <label
            className="text-sm font-semibold text-ink"
            htmlFor="fleet-brand"
          >
            Marca <span className="font-normal text-ink-soft">(opcional)</span>
          </label>
          <input
            aria-describedby={errorFor("brand") ? errorId("brand") : undefined}
            aria-invalid={Boolean(errorFor("brand"))}
            className={fieldClass}
            id="fleet-brand"
            maxLength={80}
            {...register("brand")}
          />
          <FieldError id={errorId("brand")} message={errorFor("brand")} />
        </div>

        <div>
          <label
            className="text-sm font-semibold text-ink"
            htmlFor="fleet-model"
          >
            Modelo <span className="font-normal text-ink-soft">(opcional)</span>
          </label>
          <input
            aria-describedby={errorFor("model") ? errorId("model") : undefined}
            aria-invalid={Boolean(errorFor("model"))}
            className={fieldClass}
            id="fleet-model"
            maxLength={100}
            {...register("model")}
          />
          <FieldError id={errorId("model")} message={errorFor("model")} />
        </div>

        <div>
          <label
            className="text-sm font-semibold text-ink"
            htmlFor="fleet-color"
          >
            Cor <span className="font-normal text-ink-soft">(opcional)</span>
          </label>
          <input
            aria-describedby={errorFor("color") ? errorId("color") : undefined}
            aria-invalid={Boolean(errorFor("color"))}
            className={fieldClass}
            id="fleet-color"
            maxLength={40}
            {...register("color")}
          />
          <FieldError id={errorId("color")} message={errorFor("color")} />
        </div>

        <div>
          <label
            className="text-sm font-semibold text-ink"
            htmlFor="fleet-year"
          >
            Ano <span className="font-normal text-ink-soft">(opcional)</span>
          </label>
          <input
            aria-describedby={errorFor("year") ? errorId("year") : undefined}
            aria-invalid={Boolean(errorFor("year"))}
            className={fieldClass}
            id="fleet-year"
            inputMode="numeric"
            maxLength={4}
            placeholder="Ex.: 2024"
            {...register("year")}
          />
          <FieldError id={errorId("year")} message={errorFor("year")} />
        </div>

        <ActionFeedback
          action={formErrorAction}
          className="sm:col-span-2 lg:col-span-3"
          focusOnChange={focusOnError}
          message={formError}
          tone="error"
        />
        <div className="flex flex-col-reverse gap-3 border-t border-line pt-5 sm:col-span-2 sm:flex-row sm:justify-end lg:col-span-3">
          <button
            className="ui-button ui-button--secondary"
            disabled={disabled}
            onClick={onCancel}
            type="button"
          >
            Cancelar
          </button>
          <button
            className="ui-button ui-button--primary"
            disabled={disabled}
            type="submit"
          >
            {disabled
              ? "Salvando…"
              : mode === "create"
                ? "Cadastrar veículo"
                : "Salvar alterações"}
          </button>
        </div>
      </form>
    </section>
  );
}
