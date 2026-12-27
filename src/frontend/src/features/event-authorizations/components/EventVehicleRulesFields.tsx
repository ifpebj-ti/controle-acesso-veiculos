import { useRef, useState } from "react";
import {
  useFieldArray,
  useWatch,
  type Control,
  type FieldErrors,
  type UseFormRegister,
  type UseFormSetValue,
} from "react-hook-form";

import { Button } from "../../../components/ui/Button";
import { Icon } from "../../../components/ui/Icon";
import { TextField } from "../../../components/ui/TextField";
import { vehicleTypeOptions } from "../../access-records/model/entryOptions";
import {
  formatVehiclePlateInput,
  vehiclePlateFormatHint,
} from "../../vehicle-plates/vehiclePlate";
import { describedBy } from "../model/describedBy";
import { newVehicleRow, savedVehicleRow } from "../model/eventFormValues";
import { vehicleRuleName } from "../model/vehicleRules";
import type { EventAuthorizationFormValues } from "../schemas/eventAuthorizationSchemas";
import type {
  EventAuthorizationServerErrors,
  EventVehicleRule,
} from "../types";
import { FieldError } from "./FieldError";

interface EventVehicleRulesFieldsProps {
  control: Control<EventAuthorizationFormValues>;
  disabled: boolean;
  errors: FieldErrors<EventAuthorizationFormValues>;
  register: UseFormRegister<EventAuthorizationFormValues>;
  savedRules: EventVehicleRule[];
  serverErrors: EventAuthorizationServerErrors;
  setValue: UseFormSetValue<EventAuthorizationFormValues>;
}

const modeLabels = {
  plate: "Placa conhecida",
  quota: "Sem placa: reservar vagas",
} as const;

export function EventVehicleRulesFields({
  control,
  disabled,
  errors,
  register,
  savedRules,
  serverErrors,
  setValue,
}: EventVehicleRulesFieldsProps) {
  const { append, fields, remove, update } = useFieldArray({
    control,
    name: "vehicleRules",
  });
  const watchedRules = useWatch({ control, name: "vehicleRules" });
  const addButton = useRef<HTMLButtonElement>(null);
  // Server errors name a position. They stop matching once a row is removed.
  const [outdatedErrors, setOutdatedErrors] =
    useState<EventAuthorizationServerErrors | null>(null);
  const rowErrors = outdatedErrors === serverErrors ? {} : serverErrors;
  const rulesMessage =
    typeof errors.vehicleRules?.message === "string"
      ? errors.vehicleRules.message
      : serverErrors.vehicleRules;
  const rows = fields.map((field, index) => watchedRules?.[index] ?? field);

  // Somebody may have registered an entry after this form was opened.
  const refusedRemovals = savedRules.filter(
    (rule) =>
      serverErrors[`removedVehicleRules[${rule.id}]`] &&
      !rows.some((row) => row.ruleId === rule.id),
  );

  function focusRow(index: number) {
    window.requestAnimationFrame(() =>
      document.getElementById(`event-rule-${index}`)?.focus(),
    );
  }

  /** The refusal says there is an entry, so the row comes back locked. */
  function restore(rule: EventVehicleRule, index: number) {
    const row = { ...savedVehicleRow(rule), locked: true };
    if (index < fields.length) {
      setOutdatedErrors(serverErrors);
      update(index, row);
    } else append(row, { shouldFocus: false });
    focusRow(index);
  }

  return (
    <fieldset
      aria-describedby={describedBy(
        "event-rules-hint",
        rulesMessage && "event-rules-error",
      )}
      aria-invalid={Boolean(rulesMessage)}
      className="border-t border-line pt-5"
    >
      <legend className="float-left w-full text-xl font-bold text-text">
        Veículos autorizados
      </legend>
      <p className="clear-both text-text-muted" id="event-rules-hint">
        Cada veículo entra e sai quantas vezes precisar até o fim do evento.
      </p>
      <datalist id="event-vehicle-types">
        {vehicleTypeOptions
          .filter((option) => option !== "Outro")
          .map((option) => (
            <option key={option} value={option} />
          ))}
      </datalist>

      <div className="mt-2 divide-y divide-line">
        {fields.map((field, index) => {
          const row = rows[index];
          const id = `event-rule-${index}`;
          const ruleErrors = errors.vehicleRules?.[index];
          const savedRule = savedRules.find((rule) => rule.id === row.ruleId);
          const rowMessage =
            rowErrors[`vehicleRules[${index}]`] ??
            (row.locked || row.ruleId === null
              ? undefined
              : rowErrors[`removedVehicleRules[${row.ruleId}]`]);
          const rowErrorId = rowMessage && `${id}-error`;
          const reasonId = `${id}-reason`;
          const messageFor = (key: "vehicleType" | "quantity" | "plate") =>
            ruleErrors?.[key]?.message ??
            rowErrors[`vehicleRules[${index}].${key}`] ??
            rowErrors[`vehicleRules.${index}.${key}`];
          const typeMessage = messageFor("vehicleType");
          const quantityMessage = messageFor("quantity");
          const plateMessage = messageFor("plate");

          const quantityField = (
            <div>
              <label className="field-label" htmlFor={`${id}-quantity`}>
                Número de vagas
              </label>
              <TextField
                aria-describedby={describedBy(
                  row.locked && reasonId,
                  quantityMessage && `${id}-quantity-error`,
                  rowErrorId,
                )}
                aria-invalid={Boolean(quantityMessage || rowMessage)}
                className="mt-2"
                disabled={disabled}
                id={`${id}-quantity`}
                inputMode="numeric"
                max={1000}
                min={row.minimumQuantity}
                type="number"
                {...register(`vehicleRules.${index}.quantity`)}
              />
              <FieldError
                id={`${id}-quantity-error`}
                message={quantityMessage}
              />
            </div>
          );

          return (
            <fieldset
              aria-describedby={describedBy(rowErrorId, row.locked && reasonId)}
              aria-invalid={Boolean(rowMessage)}
              className="py-4 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
              data-focus-on-error={
                (rowMessage && row.locked && row.mode === "plate") || undefined
              }
              id={id}
              key={field.id}
              tabIndex={-1}
            >
              <legend className="float-left font-semibold text-text">
                Veículo {index + 1}
              </legend>
              <div className="clear-both pt-2">
                {row.locked ? (
                  <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_9rem]">
                    <div>
                      <p className="flex items-start gap-2 text-lg font-semibold text-text">
                        <Icon className="mt-1 shrink-0" name="lock" size={18} />
                        {vehicleRuleName({
                          plate: row.mode === "plate" ? row.plate : null,
                          vehicleType: row.vehicleType,
                        })}
                      </p>
                      <p className="mt-1 text-text-muted" id={reasonId}>
                        {row.mode === "plate"
                          ? "Já entrou neste evento. Por isso, não pode ser removido nem trocado."
                          : `Já há entradas deste tipo. Só o número de vagas muda, com mínimo de ${row.minimumQuantity}.`}
                      </p>
                      <FieldError
                        id={`${id}-type-error`}
                        message={plateMessage ?? typeMessage}
                      />
                    </div>
                    {row.mode === "quota" && quantityField}
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap gap-x-6">
                      {(["plate", "quota"] as const).map((value) => (
                        <label
                          className="flex min-h-11 cursor-pointer items-center gap-2.5 text-text"
                          key={value}
                        >
                          <input
                            className="size-5 shrink-0 accent-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
                            disabled={disabled}
                            type="radio"
                            value={value}
                            {...register(`vehicleRules.${index}.mode`, {
                              onChange: () => {
                                if (value === "plate")
                                  setValue(`vehicleRules.${index}.quantity`, 1);
                              },
                            })}
                          />
                          {modeLabels[value]}
                        </label>
                      ))}
                    </div>
                    <div
                      className={`mt-2 grid gap-4 ${
                        row.mode === "plate"
                          ? "md:grid-cols-[15rem_minmax(0,1fr)_auto]"
                          : "md:grid-cols-[minmax(0,1fr)_9rem_auto]"
                      }`}
                    >
                      {row.mode === "plate" && (
                        <div>
                          <label
                            className="field-label"
                            htmlFor={`${id}-plate`}
                          >
                            Placa
                          </label>
                          <TextField
                            aria-describedby={describedBy(
                              `${id}-plate-hint`,
                              plateMessage && `${id}-plate-error`,
                              rowErrorId,
                            )}
                            aria-invalid={Boolean(plateMessage || rowMessage)}
                            autoCapitalize="characters"
                            autoComplete="off"
                            className="mt-2"
                            disabled={disabled}
                            id={`${id}-plate`}
                            onInput={(event) => {
                              event.currentTarget.value =
                                formatVehiclePlateInput(
                                  event.currentTarget.value,
                                );
                            }}
                            placeholder="Ex.: ABC1D23"
                            spellCheck={false}
                            {...register(`vehicleRules.${index}.plate`)}
                          />
                          <p
                            className="mt-1.5 text-sm text-text-muted"
                            id={`${id}-plate-hint`}
                          >
                            {vehiclePlateFormatHint}
                          </p>
                          <FieldError
                            id={`${id}-plate-error`}
                            message={plateMessage}
                          />
                        </div>
                      )}
                      <div>
                        <label className="field-label" htmlFor={`${id}-type`}>
                          Tipo do veículo
                        </label>
                        <TextField
                          aria-describedby={describedBy(
                            typeMessage && `${id}-type-error`,
                            rowErrorId,
                          )}
                          aria-invalid={Boolean(typeMessage || rowMessage)}
                          autoComplete="off"
                          className="mt-2"
                          disabled={disabled}
                          id={`${id}-type`}
                          list="event-vehicle-types"
                          maxLength={50}
                          placeholder="Ex.: Van"
                          {...register(`vehicleRules.${index}.vehicleType`)}
                        />
                        <FieldError
                          id={`${id}-type-error`}
                          message={typeMessage}
                        />
                      </div>
                      {row.mode === "quota" && quantityField}
                      <Button
                        aria-label={`Remover veículo ${index + 1}`}
                        className="self-start justify-self-start md:mt-[1.9rem]"
                        disabled={disabled || fields.length === 1}
                        onClick={() => {
                          setOutdatedErrors(serverErrors);
                          remove(index);
                          addButton.current?.focus();
                        }}
                        variant="danger-quiet"
                      >
                        Remover
                      </Button>
                    </div>
                    {row.mode === "quota" && (
                      <p className="mt-2 text-sm text-text-muted">
                        Sem a placa, outro veículo do mesmo tipo pode usar a
                        vaga enquanto o primeiro estiver fora.
                      </p>
                    )}
                  </>
                )}
                {rowMessage && (
                  <FieldError id={`${id}-error`} message={rowMessage} />
                )}
                {rowMessage && savedRule && !row.locked && (
                  <Button
                    className="mt-2"
                    disabled={disabled}
                    onClick={() => restore(savedRule, index)}
                    variant="secondary"
                  >
                    Voltar para {vehicleRuleName(savedRule)}
                  </Button>
                )}
              </div>
            </fieldset>
          );
        })}
      </div>

      {refusedRemovals.map((rule) => (
        <div
          className="mb-4 rounded-xl border border-danger-border bg-danger-surface p-4 text-danger-text focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
          data-focus-on-error
          key={rule.id}
          role="group"
          aria-labelledby={`event-removed-rule-${rule.id}`}
          tabIndex={-1}
        >
          <p id={`event-removed-rule-${rule.id}`}>
            <strong>{vehicleRuleName(rule)}:</strong>{" "}
            {serverErrors[`removedVehicleRules[${rule.id}]`]}
          </p>
          <Button
            className="mt-3"
            disabled={disabled}
            onClick={() => restore(rule, fields.length)}
            variant="secondary"
          >
            Recolocar na lista
          </Button>
        </div>
      ))}
      <Button
        disabled={disabled || fields.length >= 100}
        onClick={() =>
          append(newVehicleRow(), {
            focusName: `vehicleRules.${fields.length}.plate`,
          })
        }
        ref={addButton}
        variant="secondary"
      >
        <Icon name="plus" size={18} />
        Adicionar veículo
      </Button>
      <FieldError id="event-rules-error" message={rulesMessage} />
    </fieldset>
  );
}
