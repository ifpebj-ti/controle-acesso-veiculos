import { useId, useState, type FormEvent } from "react";

import { Button } from "../../../components/ui/Button";
import { Icon } from "../../../components/ui/Icon";
import { SelectField } from "../../../components/ui/SelectField";
import { TextField } from "../../../components/ui/TextField";
import { campusTimeZone } from "../../../lib/campusTime";
import { formatVehiclePlateInput } from "../../vehicle-plates/vehiclePlate";
import {
  generalAccessCategoryOptions,
  getAccessCategoryLabel,
} from "../model/accessCategories";
import { accessSituationLabels } from "../model/accessSituation";
import type { AccessHistoryFilters as AppliedFilters } from "../types";
import type {
  AccessHistoryFilterDraft,
  AccessHistoryRequestStatus,
  PeriodPreset,
} from "../hooks/useAccessHistory";

interface AccessHistoryFiltersProps {
  appliedFilters: AppliedFilters;
  draft: AccessHistoryFilterDraft;
  requestStatus: AccessHistoryRequestStatus;
  onApply: () => void;
  onClear: () => void;
  onDraftChange: (draft: AccessHistoryFilterDraft) => void;
  onPeriodChange: (period: PeriodPreset) => void;
}

const periodFormatter = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeZone: campusTimeZone,
});

// On a phone the open filters fill the whole screen and hide the records.
const startsExpanded = () => window.innerWidth >= 640;

export function AccessHistoryFilters({
  appliedFilters,
  draft,
  requestStatus,
  onApply,
  onClear,
  onDraftChange,
  onPeriodChange,
}: AccessHistoryFiltersProps) {
  const [expanded, setExpanded] = useState(startsExpanded);
  const filterId = useId();
  const periodId = `${filterId}-periodo`;
  function submit(event: FormEvent) {
    event.preventDefault();

    if (requestStatus === "loading") return;

    onApply();
  }

  function update(values: Partial<AccessHistoryFilterDraft>) {
    onDraftChange({ ...draft, ...values });
  }

  return (
    <form className="filter-panel" onSubmit={submit}>
      <div className="px-4 py-4 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h2 className="text-xl font-bold text-text">Encontre um registro</h2>
          <div className="flex flex-wrap gap-2">
            {expanded && (
              <Button
                className="border-transparent! bg-transparent! underline underline-offset-4"
                onClick={onClear}
                type="button"
                variant="secondary"
              >
                Limpar filtros
              </Button>
            )}
            <Button
              aria-controls={`${periodId} ${filterId}`}
              aria-expanded={expanded}
              onClick={() => setExpanded((open) => !open)}
              type="button"
              variant="secondary"
            >
              {expanded ? "Recolher filtros" : "Mostrar filtros"}
            </Button>
          </div>
        </div>

        {!expanded && (
          <ul
            aria-label="Filtros aplicados"
            className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-base [overflow-wrap:anywhere]"
          >
            {appliedFilters.from && appliedFilters.to && (
              <li>
                Período: {periodFormatter.format(new Date(appliedFilters.from))}{" "}
                a {periodFormatter.format(new Date(appliedFilters.to))}
              </li>
            )}
            {appliedFilters.plate && <li>Placa: {appliedFilters.plate}</li>}
            {appliedFilters.driverName && (
              <li>Condutor: {appliedFilters.driverName}</li>
            )}
            {appliedFilters.status && (
              <li>
                Situação:{" "}
                {appliedFilters.status === "Aberto"
                  ? accessSituationLabels.open
                  : accessSituationLabels.closed}
              </li>
            )}
            {appliedFilters.categoryName && (
              <li>
                Categoria: {getAccessCategoryLabel(appliedFilters.categoryName)}
              </li>
            )}
          </ul>
        )}

        <fieldset className="mt-3" hidden={!expanded} id={periodId}>
          <legend className="field-label">Período</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {[
              ["7", "7 dias"],
              ["30", "30 dias"],
              ["90", "90 dias"],
              ["365", "12 meses"],
              ["custom", "Personalizado"],
            ].map(([value, label]) => (
              <Button
                aria-pressed={draft.period === value}
                className="text-sm"
                key={value}
                onClick={() => onPeriodChange(value as PeriodPreset)}
                type="button"
                variant={draft.period === value ? "primary" : "secondary"}
              >
                {label}
              </Button>
            ))}
          </div>
        </fieldset>
      </div>

      <div
        className="px-4 pb-4 sm:px-5 sm:pb-5"
        hidden={!expanded}
        id={filterId}
      >
        <div className="grid items-end gap-4 md:grid-cols-2 xl:grid-cols-[minmax(0,0.8fr)_minmax(0,1fr)_minmax(0,0.8fr)_minmax(0,1fr)_auto]">
          <div>
            <label className="field-label" htmlFor="history-plate">
              Placa
            </label>
            <TextField
              className="mt-2 text-sm"
              id="history-plate"
              onChange={(event) =>
                update({ plate: formatVehiclePlateInput(event.target.value) })
              }
              placeholder="Ex.: DEM1A23"
              value={draft.plate}
            />
          </div>
          <div>
            <label className="field-label" htmlFor="history-driver">
              Condutor
            </label>
            <TextField
              className="mt-2 text-sm"
              id="history-driver"
              maxLength={200}
              onChange={(event) => update({ driverName: event.target.value })}
              placeholder="Nome do condutor"
              value={draft.driverName}
            />
          </div>
          <div>
            <label className="field-label" htmlFor="history-status">
              Situação
            </label>
            <SelectField
              className="mt-2 text-sm"
              id="history-status"
              onValueChange={(value) => update({ status: value })}
              options={[
                { label: "Todas", value: "" },
                { label: accessSituationLabels.open, value: "Aberto" },
                { label: accessSituationLabels.closed, value: "Encerrado" },
              ]}
              value={draft.status}
            />
          </div>
          <div>
            <label className="field-label" htmlFor="history-category">
              Categoria
            </label>
            <SelectField
              className="mt-2 text-sm"
              id="history-category"
              onValueChange={(value) => update({ categoryName: value })}
              options={[
                { label: "Todas", value: "" },
                ...generalAccessCategoryOptions,
              ]}
              value={draft.categoryName}
            />
          </div>
          <Button
            aria-disabled={requestStatus === "loading"}
            className="w-full md:col-span-2 xl:col-span-1"
            type="submit"
          >
            <Icon aria-hidden="true" name="search" size={17} />
            {requestStatus === "loading" ? "Consultando…" : "Aplicar filtros"}
          </Button>
        </div>

        {draft.period === "custom" && (
          <div className="reveal mt-4 grid min-w-0 gap-4 md:grid-cols-2 xl:max-w-2xl">
            <div className="min-w-0">
              <label className="field-label" htmlFor="history-from">
                Data inicial
              </label>
              <TextField
                className="mt-2 block max-w-full text-sm"
                id="history-from"
                max={draft.toDate}
                onChange={(event) =>
                  update({ fromDate: event.target.value, period: "custom" })
                }
                required
                type="date"
                value={draft.fromDate}
              />
            </div>
            <div className="min-w-0">
              <label className="field-label" htmlFor="history-to">
                Data final
              </label>
              <TextField
                className="mt-2 block max-w-full text-sm"
                id="history-to"
                min={draft.fromDate}
                onChange={(event) =>
                  update({ toDate: event.target.value, period: "custom" })
                }
                required
                type="date"
                value={draft.toDate}
              />
            </div>
          </div>
        )}
      </div>
    </form>
  );
}
