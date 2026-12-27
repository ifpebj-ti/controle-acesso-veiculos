import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";

import { ActionFeedback } from "../../../components/ui/ActionFeedback";
import { Button } from "../../../components/ui/Button";
import { ChoiceGroup } from "../../../components/ui/ChoiceGroup";
import { Icon } from "../../../components/ui/Icon";
import { SelectField } from "../../../components/ui/SelectField";
import { TextField } from "../../../components/ui/TextField";
import type { InstitutionalDriver } from "../../institutional-drivers";
import type { InstitutionalVehicle } from "../../institutional-vehicles";
import {
  composeItinerary,
  findItineraryOption,
  itineraryDetailMaxLength,
  itineraryOptions,
} from "../model/itineraryOptions";
import {
  institutionalDepartureFormSchema,
  type InstitutionalDepartureFormInput,
  type InstitutionalDepartureFormValues,
} from "../schemas/institutionalUsageSchemas";
import type {
  InstitutionalDepartureInput,
  InstitutionalUsageServerErrors,
  InstitutionalVehicleUsage,
} from "../types";

type FieldName = keyof InstitutionalDepartureFormValues;

/** In reading order, so the first error is the first one to be focused. */
const fieldIds: Record<FieldName, string> = {
  vehicleId: "usage-vehicle",
  driverId: "usage-driver",
  departureMileage: "usage-mileage",
  itineraryOption: "usage-itinerary",
  itineraryDetail: "usage-itinerary-detail",
};
const fieldOrder = Object.keys(fieldIds) as FieldName[];

const serverFields: Record<string, FieldName> = {
  departureMileage: "departureMileage",
  driverId: "driverId",
  itinerary: "itineraryDetail",
  vehicle: "vehicleId",
  vehicleId: "vehicleId",
};

interface InstitutionalDepartureFormProps {
  busy: boolean;
  drivers: InstitutionalDriver[];
  formError?: string | null;
  formErrorTakesFocus: boolean;
  onCancel: () => void;
  onSubmit: (input: InstitutionalDepartureInput) => Promise<void>;
  /** Empty while unknown: nothing is blocked and the server decides. */
  openUsages: InstitutionalVehicleUsage[];
  serverErrors: InstitutionalUsageServerErrors;
  vehicles: InstitutionalVehicle[];
}

function vehicleLabel(vehicle: InstitutionalVehicle) {
  const identity =
    vehicle.plate ?? vehicle.identification ?? `Veículo ${vehicle.id}`;
  const description = [vehicle.brand, vehicle.model].filter(Boolean).join(" ");
  return description ? `${identity} — ${description}` : identity;
}

function availabilityMessage(
  vehicles: { away: number; total: number },
  drivers: { away: number; total: number },
) {
  if (vehicles.total === 0 || drivers.total === 0)
    return "Para registrar uma saída, é preciso ter ao menos um veículo e um motorista ativos no cadastro da frota.";
  const noVehicle = vehicles.away === vehicles.total;
  const noDriver = drivers.away === drivers.total;
  if (!noVehicle && !noDriver) return null;
  const missing =
    noVehicle && noDriver
      ? "Todos os veículos e motoristas estão em viagem."
      : noVehicle
        ? "Todos os veículos estão em viagem."
        : "Todos os motoristas estão em viagem.";
  return `${missing} Registre um retorno em “Veículos em uso” para liberar uma nova saída.`;
}

function focusFirst(names: FieldName[]) {
  const first = fieldOrder.find((name) => names.includes(name));
  if (first) document.getElementById(fieldIds[first])?.focus();
}

function FieldLabel({
  children,
  htmlFor,
}: {
  children: ReactNode;
  htmlFor: string;
}) {
  return (
    <label className="field-label" htmlFor={htmlFor}>
      {children} <span className="text-danger-text">*</span>
    </label>
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? (
    <p className="mt-1.5 text-sm text-danger-text" id={id}>
      {message}
    </p>
  ) : null;
}

function AwayHint({
  away,
  id,
  total,
}: {
  away: number;
  id: string;
  total: number;
}) {
  return away > 0 ? (
    <p className="mt-1.5 text-sm text-text-muted" id={id}>
      Em viagem agora: {away} de {total}.
    </p>
  ) : null;
}

export function InstitutionalDepartureForm({
  busy,
  drivers,
  formError,
  formErrorTakesFocus,
  onCancel,
  onSubmit,
  openUsages,
  serverErrors,
  vehicles,
}: InstitutionalDepartureFormProps) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const {
    clearErrors,
    control,
    formState: { errors },
    handleSubmit,
    register,
    setError,
    setValue,
  } = useForm<
    InstitutionalDepartureFormInput,
    unknown,
    InstitutionalDepartureFormValues
  >({
    defaultValues: {
      departureMileage: "",
      driverId: 0,
      itineraryDetail: "",
      itineraryOption: "",
      vehicleId: 0,
    },
    resolver: zodResolver(institutionalDepartureFormSchema),
    shouldFocusError: false,
  });
  const itinerary = findItineraryOption(
    useWatch({ control, name: "itineraryOption" }),
  );

  const vehicleId = useWatch({ control, name: "vehicleId" });
  const typedMileage = useWatch({ control, name: "departureMileage" });
  const lastReturn =
    vehicles.find((vehicle) => vehicle.id === vehicleId)?.lastReturnMileage ??
    null;
  const belowLastReturn =
    lastReturn !== null &&
    typedMileage.trim() !== "" &&
    Number(typedMileage) < lastReturn;

  // Open usages carry the person of the driver, not the authorization id.
  const vehiclesAway = new Set(openUsages.map((usage) => usage.vehicleId));
  const driversAway = new Set(openUsages.map((usage) => usage.driverId));
  const vehicleCount = {
    away: vehicles.filter((vehicle) => vehiclesAway.has(vehicle.id)).length,
    total: vehicles.length,
  };
  const driverCount = {
    away: drivers.filter((driver) => driversAway.has(driver.personId)).length,
    total: drivers.length,
  };
  const unavailable = availabilityMessage(vehicleCount, driverCount);

  const [openedUnavailable] = useState(unavailable !== null);

  useEffect(() => {
    // The vehicle is the first required choice. Without one, read the reason.
    if (openedUnavailable) titleRef.current?.focus();
    else document.getElementById(fieldIds.vehicleId)?.focus();
  }, [openedUnavailable]);

  useEffect(() => {
    const names = Object.entries(serverErrors).flatMap(([key, message]) => {
      const name = serverFields[key];
      if (!name) return [];
      setError(name, { message, type: "server" });
      return [name];
    });
    focusFirst(names);
  }, [serverErrors, setError]);

  function describedBy(...ids: (false | string)[]) {
    return ids.filter(Boolean).join(" ") || undefined;
  }

  async function submit(values: InstitutionalDepartureFormValues) {
    await onSubmit({
      departureMileage: values.departureMileage,
      driverId: values.driverId,
      itinerary: composeItinerary(
        values.itineraryOption,
        values.itineraryDetail,
      ),
      vehicleId: values.vehicleId,
    });
  }

  return (
    <section
      aria-labelledby="institutional-departure-title"
      className="mt-6 rounded-xl border border-line bg-surface p-4 sm:p-6"
    >
      <h2
        className="text-2xl font-bold text-text"
        id="institutional-departure-title"
        ref={titleRef}
        tabIndex={-1}
      >
        Registrar saída institucional
      </h2>
      <p className="mt-1 text-sm text-text-muted">
        O horário é registrado pelo sistema.{" "}
        <span className="font-bold text-danger-text">*</span> Campo obrigatório
      </p>
      <form
        className="mt-5 grid gap-x-6 gap-y-5 md:grid-cols-2 lg:grid-cols-3"
        noValidate
        onSubmit={handleSubmit(submit, (invalid) =>
          focusFirst(Object.keys(invalid) as FieldName[]),
        )}
      >
        {unavailable && (
          <p
            className="col-span-full rounded-xl border border-warning-border bg-warning-surface p-4 text-warning-text"
            role="status"
          >
            {unavailable}
          </p>
        )}
        <div>
          <FieldLabel htmlFor="usage-vehicle">Veículo institucional</FieldLabel>
          <Controller
            control={control}
            name="vehicleId"
            render={({ field }) => (
              <SelectField
                aria-describedby={describedBy(
                  vehicleCount.away > 0 && "usage-vehicle-away",
                  Boolean(errors.vehicleId) && "usage-vehicle-error",
                )}
                aria-invalid={Boolean(errors.vehicleId)}
                className="mt-2"
                disabled={busy}
                id="usage-vehicle"
                name={field.name}
                onBlur={field.onBlur}
                onValueChange={(value) => field.onChange(Number(value))}
                options={[
                  { label: "Selecione um veículo", value: "0" },
                  ...vehicles.map((vehicle) => {
                    const away = vehiclesAway.has(vehicle.id);
                    return {
                      disabled: away,
                      label: `${vehicleLabel(vehicle)}${away ? " (em viagem)" : ""}`,
                      value: String(vehicle.id),
                    };
                  }),
                ]}
                required
                value={String(field.value)}
              />
            )}
          />
          <AwayHint id="usage-vehicle-away" {...vehicleCount} />
          <FieldError
            id="usage-vehicle-error"
            message={errors.vehicleId?.message}
          />
        </div>
        <div>
          <FieldLabel htmlFor="usage-driver">Motorista autorizado</FieldLabel>
          <Controller
            control={control}
            name="driverId"
            render={({ field }) => (
              <SelectField
                aria-describedby={describedBy(
                  driverCount.away > 0 && "usage-driver-away",
                  Boolean(errors.driverId) && "usage-driver-error",
                )}
                aria-invalid={Boolean(errors.driverId)}
                className="mt-2"
                disabled={busy}
                id="usage-driver"
                name={field.name}
                onBlur={field.onBlur}
                onValueChange={(value) => field.onChange(Number(value))}
                options={[
                  { label: "Selecione um motorista", value: "0" },
                  ...drivers.map((driver) => {
                    const away = driversAway.has(driver.personId);
                    return {
                      disabled: away,
                      label: `${driver.name}${away ? " (em viagem)" : ""}`,
                      value: String(driver.personId),
                    };
                  }),
                ]}
                required
                value={String(field.value)}
              />
            )}
          />
          <AwayHint id="usage-driver-away" {...driverCount} />
          <FieldError
            id="usage-driver-error"
            message={errors.driverId?.message}
          />
        </div>
        <div>
          <FieldLabel htmlFor="usage-mileage">
            Quilometragem de saída
          </FieldLabel>
          <TextField
            aria-describedby={describedBy(
              lastReturn !== null && "usage-mileage-last-return",
              belowLastReturn && "usage-mileage-warning",
              Boolean(errors.departureMileage) && "usage-mileage-error",
            )}
            aria-invalid={Boolean(errors.departureMileage)}
            className="mt-2"
            disabled={busy}
            id="usage-mileage"
            inputMode="numeric"
            min={0}
            type="number"
            {...register("departureMileage")}
          />
          {lastReturn !== null && (
            <p
              className="mt-1.5 text-sm text-text-muted"
              id="usage-mileage-last-return"
            >
              Último retorno: {lastReturn.toLocaleString("pt-BR")} km
            </p>
          )}
          <div role="status">
            {belowLastReturn && (
              <p
                className="mt-2 rounded-xl border border-warning-border bg-warning-surface p-3 text-sm text-warning-text"
                id="usage-mileage-warning"
              >
                Menor que o último retorno deste veículo. Confira o painel. Se
                estiver certo, pode registrar.
              </p>
            )}
          </div>
          <FieldError
            id="usage-mileage-error"
            message={errors.departureMileage?.message}
          />
        </div>
        <fieldset className="col-span-full" disabled={busy}>
          <legend className="field-label" id="usage-itinerary-label">
            Itinerário <span className="text-danger-text">*</span>
          </legend>
          <Controller
            control={control}
            name="itineraryOption"
            render={({ field }) => (
              <ChoiceGroup
                describedBy={
                  errors.itineraryOption ? "usage-itinerary-error" : undefined
                }
                firstOptionRef={(element) => {
                  if (element) element.id = fieldIds.itineraryOption;
                }}
                invalid={Boolean(errors.itineraryOption)}
                labelledBy="usage-itinerary-label"
                onBlur={field.onBlur}
                onSelect={(value, byArrowKey) => {
                  if (value !== field.value) {
                    // A city or note belongs to the option it was typed for.
                    setValue("itineraryDetail", "");
                    clearErrors(["itineraryDetail", "itineraryOption"]);
                    field.onChange(value);
                  }
                  if (!byArrowKey && findItineraryOption(value)?.detailRequired)
                    window.requestAnimationFrame(() =>
                      document
                        .getElementById(fieldIds.itineraryDetail)
                        ?.focus(),
                    );
                }}
                options={itineraryOptions}
                value={field.value}
              />
            )}
          />
          <FieldError
            id="usage-itinerary-error"
            message={errors.itineraryOption?.message}
          />
          {itinerary && (
            <div className="mt-4 max-w-2xl">
              <label className="field-label" htmlFor="usage-itinerary-detail">
                {itinerary.detailLabel}{" "}
                {itinerary.detailRequired ? (
                  <span className="text-danger-text">*</span>
                ) : (
                  <span className="font-normal text-text-muted">
                    (opcional)
                  </span>
                )}
              </label>
              <TextField
                aria-describedby={describedBy(
                  Boolean(errors.itineraryDetail) &&
                    "usage-itinerary-detail-error",
                )}
                aria-invalid={Boolean(errors.itineraryDetail)}
                autoComplete="off"
                className="mt-2"
                id="usage-itinerary-detail"
                maxLength={itineraryDetailMaxLength(itinerary.value)}
                placeholder={itinerary.detailPlaceholder}
                {...register("itineraryDetail")}
              />
              <FieldError
                id="usage-itinerary-detail-error"
                message={errors.itineraryDetail?.message}
              />
            </div>
          )}
        </fieldset>
        <ActionFeedback
          className="col-span-full"
          focusOnChange={formErrorTakesFocus}
          message={formError}
          tone="error"
        />
        <div className="col-span-full flex flex-col gap-3 border-t border-line pt-4 sm:flex-row">
          <Button
            className="ui-button--large w-full sm:w-auto"
            disabled={busy || Boolean(unavailable)}
            type="submit"
          >
            <Icon name="gate-exit" size={24} />
            {busy ? "Registrando…" : "Registrar saída"}
          </Button>
          <Button
            className="ui-button--large w-full border-transparent! bg-transparent! underline underline-offset-4 sm:w-auto"
            disabled={busy}
            onClick={onCancel}
            type="button"
            variant="secondary"
          >
            Fechar formulário
          </Button>
        </div>
      </form>
    </section>
  );
}
