import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useRef, type ReactNode } from "react";
import { useForm } from "react-hook-form";

import { ActionFeedback } from "../../../components/ui/ActionFeedback";
import {
  institutionalDriverFormSchema,
  type InstitutionalDriverFormValues,
} from "../schemas/institutionalDriverSchemas";
import type { InstitutionalDriverInput } from "../types";

const fieldClass =
  "mt-2 min-h-12 w-full rounded-xl border border-border bg-surface px-4 text-text outline-none transition placeholder:text-text-muted focus:border-primary focus:bg-surface-raised focus:ring-3 focus:ring-focus";

export type InstitutionalDriverField = keyof InstitutionalDriverFormValues;

interface InstitutionalDriverFormProps {
  busy: boolean;
  /** False when the person is already typing somewhere else. */
  focusOnError?: boolean;
  formError?: string | null;
  formErrorAction?: ReactNode;
  onCancel: () => void;
  onEdit: () => void;
  onSubmit: (input: InstitutionalDriverInput) => Promise<void>;
  serverErrors: Partial<Record<InstitutionalDriverField, string>>;
}

function errorId(field: InstitutionalDriverField) {
  return `driver-${field}-error`;
}

function optionalValue(value: string) {
  const normalized = value.trim();
  return normalized || null;
}

export function InstitutionalDriverForm({
  busy,
  focusOnError = true,
  formError,
  formErrorAction,
  onCancel,
  onEdit,
  onSubmit,
  serverErrors,
}: InstitutionalDriverFormProps) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const {
    formState: { errors, isSubmitting },
    handleSubmit,
    register,
  } = useForm<InstitutionalDriverFormValues>({
    defaultValues: { documentNumber: "", documentType: "", name: "" },
    resolver: zodResolver(institutionalDriverFormSchema),
  });
  const disabled = busy || isSubmitting;

  useEffect(() => titleRef.current?.focus(), []);

  // Take the person to the first field the server refused.
  useEffect(() => {
    if (Object.keys(serverErrors).length === 0) return;
    formRef.current
      ?.querySelector<HTMLElement>('[aria-invalid="true"]')
      ?.focus();
  }, [serverErrors]);

  function errorFor(field: InstitutionalDriverField) {
    return errors[field]?.message ?? serverErrors[field];
  }

  function fieldError(field: InstitutionalDriverField) {
    const message = errorFor(field);
    return message ? (
      <p className="mt-1.5 text-sm text-danger-text" id={errorId(field)}>
        {message}
      </p>
    ) : null;
  }

  async function submit(values: InstitutionalDriverFormValues) {
    await onSubmit({
      documentNumber: optionalValue(values.documentNumber),
      documentType: optionalValue(values.documentType),
      name: values.name.trim(),
    });
  }

  return (
    <section
      aria-labelledby="driver-form-title"
      className="mt-6 overflow-hidden rounded-xl border border-line bg-surface"
    >
      <div className="border-b border-line bg-brand-soft/30 px-5 py-5 sm:px-7">
        <p className="text-xs font-bold text-brand-dark">
          Autorização institucional
        </p>
        <h2
          className="mt-3 font-bold text-2xl text-ink"
          id="driver-form-title"
          ref={titleRef}
          tabIndex={-1}
        >
          Autorizar motorista
        </h2>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-ink-soft">
          O nome é obrigatório. Documento é opcional e não será exibido no
          catálogo; se necessário, informe tipo e número juntos.
        </p>
      </div>

      <form
        className="grid gap-5 p-5 sm:grid-cols-2 sm:p-7 lg:grid-cols-3"
        noValidate
        onChange={onEdit}
        onSubmit={handleSubmit(submit)}
        ref={formRef}
      >
        <div className="sm:col-span-2 lg:col-span-1">
          <label
            className="text-sm font-semibold text-ink"
            htmlFor="driver-name"
          >
            Nome completo
          </label>
          <input
            aria-describedby={errorFor("name") ? errorId("name") : undefined}
            aria-invalid={Boolean(errorFor("name"))}
            autoComplete="off"
            className={fieldClass}
            id="driver-name"
            maxLength={200}
            {...register("name")}
          />
          {fieldError("name")}
        </div>

        <div>
          <label
            className="text-sm font-semibold text-ink"
            htmlFor="driver-document-type"
          >
            Tipo de documento{" "}
            <span className="font-normal text-ink-soft">(opcional)</span>
          </label>
          <input
            aria-describedby={
              errorFor("documentType") ? errorId("documentType") : undefined
            }
            aria-invalid={Boolean(errorFor("documentType"))}
            autoComplete="off"
            className={fieldClass}
            id="driver-document-type"
            maxLength={10}
            placeholder="Ex.: CPF"
            {...register("documentType")}
          />
          {fieldError("documentType")}
        </div>

        <div>
          <label
            className="text-sm font-semibold text-ink"
            htmlFor="driver-document-number"
          >
            Número do documento{" "}
            <span className="font-normal text-ink-soft">(opcional)</span>
          </label>
          <input
            aria-describedby={
              errorFor("documentNumber") ? errorId("documentNumber") : undefined
            }
            aria-invalid={Boolean(errorFor("documentNumber"))}
            autoComplete="off"
            className={fieldClass}
            id="driver-document-number"
            maxLength={20}
            {...register("documentNumber")}
          />
          {fieldError("documentNumber")}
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
            {disabled ? "Autorizando…" : "Autorizar motorista"}
          </button>
        </div>
      </form>
    </section>
  );
}
