import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ConfirmationProvider } from "../components/ui/ConfirmationProvider";
import {
  type ProfileName,
  useAuthenticatedSession,
} from "../features/authentication";
import {
  listInstitutionalDrivers,
  type InstitutionalDriver,
} from "../features/institutional-drivers";
import {
  listInstitutionalVehicles,
  type InstitutionalVehicle,
} from "../features/institutional-vehicles";
import {
  listOpenInstitutionalUsages,
  registerInstitutionalDeparture,
  registerInstitutionalReturn,
  searchInstitutionalUsageHistory,
  type InstitutionalVehicleUsage,
  type InstitutionalVehicleUsagePage,
} from "../features/institutional-usages";
import {
  describeApiError,
  getApiValidationErrors,
} from "../services/api-errors";
import { expectNoSeriousAccessibilityViolations } from "../test/accessibility";
import { getDailyOperationalSummary } from "../features/operational-summary";
import type { DailyOperationalSummary } from "../features/operational-summary/types";
import { selectFieldOption } from "../test/selectField";
import { InstitutionalUsagesPage } from "./InstitutionalUsagesPage";

vi.mock("../features/authentication", () => ({
  useAuthenticatedSession: vi.fn(),
}));
vi.mock(
  "../features/institutional-drivers/services/institutionalDriversService",
  () => ({ listInstitutionalDrivers: vi.fn() }),
);
vi.mock(
  "../features/institutional-vehicles/services/institutionalVehiclesService",
  () => ({ listInstitutionalVehicles: vi.fn() }),
);
vi.mock(
  "../features/institutional-usages/services/institutionalUsagesService",
  () => ({
    listOpenInstitutionalUsages: vi.fn(),
    registerInstitutionalDeparture: vi.fn(),
    registerInstitutionalReturn: vi.fn(),
    searchInstitutionalUsageHistory: vi.fn(),
  }),
);
vi.mock("../features/institutional-usages/mileage-corrections/service", () => ({
  countTripsUnderReview: async () => 0,
  searchMileageCorrections: async () => ({
    items: [],
    page: 1,
    pageSize: 100,
    totalCount: 0,
    totalPages: 0,
  }),
}));
vi.mock("../features/operational-summary", () => ({
  getDailyOperationalSummary: vi.fn(),
}));
vi.mock("../services/api-errors", () => ({
  describeApiError: vi.fn(),
  getApiValidationErrors: vi.fn(),
}));

const vehicle: InstitutionalVehicle = {
  brand: "Marca Fictícia",
  color: "Branca",
  createdAtUtc: "2030-05-01T10:00:00Z",
  id: 4,
  identification: "FROTA-TESTE-04",
  model: "Modelo Fictício",
  plate: "TST1A23",
  vehicleType: "Automóvel",
  year: 2028,
};

const driver: InstitutionalDriver = {
  authorizedAtUtc: "2030-05-01T10:00:00Z",
  authorizedById: 1,
  id: 6,
  name: "Motorista Fictício",
  personId: 8,
  updatedAtUtc: null,
  updatedById: null,
};

const freeVehicle: InstitutionalVehicle = {
  ...vehicle,
  id: 5,
  identification: "FROTA-TESTE-05",
  plate: "TST4B56",
};

const freeDriver: InstitutionalDriver = {
  ...driver,
  id: 7,
  name: "Motorista Disponível Fictícia",
  personId: 9,
};

const openUsage: InstitutionalVehicleUsage = {
  createdById: 3,
  departureAtUtc: "2030-06-10T11:00:00Z",
  departureMileage: 12500,
  driverId: driver.personId,
  driverName: driver.name,
  id: 12,
  itinerary: "Campus — destino fictício",
  plate: vehicle.plate,
  returnAtUtc: null,
  returnMileage: null,
  status: "EmUso",
  updatedById: null,
  vehicleId: vehicle.id,
  vehicleIdentification: vehicle.identification,
};

const fleetDay: DailyOperationalSummary = {
  localDate: "2030-06-10",
  timeZoneId: "America/Recife",
  periodStartUtc: "2030-06-10T03:00:00Z",
  periodEndUtcExclusive: "2030-06-11T03:00:00Z",
  generalAccess: { entries: 0, exits: 0, openAtStart: 0, openAtEnd: 0 },
  institutionalUsages: {
    departures: 7,
    returns: 5,
    openAtStart: 3,
    openAtEnd: 5,
    averageCompletedUsageSeconds: 5_400,
  },
  eventAccess: { entries: 0, eventsWithEntries: 0 },
  hourlyAccess: [],
  recentDailyAccess: [],
  accessCategories: [],
  vehicleTypes: [],
};

const historyPage: InstitutionalVehicleUsagePage = {
  items: [
    {
      ...openUsage,
      returnAtUtc: "2030-06-10T13:00:00Z",
      returnMileage: 12540,
      status: "Concluido",
      updatedById: 3,
    },
  ],
  page: 1,
  pageSize: 25,
  totalCount: 1,
  totalPages: 1,
};

const emptyHistoryPage: InstitutionalVehicleUsagePage = {
  items: [],
  page: 1,
  pageSize: 25,
  totalCount: 0,
  totalPages: 0,
};

function renderPage(profileName: ProfileName) {
  vi.mocked(useAuthenticatedSession).mockReturnValue({
    completePasswordChange: vi.fn(),
    expiresAtUtc: "2030-06-10T22:00:00Z",
    login: vi.fn(),
    logout: vi.fn(),
    restoreExternalSession: vi.fn(),
    sessionEndReason: null,
    status: "authenticated",
    user: {
      email: "usuario@example.test",
      id: 1,
      profileName,
      requiresPasswordChange: false,
    },
  });
  return render(
    <ConfirmationProvider>
      <MemoryRouter>
        <InstitutionalUsagesPage />
      </MemoryRouter>
    </ConfirmationProvider>,
  );
}

async function openAndFillDeparture(user: ReturnType<typeof userEvent.setup>) {
  await user.click(
    await screen.findByRole("button", { name: "Registrar saída" }),
  );
  await selectFieldOption(
    user,
    screen.getByLabelText(/Veículo institucional/),
    String(freeVehicle.id),
  );
  await selectFieldOption(
    user,
    screen.getByLabelText(/Motorista autorizado/),
    String(freeDriver.personId),
  );
  const mileage = screen.getByLabelText(/Quilometragem de saída/);
  await user.clear(mileage);
  await user.type(mileage, "12500");
  await user.click(
    screen.getByRole("radio", { name: "Viagem para outra cidade" }),
  );
  await user.type(
    screen.getByLabelText(/Cidade de destino/),
    "Cidade Fictícia",
  );
}

describe("InstitutionalUsagesPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getDailyOperationalSummary).mockResolvedValue(fleetDay);
    vi.mocked(listInstitutionalVehicles).mockResolvedValue([
      vehicle,
      freeVehicle,
    ]);
    vi.mocked(listInstitutionalDrivers).mockResolvedValue([driver, freeDriver]);
    vi.mocked(listOpenInstitutionalUsages).mockResolvedValue([openUsage]);
    vi.mocked(searchInstitutionalUsageHistory).mockResolvedValue(historyPage);
    vi.mocked(describeApiError).mockReturnValue({
      kind: "network",
      message: "Não foi possível consultar as utilizações.",
    });
    vi.mocked(getApiValidationErrors).mockReturnValue({});
  });

  it("lets doormen operate without requesting the restricted history", async () => {
    renderPage("Porteiro");
    expect(await screen.findAllByText(openUsage.driverName)).not.toHaveLength(
      0,
    );
    expect(
      screen.getByRole("button", { name: "Registrar saída" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Histórico de utilizações" }),
    ).not.toBeInTheDocument();
    expect(searchInstitutionalUsageHistory).not.toHaveBeenCalled();
  });

  it("lets transportation review history and operate uses under the current server policy", async () => {
    renderPage("SetorTransporte");
    expect(
      await screen.findByRole("heading", { name: "Histórico de utilizações" }),
    ).toBeInTheDocument();
    expect(await screen.findAllByText(openUsage.driverName)).not.toHaveLength(
      0,
    );
    expect(
      screen.queryByRole("heading", { name: "Veículos em uso" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Registrar saída" }),
    ).toBeInTheDocument();
    expect(listOpenInstitutionalUsages).toHaveBeenCalled();
  });

  it("identifies catalog vehicles by asset number or record ID when the plate is absent", async () => {
    vi.mocked(listInstitutionalVehicles).mockResolvedValue([
      { ...vehicle, plate: null, identification: "FROTA-TESTE-04" },
      {
        ...vehicle,
        id: 12,
        plate: null,
        identification: null,
        brand: null,
        model: null,
      },
    ]);
    const user = userEvent.setup();
    renderPage("Porteiro");
    await user.click(
      await screen.findByRole("button", { name: "Registrar saída" }),
    );
    await user.click(screen.getByLabelText(/Veículo institucional/));

    expect(
      await screen.findByRole("option", { name: /FROTA-TESTE-04/ }),
    ).toBeVisible();
    expect(screen.getByRole("option", { name: "Veículo 12" })).toBeVisible();
    expect(registerInstitutionalDeparture).not.toHaveBeenCalled();
  });

  it("registers a departure with catalog identifiers", async () => {
    vi.mocked(registerInstitutionalDeparture).mockResolvedValue(openUsage);
    const user = userEvent.setup();
    renderPage("Porteiro");
    await screen.findAllByText(openUsage.driverName);
    await openAndFillDeparture(user);
    await user.click(
      screen.getAllByRole("button", { name: "Registrar saída" })[1],
    );

    await waitFor(() =>
      expect(registerInstitutionalDeparture).toHaveBeenCalledWith({
        departureMileage: 12500,
        driverId: freeDriver.personId,
        itinerary: "Viagem para outra cidade: Cidade Fictícia",
        vehicleId: freeVehicle.id,
      }),
    );
    expect(
      await screen.findByText("Saída institucional registrada com sucesso."),
    ).toBeInTheDocument();
  });

  it("blocks duplicate departures while the request is pending", async () => {
    let resolveDeparture!: (usage: InstitutionalVehicleUsage) => void;
    vi.mocked(registerInstitutionalDeparture).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveDeparture = resolve;
        }),
    );
    const user = userEvent.setup();
    renderPage("Porteiro");
    await screen.findByText(openUsage.driverName);
    await openAndFillDeparture(user);
    const submit = screen.getAllByRole("button", {
      name: "Registrar saída",
    })[1];
    await user.click(submit);

    await waitFor(() =>
      expect(registerInstitutionalDeparture).toHaveBeenCalledTimes(1),
    );
    expect(submit).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Registrar saída" }),
    ).toBeDisabled();
    expect(screen.getByRole("button", { name: "Registrando…" })).toBeDisabled();
    await user.click(submit);
    expect(registerInstitutionalDeparture).toHaveBeenCalledTimes(1);

    await act(async () => resolveDeparture(openUsage));
    expect(
      await screen.findByText("Saída institucional registrada com sucesso."),
    ).toBeInTheDocument();
  });

  it("associates API departure errors with the corresponding field", async () => {
    vi.mocked(registerInstitutionalDeparture).mockRejectedValue(
      new Error("validation"),
    );
    vi.mocked(describeApiError).mockReturnValue({
      kind: "validation",
      message: "Dados fictícios inválidos.",
      status: 400,
    });
    vi.mocked(getApiValidationErrors).mockReturnValue({
      itinerary: "O itinerário fictício não é válido.",
    });
    const user = userEvent.setup();
    renderPage("Porteiro");
    await screen.findAllByText(openUsage.driverName);
    await openAndFillDeparture(user);
    await user.click(
      screen.getAllByRole("button", { name: "Registrar saída" })[1],
    );

    const itinerary = screen.getByLabelText(/Cidade de destino/);
    const error = await screen.findByText(
      "O itinerário fictício não é válido.",
    );
    expect(itinerary).toHaveAttribute("aria-invalid", "true");
    expect(itinerary).toHaveAttribute(
      "aria-describedby",
      "usage-itinerary-detail-error",
    );
    expect(error).toHaveAttribute("id", "usage-itinerary-detail-error");
  });

  it("validates and confirms a return before calling the API", async () => {
    vi.mocked(registerInstitutionalReturn).mockResolvedValue({
      ...openUsage,
      returnAtUtc: "2030-06-10T13:00:00Z",
      returnMileage: 12540,
      status: "Concluido",
      updatedById: 3,
    });
    const user = userEvent.setup();
    renderPage("Vigilante");
    await screen.findByText(openUsage.driverName);
    await user.click(screen.getByRole("button", { name: "Registrar retorno" }));
    const mileage = screen.getByLabelText(/Quilometragem no retorno/);
    await user.clear(mileage);
    await user.type(mileage, "12540");
    await user.click(screen.getByRole("button", { name: "Confirmar retorno" }));

    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent(
      "rodou 40 km. Saiu com 12.500 km e volta com 12.540 km.",
    );
    // Nothing is being sent while the question waits.
    expect(screen.queryByText("Registrando…")).not.toBeInTheDocument();
    await user.click(
      within(dialog).getByRole("button", { name: "Voltar e corrigir" }),
    );
    await waitFor(() => expect(mileage).toHaveFocus());
    expect(registerInstitutionalReturn).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Confirmar retorno" }));
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Confirmar retorno",
      }),
    );
    await waitFor(() =>
      expect(registerInstitutionalReturn).toHaveBeenCalledWith(12, {
        returnMileage: 12540,
      }),
    );
  });

  it("asks for a missing mileage and goes back to a lower one before sending", async () => {
    vi.mocked(registerInstitutionalReturn).mockResolvedValue({
      ...openUsage,
      returnAtUtc: "2030-06-10T13:00:00Z",
      returnMileage: 12540,
      status: "Concluido",
      updatedById: 3,
    });
    const user = userEvent.setup();
    renderPage("Vigilante");
    await screen.findByText(openUsage.driverName);
    await user.click(screen.getByRole("button", { name: "Registrar retorno" }));
    const mileage = screen.getByLabelText(/Quilometragem no retorno/);
    expect(mileage).toHaveValue("12500");
    expect(mileage).toHaveAccessibleDescription(/Na saída: 12\.500 km/);
    await user.clear(mileage);
    await user.click(screen.getByRole("button", { name: "Confirmar retorno" }));
    expect(
      await screen.findByText("Informe a quilometragem no retorno."),
    ).toBeVisible();
    await user.type(mileage, "12499");
    await user.click(screen.getByRole("button", { name: "Confirmar retorno" }));

    const question = await screen.findByRole("alertdialog", {
      name: "O painel mostra 12.499 km?",
    });
    await user.click(
      within(question).getByRole("button", { name: "Corrigir o número" }),
    );
    expect(registerInstitutionalReturn).not.toHaveBeenCalled();
    await waitFor(() => expect(mileage).toHaveFocus());

    await user.clear(mileage);
    await user.type(mileage, "12540");
    await user.click(screen.getByRole("button", { name: "Confirmar retorno" }));
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Confirmar retorno",
      }),
    );
    await waitFor(() =>
      expect(registerInstitutionalReturn).toHaveBeenCalledTimes(1),
    );
  });

  it("associates an API return mileage error with its field", async () => {
    vi.mocked(registerInstitutionalReturn).mockRejectedValue(
      new Error("validation"),
    );
    vi.mocked(describeApiError).mockReturnValue({
      kind: "validation",
      message: "Dados fictícios inválidos.",
      status: 400,
    });
    vi.mocked(getApiValidationErrors).mockReturnValue({
      returnMileage: "A quilometragem informada não é válida.",
    });
    const user = userEvent.setup();
    renderPage("Vigilante");
    await screen.findByText(openUsage.driverName);
    await user.click(screen.getByRole("button", { name: "Registrar retorno" }));
    const mileage = screen.getByLabelText(/Quilometragem no retorno/);
    await user.clear(mileage);
    await user.type(mileage, "12540");
    await user.click(screen.getByRole("button", { name: "Confirmar retorno" }));
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Confirmar retorno",
      }),
    );

    const message = await screen.findByText(
      "A quilometragem informada não é válida.",
    );
    expect(mileage).toHaveAttribute("aria-invalid", "true");
    expect(mileage).toHaveAttribute(
      "aria-describedby",
      expect.stringContaining("usage-return-12-error"),
    );
    expect(message).toHaveAttribute("id", "usage-return-12-error");
  });

  it("keeps history results when the local period is invalid", async () => {
    const user = userEvent.setup();
    renderPage("SetorTransporte");
    await screen.findAllByText(openUsage.driverName);
    const from = screen.getByLabelText("Início do período");
    const to = screen.getByLabelText("Fim do período");
    fireEvent.change(from, { target: { value: "2030-06-11T08:00" } });
    fireEvent.change(to, { target: { value: "2030-06-10T08:00" } });
    await user.click(screen.getByRole("button", { name: "Aplicar filtros" }));

    expect(screen.getByText(/ordem cronológica/)).toBeInTheDocument();
    expect(from).toHaveAttribute("aria-invalid", "true");
    expect(to).toHaveAttribute("aria-invalid", "true");
    expect(screen.getAllByText(openUsage.driverName)).not.toHaveLength(0);
    expect(searchInstitutionalUsageHistory).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByRole("button", { name: "Tentar novamente" }),
    ).not.toBeInTheDocument();
  });

  it("keeps history cards until every table column fits beside the sidebar", async () => {
    renderPage("SetorTransporte");

    const table = await screen.findByRole("table", {
      name: "Histórico de utilizações da frota institucional",
    });
    const tableShell = table.parentElement;
    expect(tableShell).toHaveClass("overflow-x-auto", "2xl:block");
    expect(tableShell?.previousElementSibling).toHaveClass("2xl:hidden");
  });

  it("applies catalog filters and paginates the institutional history", async () => {
    vi.mocked(searchInstitutionalUsageHistory).mockResolvedValue({
      ...historyPage,
      totalCount: 26,
      totalPages: 2,
    });
    const user = userEvent.setup();
    renderPage("SetorTransporte");
    await screen.findAllByText(openUsage.driverName);
    await user.type(screen.getByLabelText("Placa"), vehicle.plate ?? "");
    await selectFieldOption(
      user,
      screen.getByLabelText("Veículo ativo"),
      String(vehicle.id),
    );
    await selectFieldOption(
      user,
      screen.getByLabelText("Motorista ativo"),
      String(driver.personId),
    );
    await user.click(screen.getByRole("button", { name: "Aplicar filtros" }));

    await waitFor(() =>
      expect(searchInstitutionalUsageHistory).toHaveBeenLastCalledWith(
        expect.objectContaining({
          driverId: driver.personId,
          page: 1,
          plate: vehicle.plate,
          vehicleId: vehicle.id,
        }),
      ),
    );
    await user.click(screen.getByRole("button", { name: "Próxima" }));
    await waitFor(() =>
      expect(searchInstitutionalUsageHistory).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 2 }),
      ),
    );
  });

  it("associates history validation errors and clears them after editing", async () => {
    const validationProblem = {
      response: {
        data: { errors: { plate: ["A placa informada não é válida."] } },
        status: 400,
      },
    };
    vi.mocked(searchInstitutionalUsageHistory)
      .mockResolvedValueOnce(historyPage)
      .mockRejectedValueOnce(validationProblem);
    vi.mocked(describeApiError).mockReturnValueOnce({
      kind: "validation",
      message: "Revise os filtros informados.",
      status: 400,
    });
    vi.mocked(getApiValidationErrors).mockReturnValueOnce({
      plate: "A placa informada não é válida.",
    });
    const user = userEvent.setup();
    renderPage("SetorTransporte");
    await screen.findAllByText(openUsage.driverName);
    const plate = screen.getByLabelText("Placa");
    await user.type(plate, "INVALIDA");
    expect(plate).toHaveValue("INVALID");
    await user.click(screen.getByRole("button", { name: "Aplicar filtros" }));

    const message = await screen.findByText("A placa informada não é válida.");
    expect(plate).toHaveAttribute("aria-invalid", "true");
    expect(plate).toHaveAttribute(
      "aria-describedby",
      "usage-history-plate-error",
    );
    expect(message).toHaveAttribute("id", "usage-history-plate-error");
    expect(
      screen.queryByText("Nenhuma utilização encontrada"),
    ).not.toBeInTheDocument();
    expect(screen.getAllByText(openUsage.driverName)).not.toHaveLength(0);
    expect(
      screen.queryByRole("button", { name: "Tentar novamente" }),
    ).not.toBeInTheDocument();
    expect(searchInstitutionalUsageHistory).toHaveBeenCalledTimes(2);

    await user.clear(plate);
    await user.type(plate, "TST1A23");
    expect(
      screen.queryByText("A placa informada não é válida."),
    ).not.toBeInTheDocument();
    expect(plate).toHaveAttribute("aria-invalid", "false");
    expect(searchInstitutionalUsageHistory).toHaveBeenCalledTimes(2);
  });

  it("distinguishes a history request failure from an empty response", async () => {
    vi.mocked(searchInstitutionalUsageHistory)
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce(emptyHistoryPage);
    const user = userEvent.setup();
    renderPage("SetorTransporte");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível consultar as utilizações.",
    );
    expect(screen.queryByText(/0 utilização/)).not.toBeInTheDocument();
    expect(
      screen.queryByText("Nenhuma utilização encontrada"),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(await screen.findByText(/0 utilização/)).toBeInTheDocument();
    expect(
      screen.getByText("Nenhuma utilização encontrada"),
    ).toBeInTheDocument();
  });

  it("shows an explicit barrier when the API denies an operation", async () => {
    vi.mocked(listOpenInstitutionalUsages).mockRejectedValue(
      new Error("forbidden"),
    );
    vi.mocked(describeApiError).mockReturnValue({
      kind: "access-denied",
      message: "Seu perfil não possui permissão para esta operação.",
    });

    renderPage("Porteiro");

    expect(
      await screen.findByRole("heading", { name: "Acesso negado" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Seu perfil não possui permissão para esta operação.",
    );
  });

  it("retries a failed refresh without repeating a saved departure", async () => {
    // On arrival, when the form opens, after the departure and on the retry.
    vi.mocked(listOpenInstitutionalUsages)
      .mockResolvedValueOnce([openUsage])
      .mockResolvedValueOnce([openUsage])
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce([openUsage]);
    vi.mocked(registerInstitutionalDeparture).mockResolvedValue(openUsage);
    const user = userEvent.setup();
    renderPage("Porteiro");
    await screen.findByText(openUsage.driverName);
    await openAndFillDeparture(user);
    await user.click(
      screen.getAllByRole("button", { name: "Registrar saída" })[1],
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "A saída foi registrada, mas não foi possível recarregar",
    );
    await user.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(await screen.findByText(openUsage.driverName)).toBeInTheDocument();
    expect(registerInstitutionalDeparture).toHaveBeenCalledTimes(1);
    expect(listOpenInstitutionalUsages).toHaveBeenCalledTimes(4);
  });

  it("retries a failed refresh without repeating a saved return", async () => {
    vi.mocked(listOpenInstitutionalUsages)
      .mockResolvedValueOnce([openUsage])
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce([]);
    vi.mocked(registerInstitutionalReturn).mockResolvedValue({
      ...openUsage,
      returnAtUtc: "2030-06-10T13:00:00Z",
      returnMileage: 12540,
      status: "Concluido",
      updatedById: 3,
    });
    const user = userEvent.setup();
    renderPage("Vigilante");
    await screen.findByText(openUsage.driverName);
    await user.click(screen.getByRole("button", { name: "Registrar retorno" }));
    const mileage = screen.getByLabelText(/Quilometragem no retorno/);
    await user.clear(mileage);
    await user.type(mileage, "12540");
    await user.click(screen.getByRole("button", { name: "Confirmar retorno" }));
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Confirmar retorno",
      }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "O retorno foi registrado, mas não foi possível recarregar",
    );
    await user.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(
      await screen.findByText("Nenhum veículo institucional em uso"),
    ).toBeInTheDocument();
    expect(registerInstitutionalReturn).toHaveBeenCalledTimes(1);
    expect(listOpenInstitutionalUsages).toHaveBeenCalledTimes(3);
  });

  it("shows only usage indicators supported by the current contracts", async () => {
    renderPage("Administrador");

    await screen.findAllByText(openUsage.driverName);
    expect(
      screen.getByText("1 veículo(s) aguardando retorno"),
    ).toBeInTheDocument();
    const daily = within(screen.getByRole("region", { name: "Hoje na frota" }));
    expect(
      (await daily.findByText("Saídas hoje")).nextElementSibling,
    ).toHaveTextContent("7");
    expect(
      daily.getByText("Retornos hoje").nextElementSibling,
    ).toHaveTextContent("5");
    expect(
      daily.getByText("Tempo médio de uso").nextElementSibling,
    ).toHaveTextContent("1 h 30 min");
  });

  it("refreshes the fleet metrics independently even when the open list fails after a successful return", async () => {
    vi.mocked(listOpenInstitutionalUsages)
      .mockResolvedValueOnce([openUsage])
      .mockRejectedValueOnce(new Error("offline"));
    vi.mocked(registerInstitutionalReturn).mockResolvedValue({
      ...openUsage,
      status: "Concluido",
      returnAtUtc: "2030-06-10T13:00:00Z",
      returnMileage: 12540,
    });
    vi.mocked(getDailyOperationalSummary)
      .mockResolvedValueOnce(fleetDay)
      .mockResolvedValueOnce({
        ...fleetDay,
        institutionalUsages: { ...fleetDay.institutionalUsages, returns: 6 },
      });
    const user = userEvent.setup();
    renderPage("Vigilante");
    await screen.findByText("Retornos hoje");
    await user.click(
      await screen.findByRole("button", { name: "Registrar retorno" }),
    );
    const mileage = screen.getByLabelText(/Quilometragem no retorno/);
    await user.clear(mileage);
    await user.type(mileage, "12540");
    await user.click(screen.getByRole("button", { name: "Confirmar retorno" }));
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Confirmar retorno",
      }),
    );
    const daily = within(screen.getByRole("region", { name: "Hoje na frota" }));
    await waitFor(() =>
      expect(
        daily.getByText("Retornos hoje").nextElementSibling,
      ).toHaveTextContent("6"),
    );
    expect(getDailyOperationalSummary).toHaveBeenCalledTimes(2);
    expect(registerInstitutionalReturn).toHaveBeenCalledTimes(1);
  });

  it("removes earlier metrics on refresh failure and recovers with an empty day", async () => {
    vi.mocked(getDailyOperationalSummary)
      .mockResolvedValueOnce(fleetDay)
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({
        ...fleetDay,
        institutionalUsages: {
          departures: 0,
          returns: 0,
          openAtStart: 0,
          openAtEnd: 0,
          averageCompletedUsageSeconds: null,
        },
      });
    const user = userEvent.setup();
    renderPage("Porteiro");
    const daily = within(screen.getByRole("region", { name: "Hoje na frota" }));
    await daily.findByText("1 h 30 min");
    const refresh = daily.getByRole("button", {
      name: "Atualizar indicadores",
    });
    refresh.focus();
    await user.keyboard("{Enter}");
    expect(await daily.findByRole("alert")).toHaveTextContent(
      "Indicadores da frota indisponíveis",
    );
    expect(daily.queryByText("1 h 30 min")).not.toBeInTheDocument();
    expect(refresh).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(await daily.findByText("Sem retornos")).toBeInTheDocument();
    expect(
      daily.getByText("Retornos hoje").nextElementSibling,
    ).toHaveTextContent("0");
  });

  it("isolates a denied daily summary from the authorized fleet workflow", async () => {
    vi.mocked(getDailyOperationalSummary).mockRejectedValueOnce(
      new Error("forbidden"),
    );
    vi.mocked(describeApiError).mockReturnValue({
      kind: "access-denied",
      message: "Acesso negado",
    });
    renderPage("SetorTransporte");
    expect(
      await screen.findByText("Sem permissão para consultar os indicadores"),
    ).toBeVisible();
    expect(screen.queryByText("Tempo médio de uso")).not.toBeInTheDocument();
    expect(
      await screen.findByRole("button", { name: "Registrar saída" }),
    ).toBeVisible();
  });

  it("renders the administrator workflow without serious accessibility violations", async () => {
    const { container } = renderPage("Administrador");
    await waitFor(() =>
      expect(searchInstitutionalUsageHistory).toHaveBeenCalledTimes(1),
    );
    await screen.findAllByText(openUsage.driverName);
    await expectNoSeriousAccessibilityViolations(container);
  });

  it("lets Administrador follow open trips and the history without moving the fleet", async () => {
    renderPage("Administrador");
    await screen.findAllByText(openUsage.driverName);
    expect(screen.getByText("Veículos em uso")).toBeVisible();
    expect(searchInstitutionalUsageHistory).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByRole("button", {
        name: /Registrar|Corrigir quilometragem/,
      }),
    ).not.toBeInTheDocument();
  });
});
