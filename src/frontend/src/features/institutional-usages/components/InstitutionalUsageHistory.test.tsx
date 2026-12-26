import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState, type ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";

import { selectFieldOption } from "../../../test/selectField";
import type { InstitutionalVehicle } from "../../institutional-vehicles";
import type { InstitutionalVehicleUsage } from "../types";
import { InstitutionalUsageHistory } from "./InstitutionalUsageHistory";

type HistoryProps = ComponentProps<typeof InstitutionalUsageHistory>;

const draft: HistoryProps["draft"] = {
  fromUtc: "2026-12-01T08:00",
  toUtc: "2026-12-10T18:00",
  plate: "",
  vehicleIdentification: "",
  page: 1,
  pageSize: 20,
};

const vehicle: InstitutionalVehicle = {
  brand: null,
  color: null,
  createdAtUtc: "2026-12-01T08:00:00Z",
  id: 4,
  identification: null,
  model: null,
  plate: null,
  vehicleType: "Automóvel",
  year: null,
};

const usage: InstitutionalVehicleUsage = {
  id: 3,
  vehicleId: vehicle.id,
  driverId: 2,
  driverName: "Motorista fictício",
  plate: null,
  vehicleIdentification: null,
  departureAtUtc: "2026-12-10T09:00:00Z",
  departureMileage: 500,
  itinerary: "Trajeto fictício",
  returnAtUtc: null,
  returnMileage: null,
  status: "EmUso",
  createdById: 1,
  updatedById: null,
};

function renderHistory(overrides: Partial<HistoryProps> = {}) {
  const props: HistoryProps = {
    catalogsReady: true,
    draft,
    drivers: [],
    errorMessage: null,
    onApply: vi.fn(),
    onChange: vi.fn(),
    onClear: vi.fn(),
    onPageChange: vi.fn(),
    onRetry: vi.fn(),
    page: null,
    periodError: null,
    renderMileageAction: () => null,
    serverErrors: {},
    status: "idle",
    vehicles: [vehicle],
    ...overrides,
  };

  function HistoryHarness() {
    const [filters, setFilters] = useState(props.draft);
    return (
      <InstitutionalUsageHistory
        {...props}
        draft={filters}
        onChange={(next) => {
          setFilters(next);
          props.onChange(next);
        }}
      />
    );
  }

  render(<HistoryHarness />);
  return props;
}

describe("InstitutionalUsageHistory", () => {
  it("attaches API error messages to filters and retains the period hint", () => {
    const serverErrors = {
      driverId: "Motorista indisponível.",
      period: "Período rejeitado.",
      plate: "Placa rejeitada.",
      vehicleId: "Veículo indisponível.",
      vehicleIdentification: "Identificação inválida.",
    };
    renderHistory({ serverErrors });
    for (const [name, message] of [
      ["Placa", serverErrors.plate],
      ["Identificação da frota", serverErrors.vehicleIdentification],
      ["Veículo ativo", serverErrors.vehicleId],
      ["Motorista ativo", serverErrors.driverId],
    ]) {
      const field = screen.getByLabelText(name);
      expect(field).toBeInvalid();
      expect(field).toHaveAccessibleDescription(message);
    }
    for (const label of ["Início do período", "Fim do período"]) {
      const control = screen.getByLabelText(label);
      expect(control).toBeInvalid();
      expect(control).toHaveAccessibleDescription(
        /intervalo máximo de 366 dias.*Período rejeitado/,
      );
    }
  });

  it("preserves typed filters and can filter by a vehicle with a missing label", async () => {
    const user = userEvent.setup();
    const { onChange, onApply } = renderHistory();
    fireEvent.change(screen.getByLabelText("Início do período"), {
      target: { value: "2026-12-02T09:00" },
    });
    fireEvent.change(screen.getByLabelText("Fim do período"), {
      target: { value: "2026-12-09T18:00" },
    });
    fireEvent.change(
      screen.getByRole("textbox", { name: "Identificação da frota" }),
      {
        target: { value: "FROTA" },
      },
    );
    const vehiclePicker = screen.getByRole("combobox", {
      name: "Veículo ativo",
    });
    await selectFieldOption(user, vehiclePicker, "4");
    expect(vehiclePicker).toHaveTextContent("Veículo 4");
    expect(onChange).toHaveBeenLastCalledWith({
      ...draft,
      fromUtc: "2026-12-02T09:00",
      toUtc: "2026-12-09T18:00",
      vehicleIdentification: "FROTA",
      vehicleId: 4,
    });
    await selectFieldOption(user, vehiclePicker, "");
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ vehicleId: undefined }),
    );
    await user.click(screen.getByRole("button", { name: "Aplicar filtros" }));
    expect(onApply).toHaveBeenCalledOnce();
  });

  it("keeps free-text filters usable while both catalogs are unavailable", () => {
    renderHistory({ catalogsReady: false });
    expect(
      screen.getByRole("combobox", { name: "Veículo ativo" }),
    ).toBeDisabled();
    expect(
      screen.getByRole("combobox", { name: "Motorista ativo" }),
    ).toBeDisabled();
    expect(
      screen.getByRole("textbox", { name: "Identificação da frota" }),
    ).toBeEnabled();
    expect(
      screen.getByRole("button", { name: "Aplicar filtros" }),
    ).toBeEnabled();
  });

  it("separates open and completed usage and supports backward pagination", async () => {
    const user = userEvent.setup();
    const { onPageChange } = renderHistory({
      status: "ready",
      page: {
        items: [
          usage,
          {
            ...usage,
            id: 8,
            driverName: "Outro motorista fictício",
            plate: null,
            vehicleIdentification: "PATRIMÔNIO FICTÍCIO",
            vehicleId: 12,
            status: "Concluido",
            returnAtUtc: "2026-12-10T10:00:00Z",
            returnMileage: 500,
          },
        ],
        page: 2,
        pageSize: 2,
        totalCount: 4,
        totalPages: 2,
      },
      vehicles: [],
    });
    const [open, closed] = screen.getAllByRole("article");
    expect(within(open).getByText("Veículo 4")).toBeVisible();
    expect(within(open).getByText("Em uso")).toBeVisible();
    expect(within(open).getByText("Ainda não registrado")).toBeVisible();
    expect(within(closed).getByText("PATRIMÔNIO FICTÍCIO")).toBeVisible();
    expect(within(closed).getByText("Concluído")).toBeVisible();
    expect(within(closed).getByText("0 km")).toBeVisible();
    expect(screen.getByRole("button", { name: "Próxima" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Anterior" }));
    expect(onPageChange).toHaveBeenCalledExactlyOnceWith(1);
  });
});
