import { getAccessCategoryLabel } from "../features/access-records/model/accessCategories";
import { useAuthenticatedSession } from "../features/authentication";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { StrictMode } from "react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  listOpenAccessRecords,
  registerAccessEntry,
  quickAccessObjectives,
  type AccessRecord,
  vehicleTypeOptions,
} from "../features/access-records";
import { searchEntrySuggestions } from "../features/person-preregistration/services/campusDriversService";
import {
  EventAuthorizationsContractError,
  searchEventAuthorizations,
  type EventAuthorization,
  type EventAuthorizationPage,
} from "../features/event-authorizations";
import { expectNoSeriousAccessibilityViolations } from "../test/accessibility";
import { selectFieldOption } from "../test/selectField";
import { operationalProfiles } from "../routes/routeMetadata";
import { NewAccessPage } from "./NewAccessPage";

vi.mock("../features/authentication", async () => {
  const actual = await vi.importActual<
    typeof import("../features/authentication")
  >("../features/authentication");
  return { ...actual, useAuthenticatedSession: vi.fn() };
});
vi.mock("../features/access-records", async () => {
  const actual = await vi.importActual<
    typeof import("../features/access-records")
  >("../features/access-records");
  return { ...actual, registerAccessEntry: vi.fn() };
});
vi.mock(
  "../features/access-records/services/accessRecordsService",
  async (importOriginal) => ({
    ...(await importOriginal<object>()),
    listOpenAccessRecords: vi.fn(),
  }),
);
vi.mock(
  "../features/person-preregistration/services/campusDriversService",
  async () => {
    const actual = await vi.importActual<
      typeof import("../features/person-preregistration/services/campusDriversService")
    >("../features/person-preregistration/services/campusDriversService");
    return { ...actual, searchEntrySuggestions: vi.fn() };
  },
);
vi.mock(
  "../features/event-authorizations/services/eventAuthorizationsService",
  async () => {
    const actual = await vi.importActual<
      typeof import("../features/event-authorizations/services/eventAuthorizationsService")
    >("../features/event-authorizations/services/eventAuthorizationsService");
    return { ...actual, searchEventAuthorizations: vi.fn() };
  },
);

const createdRecord: AccessRecord = {
  categoryName: "Visitante",
  createdById: 1,
  driverName: "Pessoa fictícia",
  entryAtUtc: "2026-09-02T12:00:00.000Z",
  exitAtUtc: null,
  id: 10,
  objective: "Atendimento fictício",
  observation: null,
  personId: 2,
  plate: "DEM1A23",
  status: "Aberto",
  updatedById: null,
  vehicleId: 3,
};

const recurringCandidate = {
  source: "CampusRegistration" as const,
  affiliation: "Aluno" as const,
  previousObjective: null,
  hasOpenAccess: false,
  expiresAtUtc: null,
  brand: "Marca fictícia",
  color: "Prata",
  driverName: "Condutor recorrente fictício",
  model: "Modelo fictício",
  personId: 22,
  plate: "REC1A23",
  vehicleId: 33,
  vehicleType: "Automóvel",
};

const alternateCandidate = {
  source: "CampusRegistration" as const,
  affiliation: "Aluno" as const,
  previousObjective: null,
  hasOpenAccess: false,
  expiresAtUtc: null,
  brand: "Outra marca fictícia",
  color: "Azul",
  driverName: "Outra pessoa recorrente fictícia",
  model: "Outro modelo fictício",
  personId: 44,
  plate: "ALT4B56",
  vehicleId: 55,
  vehicleType: "Van",
};

const candidateWithoutVehicleType = {
  source: "CampusRegistration" as const,
  affiliation: "Aluno" as const,
  previousObjective: null,
  hasOpenAccess: false,
  expiresAtUtc: null,
  brand: null,
  color: null,
  driverName: "Pessoa sem tipo fictícia",
  model: null,
  personId: 66,
  plate: "SEM6C78",
  vehicleId: 77,
  vehicleType: null,
};

const plateEvent: EventAuthorization = {
  active: true,
  area: "Pátio de Teste",
  createdAtUtc: "2026-01-01T12:00:00Z",
  createdById: 1,
  endsAtUtc: "2100-01-01T00:00:00Z",
  id: 7,
  name: "Evento por Placa Fictício",
  notes: null,
  overnightAllowed: false,
  parkingLocation: "Interno",
  responsible: "Setor Fictício",
  responsibleContact: "eventos@example.test",
  responsibleEmail: "eventos@example.test",
  responsiblePhone: "+5581999990000",
  startsAtUtc: "2020-01-01T00:00:00Z",
  updatedAtUtc: null,
  updatedById: null,
  vehicleRules: [
    {
      presentQuantity: 0,
      id: 9,
      plate: "EVT1A23",
      quantity: 1,
      remainingQuantity: 1,
      totalEntries: 0,
      vehicleType: "AUTOMÓVEL",
    },
  ],
};

const quotaEvent: EventAuthorization = {
  ...plateEvent,
  id: 8,
  name: "Evento por Cota Fictício",
  vehicleRules: [
    {
      presentQuantity: 2,
      id: 10,
      plate: null,
      quantity: 5,
      remainingQuantity: 3,
      totalEntries: 9,
      vehicleType: "VAN",
    },
  ],
};

function eventPage(items: EventAuthorization[]): EventAuthorizationPage {
  return {
    items,
    page: 1,
    pageSize: 100,
    totalCount: items.length,
    totalPages: items.length > 0 ? 1 : 0,
  };
}

function apiError(status: number, data: unknown) {
  return { isAxiosError: true, response: { data, status } };
}

function OpenAccessStub() {
  const { state } = useLocation();
  return (
    <>
      <h1>Acessos carregados</h1>
      <p>{state?.notice}</p>
    </>
  );
}

function renderPage({ strictMode = false } = {}) {
  const page = (
    <MemoryRouter initialEntries={["/acessos/novo"]}>
      <Routes>
        <Route path="/acessos/novo" element={<NewAccessPage />} />
        <Route path="/acessos/abertos" element={<OpenAccessStub />} />
      </Routes>
    </MemoryRouter>
  );
  return render(strictMode ? <StrictMode>{page}</StrictMode> : page);
}

type TestUser = ReturnType<typeof userEvent.setup>;
async function confirmCurrentDriverIfPresent(user: TestUser) {
  const confirmation = screen.queryByRole("checkbox", {
    name: "Confirmei quem está dirigindo agora.",
  });
  if (confirmation && !(confirmation as HTMLInputElement).checked)
    await user.click(confirmation);
}

async function fillRequiredFields(
  user: TestUser,
  plate = "DEM-1A23",
  driverName = "Pessoa fictícia",
) {
  await user.type(screen.getByLabelText(/Placa do veículo/), plate);
  await user.type(screen.getByLabelText(/Nome do condutor/), driverName);
  await user.click(screen.getByRole("radio", { name: "Atendimento em setor" }));
}

async function chooseCustomObjective(user: TestUser, value: string) {
  const otherOption = objectives().getByRole("radio", { name: "Outro" });
  await user.click(otherOption);
  expect(otherOption).toBeChecked();
  const field = await screen.findByLabelText(/Outro objetivo/);
  await user.type(field, value);
  return field;
}

async function fillObservation(user: TestUser, value: string) {
  await user.click(screen.getByText("Detalhes adicionais"));
  const field = screen.getByLabelText("Observação");
  await user.type(field, value);
  return field;
}

function objectives() {
  return within(screen.getByRole("radiogroup", { name: /Objetivo do acesso/ }));
}

function vehicleTypes() {
  return within(screen.getByRole("radiogroup", { name: /Tipo do veículo/ }));
}

async function chooseVehicleType(user: UserEvent, name: string) {
  await user.click(vehicleTypes().getByRole("radio", { name }));
}

function expectVehicleType(name: string | null) {
  const chosen = vehicleTypes().queryAllByRole("radio", { checked: true });
  expect(chosen.map((option) => option.textContent)).toEqual(
    name === null ? [] : [name],
  );
}

describe("NewAccessPage", () => {
  async function selectDailyReturn(previousObjective: string) {
    vi.mocked(searchEntrySuggestions).mockResolvedValueOnce([
      {
        ...recurringCandidate,
        source: "SameDayVisit",
        affiliation: null,
        previousObjective,
        expiresAtUtc: new Date(Date.now() + 60000).toISOString(),
      },
    ]);
    const user = userEvent.setup();
    renderPage();
    const search = screen.getByRole("combobox", {
      name: "Buscar por placa ou nome do condutor",
    });
    await user.type(search, "REC");
    await user.click(await screen.findByRole("option", { name: /REC1A23/ }));
    return { user, search };
  }

  it.each(["Reunião", "Visita fictícia"])(
    "discards the suggested objective %s before registering another driver",
    async (objective) => {
      const { user, search } = await selectDailyReturn(objective);
      await confirmCurrentDriverIfPresent(user);
      await user.click(
        screen.getByRole("checkbox", { name: /Conferi o objetivo anterior/ }),
      );
      vi.mocked(searchEntrySuggestions).mockResolvedValueOnce([
        alternateCandidate,
      ]);
      await user.type(search, "ALT");
      await user.click(await screen.findByRole("option", { name: /ALT4B56/ }));
      expect(
        objectives().queryByRole("radio", { checked: true }),
      ).not.toBeInTheDocument();
      expect(
        screen.getByRole("checkbox", { name: /Confirmei quem/ }),
      ).not.toBeChecked();
      const save = screen.getByRole("button", {
        name: "Registrar e continuar",
      });
      await user.click(save);
      expect(registerAccessEntry).not.toHaveBeenCalled();
      await confirmCurrentDriverIfPresent(user);
      await user.click(objectives().getByRole("radio", { name: "Outro" }));
      const other = screen.getByLabelText(/Outro objetivo/);
      expect(other).toHaveValue("");
      await user.type(other, "Visita nova");
      vi.mocked(registerAccessEntry).mockResolvedValue(createdRecord);
      await user.click(save);
      await waitFor(() => expect(registerAccessEntry).toHaveBeenCalledOnce());
      expect(registerAccessEntry).toHaveBeenCalledWith(
        expect.objectContaining({
          personId: 44,
          vehicleId: 55,
          objective: "Visita nova",
        }),
      );
    },
  );

  it.each(["plate", "driverName", "manual"])(
    "removes an inherited objective on %s change",
    async (field) => {
      const { user } = await selectDailyReturn("Reunião");
      const meeting = screen.getByRole("radio", { name: "Reunião" });
      expect(meeting).toBeChecked();
      if (field === "manual")
        await user.click(
          screen.getByRole("button", { name: "Limpar seleção" }),
        );
      else
        await user.clear(
          screen.getByLabelText(
            field === "plate" ? /Placa do veículo/ : /Nome do condutor/,
          ),
        );
      expect(meeting).not.toBeChecked();
      expect(registerAccessEntry).not.toHaveBeenCalled();
    },
  );

  it("preserves an explicitly edited objective when switching to manual entry", async () => {
    const { user } = await selectDailyReturn("Visita fictícia");
    const other = screen.getByLabelText(/Outro objetivo/);
    await user.clear(other);
    await user.type(other, "Visita manual");
    await user.click(screen.getByRole("button", { name: "Limpar seleção" }));
    expect(screen.getByLabelText(/Outro objetivo/)).toHaveValue(
      "Visita manual",
    );
  });

  it("removes a daily objective on expiry", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2030-06-11T12:00:00Z"));
    const { user } = await selectDailyReturn("Visita fictícia");
    expect(screen.getByLabelText(/Outro objetivo/)).toHaveValue(
      "Visita fictícia",
    );
    vi.setSystemTime(new Date("2030-06-11T12:01:01Z"));
    await user.click(
      screen.getByRole("button", { name: "Registrar e continuar" }),
    );
    await waitFor(() =>
      expect(screen.queryByLabelText(/Outro objetivo/)).not.toBeInTheDocument(),
    );
    expect(registerAccessEntry).not.toHaveBeenCalled();
  });

  it("requires confirmation of the current driver and review of the previous objective before a single entry request", async () => {
    vi.mocked(searchEntrySuggestions).mockResolvedValue([
      { ...recurringCandidate, previousObjective: "Reunião" },
    ]);
    vi.mocked(registerAccessEntry).mockResolvedValue(createdRecord);
    const user = userEvent.setup();
    renderPage();
    await user.type(
      screen.getByRole("combobox", {
        name: "Buscar por placa ou nome do condutor",
      }),
      "REC",
    );
    await user.click(await screen.findByRole("option", { name: /REC1A23/ }));
    expect(registerAccessEntry).not.toHaveBeenCalled();
    await user.click(
      screen.getByRole("button", { name: "Registrar e continuar" }),
    );
    expect(
      await screen.findByText("Confira o objetivo anterior ou escolha outro."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("checkbox", {
        name: "Confirmei quem está dirigindo agora.",
      }),
    ).toHaveFocus();
    await user.click(
      screen.getByRole("checkbox", {
        name: "Confirmei quem está dirigindo agora.",
      }),
    );
    await user.click(
      screen.getByRole("button", { name: "Registrar e continuar" }),
    );
    expect(registerAccessEntry).not.toHaveBeenCalled();
    expect(
      screen.getByRole("checkbox", { name: /Conferi o objetivo anterior/ }),
    ).toHaveFocus();
    await user.click(
      screen.getByRole("radio", { name: "Atendimento em setor" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Registrar e continuar" }),
    );
    await waitFor(() => expect(registerAccessEntry).toHaveBeenCalledOnce());
    expect(registerAccessEntry).toHaveBeenCalledWith(
      expect.objectContaining({
        personId: recurringCandidate.personId,
        objective: "Atendimento em setor",
      }),
    );
  });

  it("clears entered personal data when the authenticated account changes", async () => {
    const user = userEvent.setup();
    const view = render(
      <MemoryRouter>
        <NewAccessPage />
      </MemoryRouter>,
    );
    await fillRequiredFields(user);
    expect(screen.getByLabelText(/Nome do condutor/)).toHaveValue(
      "Pessoa fictícia",
    );
    vi.mocked(useAuthenticatedSession).mockReturnValue({
      user: { id: 2, profileName: "Vigilante" },
    } as ReturnType<typeof useAuthenticatedSession>);
    view.rerender(
      <MemoryRouter>
        <NewAccessPage />
      </MemoryRouter>,
    );
    expect(screen.getByLabelText(/Nome do condutor/)).toHaveValue("");
    expect(screen.getByLabelText(/Placa do veículo/)).toHaveValue("");
  });

  it("clears personal data when the institutional day changes after browser resume", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2030-06-11T02:59:59Z"));
    const user = userEvent.setup();
    renderPage();
    await fillRequiredFields(user);
    act(() => {
      vi.setSystemTime(new Date("2030-06-11T03:00:01Z"));
      window.dispatchEvent(new Event("focus"));
    });
    expect(screen.getByLabelText(/Nome do condutor/)).toHaveValue("");
    expect(screen.getByLabelText(/Placa do veículo/)).toHaveValue("");
  });
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(useAuthenticatedSession).mockReturnValue({
      user: { id: 1, profileName: "Porteiro" },
    } as ReturnType<typeof useAuthenticatedSession>);
    vi.mocked(searchEventAuthorizations).mockResolvedValue(
      eventPage([plateEvent, quotaEvent]),
    );
    vi.mocked(searchEntrySuggestions).mockResolvedValue([]);
    vi.mocked(listOpenAccessRecords).mockResolvedValue([]);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each(["Aluno", "Terceirizado", "Federal"])(
    "submits %s explicitly and resets the form only after success",
    async (categoryName) => {
      vi.mocked(registerAccessEntry).mockResolvedValue({
        ...createdRecord,
        categoryName,
      });
      const user = userEvent.setup();
      renderPage();
      await fillRequiredFields(user);
      await selectFieldOption(
        user,
        screen.getByLabelText(/Categoria do acesso/),
        categoryName,
      );
      await user.click(
        screen.getByRole("button", { name: "Registrar e continuar" }),
      );
      await waitFor(() => expect(registerAccessEntry).toHaveBeenCalledOnce());
      expect(registerAccessEntry).toHaveBeenCalledWith(
        expect.objectContaining({ categoryName }),
      );
      await waitFor(() =>
        expect(screen.getByLabelText(/Placa do veículo/)).toHaveValue(""),
      );
      expect(screen.getByLabelText(/Categoria do acesso/)).toHaveTextContent(
        "Visitante",
      );
    },
  );

  it.each(["Aluno", "Terceirizado", "Federal"])(
    "sends the selected %s category once and preserves the form on API rejection",
    async (categoryName) => {
      vi.mocked(registerAccessEntry).mockRejectedValue(
        apiError(400, { message: "Categoria recusada no ensaio fictício." }),
      );
      const user = userEvent.setup();
      renderPage();
      await fillRequiredFields(user);
      await selectFieldOption(
        user,
        screen.getByLabelText(/Categoria do acesso/),
        categoryName,
      );
      await user.click(
        screen.getByRole("button", { name: "Registrar e continuar" }),
      );
      await waitFor(() => expect(registerAccessEntry).toHaveBeenCalledOnce());
      expect(registerAccessEntry).toHaveBeenCalledWith(
        expect.objectContaining({
          categoryName,
          driverName: "Pessoa fictícia",
          plate: "DEM1A23",
        }),
      );
      await screen.findByRole("alert");
      expect(screen.getByLabelText(/Categoria do acesso/)).toHaveTextContent(
        getAccessCategoryLabel(categoryName),
      );
      expect(screen.getByLabelText(/Nome do condutor/)).toHaveValue(
        "Pessoa fictícia",
      );
      expect(screen.getByLabelText(/Placa do veículo/)).toHaveValue("DEM1A23");
      expect(
        screen.getByRole("radio", { name: "Atendimento em setor" }),
      ).toBeChecked();
      expect(registerAccessEntry).toHaveBeenCalledOnce();
    },
  );

  it.each([
    ["abc1234", "ABC-1234", false],
    ["dem1a23", "DEM1A23", true],
  ] as const)(
    "offers explicit manual reuse of %s with keyboard",
    async (query, expected, unavailable) => {
      if (unavailable)
        vi.mocked(searchEntrySuggestions).mockRejectedValueOnce(
          new Error("offline"),
        );
      const user = userEvent.setup();
      renderPage();
      const search = screen.getByRole("combobox", {
        name: "Buscar por placa ou nome do condutor",
      });
      await user.type(search, query);
      const reuse = await screen.findByRole("button", {
        name: "Usar placa " + expected,
      });
      const plate = screen.getByLabelText(/Placa do veículo/);
      expect(plate).toHaveValue("");
      await user.tab();
      expect(reuse).toHaveFocus();
      await user.keyboard("{Enter}");
      expect(plate).toHaveValue(expected);
      expect(search).toHaveValue("");
      const driver = screen.getByLabelText(/Nome do condutor/);
      expect(driver).toHaveValue("");
      expect(driver).toHaveFocus();
      expect(registerAccessEntry).not.toHaveBeenCalled();
      expect(searchEntrySuggestions).toHaveBeenCalledTimes(1);
    },
  );

  it("reuses a typed name with Enter and never overwrites filled fields", async () => {
    const user = userEvent.setup();
    renderPage();
    const search = candidateSearch();
    await user.type(search, "Pessoa fictícia");
    await screen.findByRole("button", { name: "Usar nome Pessoa fictícia" });
    await user.keyboard("{Enter}");
    const driver = screen.getByLabelText(/Nome do condutor/);
    const plate = screen.getByLabelText(/Placa do veículo/);
    expect(driver).toHaveValue("Pessoa fictícia");
    expect(plate).toHaveFocus();
    await user.type(plate, "DEM1A23");

    for (const typed of ["ALT4B56", "Outra pessoa"]) {
      await user.clear(search);
      await user.type(search, typed);
      await screen.findAllByText(/Nenhum resultado encontrado/);
      expect(
        screen.queryByRole("button", { name: /Usar (placa|nome)/ }),
      ).not.toBeInTheDocument();
      await user.keyboard("{Enter}");
    }
    expect(plate).toHaveValue("DEM1A23");
    expect(driver).toHaveValue("Pessoa fictícia");
    expect(registerAccessEntry).not.toHaveBeenCalled();
  });

  it.each([
    ["DEM1A23", /Nome do condutor/, "Pessoa fictícia", /Placa do veículo/],
    ["Pessoa fictícia", /Placa do veículo/, "DEM1A23", /Nome do condutor/],
  ])(
    "stops at the category after reusing %s with the other field filled",
    async (typed, filledField, filledValue, reusedField) => {
      const user = userEvent.setup();
      renderPage();
      await user.type(screen.getByLabelText(filledField), filledValue);
      await user.click(screen.getByRole("radio", { name: "Reunião" }));
      await user.type(candidateSearch(), typed);
      await user.click(
        await screen.findByRole("button", { name: /Usar (placa|nome)/ }),
      );
      expect(screen.getByLabelText(reusedField)).toHaveValue(typed);
      expect(screen.getByLabelText(/Categoria do acesso/)).toHaveFocus();
      expect(registerAccessEntry).not.toHaveBeenCalled();
    },
  );

  it("does not submit while Enter is held down", () => {
    renderPage();
    const plate = screen.getByLabelText(/Placa do veículo/);
    expect(fireEvent.keyDown(plate, { key: "Enter", repeat: true })).toBe(
      false,
    );
    expect(fireEvent.keyDown(plate, { key: "Enter" })).toBe(true);
  });

  it.each([
    ["abc 1d23", "ABC1D23"],
    ["ABC-1234", "ABC-1234"],
  ])(
    "accepts the pasted plate %s and nothing beyond it",
    async (pasted, shown) => {
      const user = userEvent.setup();
      renderPage();
      const plate = screen.getByLabelText(/Placa do veículo/);
      await user.click(plate);
      await user.paste(pasted);
      expect(plate).toHaveValue(shown);
      await user.type(plate, "9X9");
      expect(plate).toHaveValue(shown);
    },
  );

  it("keeps the search open to a name longer than a plate", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.type(candidateSearch(), "Pessoa com nome comprido");
    expect(candidateSearch()).toHaveValue("Pessoa com nome comprido");
  });

  it("does not offer a malformed plate as a name", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.type(candidateSearch(), "DEM1A2");
    await screen.findAllByText(/Nenhum resultado encontrado/);
    expect(
      screen.queryByRole("button", { name: /Usar (placa|nome)/ }),
    ).not.toBeInTheDocument();
  });

  it("fills and submits both canonical candidate identifiers together", async () => {
    vi.mocked(searchEntrySuggestions).mockResolvedValue([recurringCandidate]);
    vi.mocked(registerAccessEntry).mockResolvedValue({
      ...createdRecord,
      driverName: recurringCandidate.driverName,
      personId: recurringCandidate.personId,
      plate: recurringCandidate.plate,
      vehicleId: recurringCandidate.vehicleId,
    });
    const user = userEvent.setup();
    renderPage();

    await user.type(
      screen.getByRole("combobox", {
        name: "Buscar por placa ou nome do condutor",
      }),
      "REC",
    );
    await user.click(await screen.findByRole("option", { name: /REC1A23/ }));
    expect(screen.getByLabelText(/Placa do veículo/)).toHaveValue("REC1A23");
    expect(screen.getByLabelText(/Nome do condutor/)).toHaveValue(
      recurringCandidate.driverName,
    );
    expectVehicleType("Automóvel");
    await user.click(
      screen.getByRole("radio", { name: "Atendimento em setor" }),
    );
    await confirmCurrentDriverIfPresent(user);
    await user.click(
      screen.getByRole("button", { name: "Registrar e continuar" }),
    );

    await waitFor(() => expect(registerAccessEntry).toHaveBeenCalledTimes(1));
    expect(registerAccessEntry).toHaveBeenCalledWith({
      categoryName: "Aluno",
      driverName: recurringCandidate.driverName,
      exitDeadlineMinutes: null,
      objective: "Atendimento em setor",
      observation: undefined,
      personId: 22,
      plate: "REC1A23",
      vehicleId: 33,
      vehicleType: "Automóvel",
    });
    await waitFor(() => expect(candidateSearch()).toHaveFocus());
    expect(
      screen.queryByRole("button", { name: "Limpar seleção" }),
    ).not.toBeInTheDocument();
  });

  it("invalidates candidate identifiers after a manual plate edit", async () => {
    vi.mocked(searchEntrySuggestions).mockResolvedValue([recurringCandidate]);
    vi.mocked(registerAccessEntry).mockResolvedValue(createdRecord);
    const user = userEvent.setup();
    renderPage();

    await user.type(
      screen.getByRole("combobox", {
        name: "Buscar por placa ou nome do condutor",
      }),
      "REC",
    );
    await user.click(await screen.findByRole("option", { name: /REC1A23/ }));
    const plate = screen.getByLabelText(/Placa do veículo/);
    await user.clear(plate);
    await user.type(plate, "REC1A24");
    expect(screen.getByLabelText(/Nome do condutor/)).toHaveValue("");
    expectVehicleType(null);
    expect(
      screen.queryByRole("button", { name: "Limpar seleção" }),
    ).not.toBeInTheDocument();
    await user.type(
      screen.getByLabelText(/Nome do condutor/),
      "Nova pessoa fictícia",
    );
    await user.click(
      screen.getByRole("radio", { name: "Atendimento em setor" }),
    );
    await confirmCurrentDriverIfPresent(user);
    await user.click(
      screen.getByRole("button", { name: "Registrar e continuar" }),
    );

    await waitFor(() => expect(registerAccessEntry).toHaveBeenCalledTimes(1));
    expect(registerAccessEntry).toHaveBeenCalledWith(
      expect.not.objectContaining({ personId: 22, vehicleId: 33 }),
    );
    expect(registerAccessEntry).toHaveBeenCalledWith(
      expect.objectContaining({
        driverName: "Nova pessoa fictícia",
        plate: "REC1A24",
        vehicleType: undefined,
      }),
    );
  });

  it("clears a candidate without losing unrelated entry values", async () => {
    vi.mocked(searchEntrySuggestions).mockResolvedValue([recurringCandidate]);
    const user = userEvent.setup();
    renderPage();

    await selectFieldOption(
      user,
      screen.getByLabelText(/Categoria do acesso/),
      "Entrega",
    );
    await user.click(screen.getByRole("radio", { name: "Reunião" }));
    const observation = await fillObservation(user, "Observação fictícia");
    await user.click(
      screen.getByRole("button", {
        name: "Vincular uma autorização de evento",
      }),
    );
    const eventOption = await screen.findByRole("radio", {
      name: /Evento por Placa Fictício/,
    });
    await user.click(eventOption);
    await user.type(
      screen.getByRole("combobox", {
        name: "Buscar por placa ou nome do condutor",
      }),
      "REC",
    );
    await user.click(await screen.findByRole("option", { name: /REC1A23/ }));
    await user.click(screen.getByRole("button", { name: "Limpar seleção" }));

    expect(screen.getByLabelText(/Categoria do acesso/)).toHaveTextContent(
      "Entrega",
    );
    expect(screen.getByRole("radio", { name: "Reunião" })).toBeChecked();
    expect(observation).toHaveValue("Observação fictícia");
    expect(
      screen.queryByRole("radio", { name: /Evento por Placa Fictício/ }),
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Placa do veículo/)).toHaveValue("");
    expect(screen.getByLabelText(/Nome do condutor/)).toHaveValue("");
    expectVehicleType(null);
    await waitFor(() => expect(candidateSearch()).toHaveFocus());
    expect(
      screen.queryByRole("button", { name: "Limpar seleção" }),
    ).not.toBeInTheDocument();
  });

  it("keeps the current candidate while searching and replaces it only after selection", async () => {
    vi.mocked(searchEntrySuggestions)
      .mockResolvedValueOnce([recurringCandidate])
      .mockResolvedValueOnce([alternateCandidate]);
    const user = userEvent.setup();
    renderPage();
    const search = screen.getByRole("combobox", {
      name: "Buscar por placa ou nome do condutor",
    });

    await user.click(search);
    // Await the option with real timers. jsdom also schedules animation frames via setTimeout.
    fireEvent.change(search, { target: { value: "REC" } });
    await user.click(await screen.findByRole("option", { name: /REC1A23/ }));
    expect(
      screen.getByText("Condutor recorrente fictício", { selector: "p" }),
    ).toBeVisible();

    await user.click(search);
    fireEvent.change(search, { target: { value: "ALT" } });
    const alternateOption = await screen.findByRole("option", {
      name: /ALT4B56/,
    });
    expect(
      screen.getByText("Condutor recorrente fictício", { selector: "p" }),
    ).toBeVisible();
    expect(screen.getByLabelText(/Placa do veículo/)).toHaveValue("REC1A23");

    await user.click(alternateOption);
    await waitFor(() => {
      expect(
        screen.queryByText("Condutor recorrente fictício", { selector: "p" }),
      ).not.toBeInTheDocument();
      expect(
        screen.getByText(/^Outra pessoa recorrente/, { selector: "p" }),
      ).toBeVisible();
    });
    expect(screen.getByLabelText(/Placa do veículo/)).toHaveValue("ALT4B56");
    expect(screen.getByLabelText(/Nome do condutor/)).toHaveValue(
      alternateCandidate.driverName,
    );
    expectVehicleType("Van");
  });

  it("clears a previous vehicle type when a candidate has no type", async () => {
    vi.mocked(searchEntrySuggestions).mockResolvedValue([
      candidateWithoutVehicleType,
    ]);
    const user = userEvent.setup();
    renderPage();

    await chooseVehicleType(user, "Van");
    const search = screen.getByRole("combobox", {
      name: "Buscar por placa ou nome do condutor",
    });
    await user.click(search);
    fireEvent.change(search, { target: { value: "SEM" } });
    await user.click(await screen.findByRole("option", { name: /SEM6C78/ }));

    expectVehicleType(null);
    expect(
      screen.queryByLabelText(/Outro tipo de veículo/),
    ).not.toBeInTheDocument();
  });

  it("does not submit a valid entry when Enter has no active search option", async () => {
    vi.mocked(searchEntrySuggestions).mockResolvedValue([recurringCandidate]);
    const user = userEvent.setup();
    renderPage();

    await fillRequiredFields(user);
    const search = screen.getByRole("combobox", {
      name: "Buscar por placa ou nome do condutor",
    });
    await user.type(search, "REC");
    await screen.findByRole("option", { name: /REC1A23/ });
    await user.keyboard("{Enter}");

    expect(registerAccessEntry).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/Placa do veículo/)).toHaveValue("DEM1A23");
  });

  it("preserves a selected candidate after a submission conflict", async () => {
    vi.mocked(searchEntrySuggestions).mockResolvedValue([recurringCandidate]);
    let rejectRequest: ((reason: unknown) => void) | undefined;
    vi.mocked(registerAccessEntry).mockImplementation(
      () =>
        new Promise((_, reject) => {
          rejectRequest = reject;
        }),
    );
    const user = userEvent.setup();
    renderPage();

    await user.type(
      screen.getByRole("combobox", {
        name: "Buscar por placa ou nome do condutor",
      }),
      "REC",
    );
    await user.click(await screen.findByRole("option", { name: /REC1A23/ }));
    await user.click(
      screen.getByRole("radio", { name: "Atendimento em setor" }),
    );
    await confirmCurrentDriverIfPresent(user);
    await user.dblClick(
      screen.getByRole("button", { name: "Registrar e continuar" }),
    );
    expect(registerAccessEntry).toHaveBeenCalledTimes(1);
    rejectRequest?.(
      apiError(409, {
        errors: {
          accessRecord: [
            "O veículo ou condutor selecionado não está mais disponível.",
          ],
        },
      }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "não está mais disponível",
    );
    expect(registerAccessEntry).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole("button", { name: "Limpar seleção" }),
    ).toBeVisible();
    expect(screen.getByLabelText(/Placa do veículo/)).toHaveValue("REC1A23");
  });

  it("links campus vehicles to their own page", () => {
    renderPage();
    expect(
      screen.getByRole("link", { name: "Utilizações da frota" }),
    ).toHaveAttribute("href", "/utilizacoes-institucionais");
  });

  it("submits documented fields once and opens accesses when requested", async () => {
    vi.mocked(registerAccessEntry).mockResolvedValue(createdRecord);
    const user = userEvent.setup();
    renderPage();

    await fillRequiredFields(user);
    await user.click(
      screen.getByRole("button", { name: "Registrar e ver acessos" }),
    );

    await waitFor(() =>
      expect(registerAccessEntry).toHaveBeenCalledWith({
        categoryName: "Visitante",
        driverName: "Pessoa fictícia",
        exitDeadlineMinutes: null,
        objective: "Atendimento em setor",
        observation: undefined,
        plate: "DEM1A23",
        vehicleType: undefined,
      }),
    );
    expect(
      await screen.findByRole("heading", { name: "Acessos carregados" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Entrada do veículo DEM1A23 registrada com sucesso."),
    ).toBeInTheDocument();
  });

  describe("exit deadline", () => {
    const deadlines = () =>
      within(
        screen.getByRole("radiogroup", {
          name: /Só vai deixar ou buscar alguém/,
        }),
      );
    const expectDeadline = (name: string) =>
      expect(
        deadlines().getByRole("radio", { checked: true }),
      ).toHaveTextContent(name);
    const chooseCategory = (user: TestUser, category: string) =>
      selectFieldOption(
        user,
        screen.getByLabelText(/Categoria do acesso/),
        category,
      );
    const register = (user: TestUser) =>
      user.click(screen.getByRole("button", { name: "Registrar e continuar" }));
    const lastDeadlineSent = () =>
      vi.mocked(registerAccessEntry).mock.lastCall?.[0].exitDeadlineMinutes;

    beforeEach(() => {
      vi.mocked(registerAccessEntry).mockResolvedValue(createdRecord);
    });

    it("follows the category and the objective until somebody chooses", async () => {
      const user = userEvent.setup();
      renderPage();
      expectDeadline("Sem prazo");

      await chooseCategory(user, "Mototáxi");
      expectDeadline("10 min");
      expect(screen.getByText(/Tempo sugerido/)).toBeVisible();
      await chooseCategory(user, "Visitante");
      expectDeadline("Sem prazo");

      await user.click(
        objectives().getByRole("radio", { name: "Embarque ou desembarque" }),
      );
      expectDeadline("10 min");
      await user.click(objectives().getByRole("radio", { name: "Reunião" }));
      expectDeadline("Sem prazo");
    });

    it.each(["Sem prazo", "5 min"])(
      "never replaces the choice %s",
      async (choice) => {
        const user = userEvent.setup();
        renderPage();
        await chooseCategory(user, "Mototáxi");
        await user.click(deadlines().getByRole("radio", { name: choice }));
        await user.click(
          objectives().getByRole("radio", { name: "Embarque ou desembarque" }),
        );
        expectDeadline(choice);
        await chooseCategory(user, "Entrega");
        expectDeadline(choice);
        expect(screen.queryByText(/Tempo sugerido/)).not.toBeInTheDocument();
      },
    );

    it("sends the chosen minutes and starts the next vehicle without them", async () => {
      const user = userEvent.setup();
      renderPage();
      await fillRequiredFields(user);
      await user.click(deadlines().getByRole("radio", { name: "15 min" }));
      await register(user);
      await waitFor(() => expect(lastDeadlineSent()).toBe(15));
      await waitFor(() => expectDeadline("Sem prazo"));

      await fillRequiredFields(user, "DMO2B34");
      await register(user);
      await waitFor(() => expect(registerAccessEntry).toHaveBeenCalledTimes(2));
      expect(lastDeadlineSent()).toBeNull();
    });

    it("sends null when the suggestion for a motorcycle taxi is refused", async () => {
      const user = userEvent.setup();
      renderPage();
      await fillRequiredFields(user);
      await chooseCategory(user, "Mototáxi");
      await user.click(deadlines().getByRole("radio", { name: "Sem prazo" }));
      await register(user);
      await waitFor(() => expect(registerAccessEntry).toHaveBeenCalledOnce());
      expect(lastDeadlineSent()).toBeNull();
    });

    it("keeps the choice when the entry is refused", async () => {
      vi.mocked(registerAccessEntry).mockRejectedValue(apiError(400, {}));
      const user = userEvent.setup();
      renderPage();
      await fillRequiredFields(user);
      await user.click(deadlines().getByRole("radio", { name: "30 min" }));
      await register(user);
      await screen.findByRole("alert");
      expectDeadline("30 min");
    });

    it("registers with Enter right after the objective, as before", async () => {
      const user = userEvent.setup();
      renderPage();
      await fillRequiredFields(user);
      await user.keyboard("{Enter}");
      await waitFor(() => expect(registerAccessEntry).toHaveBeenCalledOnce());
    });
  });

  it("identifies the unlinked event choice as the default", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(
      screen.getByRole("button", {
        name: "Vincular uma autorização de evento",
      }),
    );

    expect(
      await screen.findByRole("radio", { name: /Sem autorização de evento/ }),
    ).toBeChecked();
    expect(screen.getByText("Padrão")).toBeInTheDocument();
    expect(screen.getAllByText("Veículos autorizados")).toHaveLength(2);
    expect(screen.getAllByText("eventos@example.test")).toHaveLength(2);
    expect(screen.getAllByText(/Estacionamento:/)).toHaveLength(2);
    expect(
      screen.getAllByText(/não libera a entrada automaticamente/i),
    ).toHaveLength(2);
  });

  it("shows the slots free now, the reason of a full rule and how to call the organizer", async () => {
    vi.mocked(searchEventAuthorizations).mockResolvedValue(
      eventPage([
        {
          ...quotaEvent,
          vehicleRules: [
            ...quotaEvent.vehicleRules,
            {
              id: 11,
              plate: "EVT1A23",
              presentQuantity: 1,
              quantity: 1,
              remainingQuantity: 0,
              totalEntries: 4,
              vehicleType: "AUTOMÓVEL",
            },
            {
              id: 12,
              plate: null,
              presentQuantity: 2,
              quantity: 2,
              remainingQuantity: 0,
              totalEntries: 2,
              vehicleType: "ÔNIBUS",
            },
          ],
        },
      ]),
    );
    const user = userEvent.setup();
    renderPage();
    await user.click(
      screen.getByRole("button", {
        name: "Vincular uma autorização de evento",
      }),
    );

    expect(
      await screen.findByRole("radio", { name: /3 de 8 vagas livres agora/ }),
    ).toBeEnabled();
    expect(
      screen.getByText("Van", { selector: "li > span" }).closest("li"),
    ).toHaveTextContent("3 de 5 vagas livres agora");
    const plateRule = screen.getByText(/Placa EVT1A23/).closest("li");
    expect(plateRule).toHaveAttribute("data-full");
    expect(plateRule).toHaveTextContent(
      "Sem vaga: este veículo já está no campus.",
    );
    expect(
      screen.getByText("Ônibus", { selector: "li > span" }).closest("li"),
    ).toHaveTextContent(
      "Sem vaga: os 2 veículos permitidos estão no campus agora.",
    );
    expect(
      screen.getByRole("link", { name: "Ligar para (81) 99999-0000" }),
    ).toHaveAttribute("href", "tel:+5581999990000");
  });

  it("explains a refused event slot as the vehicles on campus now", async () => {
    vi.mocked(registerAccessEntry).mockRejectedValue(
      apiError(409, { message: "A cota de veículos do evento foi atingida." }),
    );
    const user = userEvent.setup();
    renderPage();
    await user.click(
      screen.getByRole("button", {
        name: "Vincular uma autorização de evento",
      }),
    );
    await user.click(
      await screen.findByRole("radio", { name: /Evento por Placa Fictício/ }),
    );
    await user.type(screen.getByLabelText(/Placa do veículo/), "EVT-1A23");
    await user.type(
      screen.getByLabelText(/Nome do condutor/),
      "Pessoa fictícia",
    );
    await user.click(
      screen.getByRole("radio", { name: "Participação em atividade" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Registrar e continuar" }),
    );

    expect(
      await screen.findByText(
        /O limite de veículos deste evento está no campus agora/,
      ),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Placa do veículo/)).toHaveValue("EVT1A23");
  });

  it.each([
    ["Evento por Placa Fictício", 7],
    ["Evento por Cota Fictício", 8],
  ])("associates an entry explicitly with %s", async (eventName, eventId) => {
    vi.mocked(registerAccessEntry).mockResolvedValue(createdRecord);
    const user = userEvent.setup();
    renderPage();

    await user.click(
      screen.getByRole("button", {
        name: "Vincular uma autorização de evento",
      }),
    );
    await user.click(
      await screen.findByRole("radio", { name: new RegExp(eventName) }),
    );
    await user.type(screen.getByLabelText(/Placa do veículo/), "EVT-1A23");
    await user.type(
      screen.getByLabelText(/Nome do condutor/),
      "Pessoa fictícia",
    );
    await chooseVehicleType(user, "Automóvel");
    await user.click(
      screen.getByRole("radio", { name: "Participação em atividade" }),
    );
    await confirmCurrentDriverIfPresent(user);
    await user.click(
      screen.getByRole("button", { name: "Registrar e continuar" }),
    );

    await waitFor(() =>
      expect(registerAccessEntry).toHaveBeenCalledWith(
        expect.objectContaining({ eventAuthorizationId: eventId }),
      ),
    );
  });

  it("keeps a common entry available when the event query fails", async () => {
    vi.mocked(searchEventAuthorizations).mockRejectedValue(
      new Error("network"),
    );
    vi.mocked(registerAccessEntry).mockResolvedValue(createdRecord);
    const user = userEvent.setup();
    renderPage();

    await user.click(
      screen.getByRole("button", {
        name: "Vincular uma autorização de evento",
      }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /entrada comum sem vincular um evento/i,
    );
    await user.type(screen.getByLabelText(/Placa do veículo/), "COM-1A23");
    await user.type(
      screen.getByLabelText(/Nome do condutor/),
      "Pessoa fictícia",
    );
    await user.click(
      screen.getByRole("radio", { name: "Atendimento em setor" }),
    );
    await confirmCurrentDriverIfPresent(user);
    await user.click(
      screen.getByRole("button", { name: "Registrar e continuar" }),
    );

    await waitFor(() => expect(registerAccessEntry).toHaveBeenCalledTimes(1));
    expect(registerAccessEntry).toHaveBeenCalledWith(
      expect.not.objectContaining({ eventAuthorizationId: expect.anything() }),
    );
    expect(searchEventAuthorizations).toHaveBeenCalledTimes(1);
  });

  describe("the free slots of an event", () => {
    const withSlots = (remainingQuantity: number, changes = {}) =>
      eventPage([
        {
          ...quotaEvent,
          vehicleRules: [
            {
              ...quotaEvent.vehicleRules[0],
              presentQuantity: 2 - remainingQuantity,
              quantity: 2,
              remainingQuantity,
            },
          ],
          ...changes,
        },
      ]);
    const section = () =>
      screen.getByRole("button", {
        name: /autorizaç(ão|ões).* evento|vinculada/,
      });

    beforeEach(() => {
      vi.mocked(registerAccessEntry).mockResolvedValue(createdRecord);
    });

    async function linkEvent(user: TestUser) {
      await user.click(section());
      await user.click(
        await screen.findByRole("radio", { name: /2 de 2 vagas livres/ }),
      );
      await fillRequiredFields(user);
    }

    it("are read again after a linked entry", async () => {
      vi.mocked(searchEventAuthorizations)
        .mockResolvedValueOnce(withSlots(2))
        .mockResolvedValue(withSlots(1));
      const user = userEvent.setup();
      renderPage();
      await linkEvent(user);
      await user.click(
        screen.getByRole("button", { name: "Registrar e continuar" }),
      );
      await screen.findByText(/Pronto para o próximo veículo/);
      expect(registerAccessEntry).toHaveBeenCalledWith(
        expect.objectContaining({ eventAuthorizationId: quotaEvent.id }),
      );
      expect(searchEventAuthorizations).toHaveBeenCalledTimes(2);
      await user.click(section());
      expect(
        await screen.findByRole("radio", { name: /1 de 2 vagas livres/ }),
      ).toBeInTheDocument();
    });

    it("are not read again after an entry without an event", async () => {
      const user = userEvent.setup();
      renderPage();
      await fillRequiredFields(user);
      await user.click(
        screen.getByRole("button", { name: "Registrar e continuar" }),
      );
      await screen.findByText(/Pronto para o próximo veículo/);
      expect(searchEventAuthorizations).not.toHaveBeenCalled();
    });

    it("are read again after a conflict, with what was typed in place", async () => {
      vi.mocked(searchEventAuthorizations)
        .mockResolvedValueOnce(withSlots(2))
        .mockResolvedValue(withSlots(0));
      vi.mocked(registerAccessEntry).mockRejectedValue(
        apiError(409, {
          message: "A cota de veículos do evento foi atingida.",
        }),
      );
      const user = userEvent.setup();
      renderPage();
      await linkEvent(user);
      await user.click(
        screen.getByRole("button", { name: "Registrar e continuar" }),
      );
      expect(
        await screen.findByRole("radio", { name: /Sem vagas agora/ }),
      ).toBeChecked();
      expect(screen.getByLabelText(/Placa do veículo/)).toHaveValue("DEM1A23");
      expect(registerAccessEntry).toHaveBeenCalledOnce();
    });

    it("are read again when the entry got no answer", async () => {
      vi.mocked(searchEventAuthorizations)
        .mockResolvedValueOnce(withSlots(2))
        .mockResolvedValue(withSlots(1));
      vi.mocked(registerAccessEntry).mockRejectedValue({ isAxiosError: true });
      const user = userEvent.setup();
      renderPage();
      await linkEvent(user);
      await user.click(
        screen.getByRole("button", { name: "Registrar e continuar" }),
      );
      expect(
        await screen.findByRole("radio", { name: /1 de 2 vagas livres/ }),
      ).toBeChecked();
      expect(registerAccessEntry).toHaveBeenCalledOnce();
    });

    it("can be updated by hand, once at a time and without moving the focus", async () => {
      let answer!: (value: ReturnType<typeof withSlots>) => void;
      vi.mocked(searchEventAuthorizations)
        .mockResolvedValueOnce(withSlots(2))
        .mockReturnValueOnce(
          new Promise((resolve) => {
            answer = resolve;
          }),
        )
        .mockRejectedValueOnce(apiError(503, {}));
      const user = userEvent.setup();
      renderPage();
      await user.click(section());
      const update = await screen.findByRole("button", {
        name: "Atualizar autorizações",
      });
      expect(screen.getByText(/^Vagas conferidas às \d\d:\d\d$/)).toBeVisible();
      await user.click(update);
      expect(update).toHaveTextContent("Atualizando…");
      await user.click(update);
      expect(searchEventAuthorizations).toHaveBeenCalledTimes(2);
      expect(
        screen.getByRole("radio", { name: /2 de 2 vagas livres/ }),
      ).toBeInTheDocument();
      answer(withSlots(1));
      expect(
        await screen.findByRole("radio", { name: /1 de 2 vagas livres/ }),
      ).toBeInTheDocument();
      expect(update).toHaveFocus();

      await user.click(update);
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Não foi possível atualizar as vagas. O que aparece aqui é da última conferência.",
      );
      expect(
        screen.getByRole("radio", { name: /1 de 2 vagas livres/ }),
      ).toBeInTheDocument();
    });

    it("warn when the chosen event is over instead of dropping it", async () => {
      vi.mocked(searchEventAuthorizations)
        .mockResolvedValueOnce(withSlots(2))
        .mockResolvedValue(eventPage([]));
      const user = userEvent.setup();
      renderPage();
      await linkEvent(user);
      const regions = screen.getAllByRole("status");
      await user.click(
        screen.getByRole("button", { name: "Atualizar autorizações" }),
      );
      const ended = /A autorização escolhida não está mais em vigor/;
      const notice = await screen.findByText(ended);
      expect(notice).toBeVisible();
      // The region was there before its text and is never written again.
      expect(notice).toHaveAttribute("role", "status");
      expect(regions).toContain(notice);
      const changes: unknown[] = [];
      const observer = new MutationObserver((list) => changes.push(...list));
      observer.observe(notice, {
        characterData: true,
        childList: true,
        subtree: true,
      });
      await user.click(
        screen.getByRole("button", { name: "Atualizar autorizações" }),
      );
      await user.click(section());
      expect(screen.getByText(ended)).toBe(notice);
      expect(changes).toEqual([]);
      observer.disconnect();
      await user.click(section());
      await user.click(
        screen.getByRole("radio", { name: /Sem autorização de evento/ }),
      );
      expect(screen.queryByText(ended)).not.toBeInTheDocument();
      await user.click(
        screen.getByRole("button", { name: "Registrar e continuar" }),
      );
      await screen.findByText(/Pronto para o próximo veículo/);
      expect(registerAccessEntry).toHaveBeenCalledWith(
        expect.not.objectContaining({
          eventAuthorizationId: expect.anything(),
        }),
      );
    });
  });

  it("distinguishes an empty event list and retries its query", async () => {
    vi.mocked(searchEventAuthorizations)
      .mockResolvedValueOnce(eventPage([]))
      .mockResolvedValueOnce(eventPage([plateEvent]));
    const user = userEvent.setup();
    renderPage();

    await user.click(
      screen.getByRole("button", {
        name: "Vincular uma autorização de evento",
      }),
    );
    expect(
      await screen.findByText("Nenhuma autorização vigente disponível"),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "Atualizar autorizações" }),
    );

    expect(
      await screen.findByRole("radio", { name: /Evento por Placa Fictício/ }),
    ).toBeInTheDocument();
    expect(registerAccessEntry).not.toHaveBeenCalled();
  });

  it("presents an invalid event response separately", async () => {
    vi.mocked(searchEventAuthorizations).mockRejectedValue(
      new EventAuthorizationsContractError(),
    );
    const user = userEvent.setup();
    renderPage();

    await user.click(
      screen.getByRole("button", {
        name: "Vincular uma autorização de evento",
      }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /resposta das autorizações não pôde ser validada/i,
    );
  });

  it("presents denied event lookup without disabling the common form", async () => {
    vi.mocked(searchEventAuthorizations).mockRejectedValue(apiError(403, {}));
    const user = userEvent.setup();
    renderPage();

    await user.click(
      screen.getByRole("button", {
        name: "Vincular uma autorização de evento",
      }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /perfil não possui permissão/i,
    );
    expect(
      screen.getByRole("button", { name: "Registrar e continuar" }),
    ).toBeEnabled();
  });

  function candidateSearch() {
    return screen.getByRole("combobox", {
      name: "Buscar por placa ou nome do condutor",
    });
  }

  async function selectRecurringDriver(
    affiliation: "Aluno" | "Terceirizado" | "Federal" = "Aluno",
  ) {
    vi.mocked(searchEntrySuggestions).mockResolvedValue([
      { ...recurringCandidate, affiliation },
    ]);
    const user = userEvent.setup();
    renderPage();
    return {
      user,
      select: async () => {
        await user.type(candidateSearch(), "REC");
        await user.click(
          await screen.findByRole("option", { name: /REC1A23/ }),
        );
      },
    };
  }

  it.each(["Aluno", "Terceirizado", "Federal"] as const)(
    "suggests the %s category from the registered affiliation",
    async (affiliation) => {
      const { select } = await selectRecurringDriver(affiliation);
      const category = screen.getByLabelText(/Categoria do acesso/);
      expect(category).toHaveTextContent("Visitante");
      await select();
      expect(category).toHaveTextContent(getAccessCategoryLabel(affiliation));
      expect(category).toHaveAccessibleDescription(
        /Sugerida pelo pré-cadastro/,
      );
    },
  );

  it("moves from the selected suggestion to the driver confirmation by keyboard", async () => {
    vi.mocked(searchEntrySuggestions).mockResolvedValue([recurringCandidate]);
    const user = userEvent.setup();
    renderPage();
    await user.type(candidateSearch(), "REC");
    await screen.findByRole("option", { name: /REC1A23/ });
    await user.keyboard("{ArrowDown}{Enter}");
    const confirmation = screen.getByRole("checkbox", {
      name: "Confirmei quem está dirigindo agora.",
    });
    await waitFor(() => expect(confirmation).toHaveFocus());
    expect(confirmation).not.toBeChecked();
    await user.keyboard(" ");
    expect(confirmation).toBeChecked();
    expect(registerAccessEntry).not.toHaveBeenCalled();
  });

  it("never replaces a category chosen by the operator", async () => {
    const { user, select } = await selectRecurringDriver();
    const category = screen.getByLabelText(/Categoria do acesso/);
    await selectFieldOption(user, category, "Treino ou jogo");
    await select();
    expect(category).toHaveTextContent("Treino ou jogo");
    expect(category).not.toHaveAccessibleDescription();
    await user.clear(screen.getByLabelText(/Placa do veículo/));
    expect(category).toHaveTextContent("Treino ou jogo");
  });

  it.each(["plate", "driverName", "manual"])(
    "removes a suggested category on %s change",
    async (field) => {
      const { user, select } = await selectRecurringDriver();
      await select();
      if (field === "manual")
        await user.click(
          screen.getByRole("button", { name: "Limpar seleção" }),
        );
      else
        await user.clear(
          screen.getByLabelText(
            field === "plate" ? /Placa do veículo/ : /Nome do condutor/,
          ),
        );
      const category = screen.getByLabelText(/Categoria do acesso/);
      expect(category).toHaveTextContent("Visitante");
      expect(category).not.toHaveAccessibleDescription();
    },
  );

  it("keeps the vehicle when only the driver changes and drops the previous identity", async () => {
    vi.mocked(registerAccessEntry).mockResolvedValue(createdRecord);
    const { user, select } = await selectRecurringDriver();
    await select();
    const driver = screen.getByLabelText(/Nome do condutor/);
    await user.clear(driver);
    await user.type(driver, "Outra pessoa fictícia");
    expect(screen.getByLabelText(/Placa do veículo/)).toHaveValue("REC1A23");
    expect(screen.getByText(/a placa foi mantida/)).toBeVisible();
    expectVehicleType("Automóvel");
    await user.click(
      screen.getByRole("radio", { name: "Atendimento em setor" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Registrar e continuar" }),
    );
    await waitFor(() => expect(registerAccessEntry).toHaveBeenCalledOnce());
    expect(registerAccessEntry).toHaveBeenCalledWith({
      categoryName: "Visitante",
      driverName: "Outra pessoa fictícia",
      exitDeadlineMinutes: null,
      objective: "Atendimento em setor",
      observation: undefined,
      plate: "REC1A23",
      vehicleType: "Automóvel",
    });
  });

  it("clears search results after success, keeping the search focused", async () => {
    vi.mocked(searchEntrySuggestions).mockResolvedValue([recurringCandidate]);
    vi.mocked(registerAccessEntry).mockResolvedValue(createdRecord);
    const user = userEvent.setup();
    renderPage();
    await fillRequiredFields(user);
    await user.type(candidateSearch(), "REC");
    expect(
      await screen.findByRole("option", { name: /REC1A23/ }),
    ).toBeVisible();
    await user.click(
      screen.getByRole("button", { name: "Registrar e continuar" }),
    );
    await waitFor(() => expect(candidateSearch()).toHaveFocus());
    expect(candidateSearch()).toHaveValue("");
    await user.click(candidateSearch());
    expect(screen.queryByRole("option")).not.toBeInTheDocument();
    expect(registerAccessEntry).toHaveBeenCalledOnce();
  });

  it("aborts pending suggestions and ignores late results between entries", async () => {
    let finish!: (
      results: Awaited<ReturnType<typeof searchEntrySuggestions>>,
    ) => void;
    vi.mocked(searchEntrySuggestions).mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    vi.mocked(registerAccessEntry).mockResolvedValue(createdRecord);
    const user = userEvent.setup();
    renderPage();
    await fillRequiredFields(user);
    await user.type(candidateSearch(), "REC");
    await waitFor(() => expect(searchEntrySuggestions).toHaveBeenCalledOnce());
    const signal = vi.mocked(searchEntrySuggestions).mock.calls[0][1];
    expect(signal?.aborted).toBe(false);
    await user.click(
      screen.getByRole("button", { name: "Registrar e continuar" }),
    );
    await waitFor(() => expect(signal?.aborted).toBe(true));
    await act(async () => finish([recurringCandidate]));
    expect(candidateSearch()).toHaveValue("");
    await waitFor(() => expect(candidateSearch()).toHaveFocus());
    await user.click(candidateSearch());
    expect(screen.queryByRole("option")).not.toBeInTheDocument();
    expect(registerAccessEntry).toHaveBeenCalledOnce();
  });

  it("retains a search and manual fields on failed registration without retrying", async () => {
    vi.mocked(searchEntrySuggestions).mockResolvedValue([recurringCandidate]);
    vi.mocked(registerAccessEntry).mockRejectedValue(
      apiError(409, { errors: { accessRecord: ["Conflito fictício"] } }),
    );
    const user = userEvent.setup();
    renderPage();
    await fillRequiredFields(user);
    await user.type(candidateSearch(), "REC");
    await screen.findByRole("option", { name: /REC1A23/ });
    await user.click(
      screen.getByRole("button", { name: "Registrar e continuar" }),
    );
    await screen.findByText("Conflito fictício");
    expect(candidateSearch()).toHaveValue("REC");
    expect(screen.getByLabelText(/Placa do veículo/)).toHaveValue("DEM1A23");
    await user.click(candidateSearch());
    expect(screen.getByRole("option", { name: /REC1A23/ })).toBeVisible();
    expect(registerAccessEntry).toHaveBeenCalledOnce();
  });

  it("resets the completed entry and restores search focus for the next vehicle", async () => {
    vi.mocked(registerAccessEntry).mockResolvedValue(createdRecord);
    const user = userEvent.setup();
    renderPage();

    const plateField = screen.getByLabelText(/Placa do veículo/);
    const driverField = screen.getByLabelText(/Nome do condutor/);
    const objectiveField = screen.getByRole("radio", {
      name: "Atendimento em setor",
    });

    await user.type(plateField, "DEM-1A23");
    await user.type(driverField, "Pessoa fictícia");
    await user.click(objectiveField);
    await confirmCurrentDriverIfPresent(user);
    await user.click(
      screen.getByRole("button", { name: "Registrar e continuar" }),
    );

    expect(
      (
        await screen.findByText(
          "Entrada de DEM1A23 registrada. Pronto para o próximo veículo.",
        )
      ).closest('[role="status"]'),
    ).toBeInTheDocument();
    expect(screen.getByTestId("gate-scene")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
    expect(plateField).toHaveValue("");
    expect(driverField).toHaveValue("");
    expect(objectiveField).not.toBeChecked();
    await waitFor(() => expect(candidateSearch()).toHaveFocus());
    expect(
      screen.getByRole("heading", { name: "Registrar entrada" }),
    ).toBeInTheDocument();
  });

  it("clears the completed event association for the next entry", async () => {
    vi.mocked(registerAccessEntry).mockResolvedValue(createdRecord);
    const user = userEvent.setup();
    renderPage();

    await user.click(
      screen.getByRole("button", {
        name: "Vincular uma autorização de evento",
      }),
    );
    await user.click(
      await screen.findByRole("radio", { name: /Evento por Placa Fictício/ }),
    );
    await user.type(screen.getByLabelText(/Placa do veículo/), "EVT-1A23");
    await user.type(
      screen.getByLabelText(/Nome do condutor/),
      "Pessoa fictícia",
    );
    await user.click(
      screen.getByRole("radio", { name: "Participação em atividade" }),
    );
    await confirmCurrentDriverIfPresent(user);
    await user.click(
      screen.getByRole("button", { name: "Registrar e continuar" }),
    );
    await screen.findByText(/Pronto para o próximo veículo/);

    expect(
      screen.getByRole("button", {
        name: "Vincular uma autorização de evento",
      }),
    ).toHaveAttribute("aria-expanded", "false");
    await user.click(
      screen.getByRole("button", {
        name: "Vincular uma autorização de evento",
      }),
    );
    expect(
      screen.getByRole("radio", { name: /Sem autorização de evento/ }),
    ).toBeChecked();
  });

  it("uses the consecutive flow when the form is submitted with Enter", async () => {
    vi.mocked(registerAccessEntry).mockResolvedValue(createdRecord);
    const user = userEvent.setup();
    renderPage();

    const plateField = screen.getByLabelText(/Placa do veículo/);
    await user.type(plateField, "DEM-1A23");
    await user.type(
      screen.getByLabelText(/Nome do condutor/),
      "Pessoa fictícia",
    );
    await user.click(
      screen.getByRole("radio", { name: "Atendimento em setor" }),
    );
    const consecutiveButton = screen.getByRole("button", {
      name: "Registrar e continuar",
    });
    consecutiveButton.focus();
    await user.keyboard("{Enter}");

    expect(
      (await screen.findByText(/Pronto para o próximo veículo/)).closest(
        '[role="status"]',
      ),
    ).toBeInTheDocument();
    await waitFor(() => expect(candidateSearch()).toHaveFocus());
    expect(
      screen.getByRole("heading", { name: "Registrar entrada" }),
    ).toBeInTheDocument();
  });

  it("removes an earlier success when the next entry fails and keeps its values", async () => {
    vi.mocked(registerAccessEntry)
      .mockResolvedValueOnce(createdRecord)
      .mockRejectedValueOnce(new Error("network"));
    const user = userEvent.setup();
    renderPage();

    const plateField = screen.getByLabelText(/Placa do veículo/);
    const driverField = screen.getByLabelText(/Nome do condutor/);
    const firstObjective = screen.getByRole("radio", {
      name: "Atendimento em setor",
    });

    await user.type(plateField, "DEM-1A23");
    await user.type(driverField, "Pessoa fictícia");
    await user.click(firstObjective);
    await confirmCurrentDriverIfPresent(user);
    await user.click(
      screen.getByRole("button", { name: "Registrar e continuar" }),
    );
    await screen.findByText(/Pronto para o próximo veículo/);

    await user.type(plateField, "TST-2B34");
    await user.type(driverField, "Outra pessoa fictícia");
    const objectiveField = await chooseCustomObjective(
      user,
      "Segundo atendimento",
    );
    await confirmCurrentDriverIfPresent(user);
    await user.click(
      screen.getByRole("button", { name: "Registrar e continuar" }),
    );

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(
      screen.queryByText(/Pronto para o próximo veículo/),
    ).not.toBeInTheDocument();
    expect(plateField).toHaveValue("TST2B34");
    expect(driverField).toHaveValue("Outra pessoa fictícia");
    expect(objectiveField).toHaveValue("Segundo atendimento");
  });

  it.each([
    "A autorização de evento informada não foi encontrada.",
    "A autorização de evento está cancelada.",
    "A entrada está fora da janela autorizada do evento.",
    "A placa ou o tipo do veículo não está autorizado para o evento.",
    "A cota de veículos do evento foi atingida.",
  ])(
    "preserves the form and presents the event conflict: %s",
    async (message) => {
      vi.mocked(registerAccessEntry).mockRejectedValue(
        apiError(409, {
          errors: { accessRecord: [message] },
          message: "Não foi possível registrar a entrada.",
        }),
      );
      const user = userEvent.setup();
      renderPage();

      await user.click(
        screen.getByRole("button", {
          name: "Vincular uma autorização de evento",
        }),
      );
      const eventRadio = await screen.findByRole("radio", {
        name: /Evento por Placa Fictício/,
      });
      await user.click(eventRadio);
      await user.type(screen.getByLabelText(/Placa do veículo/), "EVT-1A23");
      await user.type(
        screen.getByLabelText(/Nome do condutor/),
        "Pessoa fictícia",
      );
      await chooseVehicleType(user, "Automóvel");
      await user.click(
        screen.getByRole("radio", { name: "Participação em atividade" }),
      );
      await fillObservation(user, "Observação fictícia");
      await user.click(
        screen.getByRole("button", { name: "Registrar e continuar" }),
      );

      expect(await screen.findByRole("alert")).toHaveTextContent(message);
      expect(screen.getByLabelText(/Placa do veículo/)).toHaveValue("EVT1A23");
      expect(screen.getByLabelText(/Nome do condutor/)).toHaveValue(
        "Pessoa fictícia",
      );
      expectVehicleType("Automóvel");
      expect(
        screen.getByRole("radio", { name: "Participação em atividade" }),
      ).toBeChecked();
      expect(screen.getByLabelText(/Observação/)).toHaveValue(
        "Observação fictícia",
      );
      expect(eventRadio).toBeChecked();
      expect(registerAccessEntry).toHaveBeenCalledTimes(1);
      expect(
        screen.queryByText(/Pronto para o próximo veículo/),
      ).not.toBeInTheDocument();
    },
  );

  it("associates an event identifier error with the authorization group", async () => {
    vi.mocked(registerAccessEntry).mockRejectedValue(
      apiError(400, {
        errors: {
          eventAuthorizationId: ["Selecione uma autorização válida."],
        },
      }),
    );
    const user = userEvent.setup();
    renderPage();

    await user.click(
      screen.getByRole("button", {
        name: "Vincular uma autorização de evento",
      }),
    );
    await user.click(
      await screen.findByRole("radio", { name: /Evento por Placa Fictício/ }),
    );
    await user.type(screen.getByLabelText(/Placa do veículo/), "EVT-1A23");
    await user.type(
      screen.getByLabelText(/Nome do condutor/),
      "Pessoa fictícia",
    );
    await user.click(
      screen.getByRole("radio", { name: "Participação em atividade" }),
    );
    await confirmCurrentDriverIfPresent(user);
    await user.click(
      screen.getByRole("button", { name: "Registrar e continuar" }),
    );

    const group = await screen.findByRole("group", {
      name: "Autorizações vigentes",
    });
    expect(group).toHaveAttribute("aria-invalid", "true");
    expect(group).toHaveAttribute(
      "aria-describedby",
      expect.stringContaining("eventAuthorizationId-error"),
    );
    expect(
      document.getElementById("eventAuthorizationId-error"),
    ).toHaveTextContent("Selecione uma autorização válida.");
  });

  it("blocks both completion paths while an entry request is pending", async () => {
    let resolveRequest: ((record: AccessRecord) => void) | undefined;
    vi.mocked(registerAccessEntry).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRequest = resolve;
        }),
    );
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText(/Placa do veículo/), "DEM-1A23");
    await user.type(
      screen.getByLabelText(/Nome do condutor/),
      "Pessoa fictícia",
    );
    await user.click(
      screen.getByRole("radio", { name: "Atendimento em setor" }),
    );
    await confirmCurrentDriverIfPresent(user);
    await user.click(
      screen.getByRole("button", { name: "Registrar e continuar" }),
    );

    expect(screen.getByRole("button", { name: "Registrando…" })).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Registrar e ver acessos" }),
    ).toBeDisabled();
    expect(registerAccessEntry).toHaveBeenCalledTimes(1);

    resolveRequest?.(createdRecord);
    await screen.findByText(/Pronto para o próximo veículo/);
  });

  it("keeps invalid data in the browser and identifies required fields", async () => {
    const user = userEvent.setup();
    renderPage();

    await confirmCurrentDriverIfPresent(user);
    await user.click(
      screen.getByRole("button", { name: "Registrar e continuar" }),
    );

    expect(
      await screen.findByText("Informe a placa do veículo."),
    ).toBeInTheDocument();
    expect(screen.getByText("Informe o nome do condutor.")).toBeInTheDocument();
    expect(
      screen.getByText("Selecione o objetivo do acesso."),
    ).toBeInTheDocument();
    const objectiveGroup = screen.getByRole("radiogroup", {
      name: /Objetivo do acesso/,
    });
    expect(objectiveGroup.closest("fieldset")).toHaveAttribute(
      "aria-describedby",
      "objective-error",
    );
    expect(
      screen.getByRole("radio", { name: "Atendimento em setor" }),
    ).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText(/Placa do veículo/)).toHaveAttribute(
      "aria-describedby",
      "plate-format-hint plate-error",
    );
    expect(document.getElementById("plate-error")).toHaveTextContent(
      "Informe a placa do veículo.",
    );
    expect(registerAccessEntry).not.toHaveBeenCalled();
  });

  it("rejects an invalid plate locally and preserves the access form", async () => {
    const user = userEvent.setup();
    renderPage();

    const plate = screen.getByLabelText(/Placa do veículo/);
    await user.type(plate, "777777");
    await user.type(
      screen.getByLabelText(/Nome do condutor/),
      "Pessoa fictícia",
    );
    await user.click(
      screen.getByRole("radio", { name: "Atendimento em setor" }),
    );
    await confirmCurrentDriverIfPresent(user);
    await user.click(
      screen.getByRole("button", { name: "Registrar e continuar" }),
    );

    expect(
      await screen.findByText(
        "Informe uma placa no formato ABC-1234 ou ABC1D23.",
      ),
    ).toBeInTheDocument();
    expect(plate).toHaveValue("777777");
    expect(plate).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText(/Nome do condutor/)).toHaveValue(
      "Pessoa fictícia",
    );
    expect(registerAccessEntry).not.toHaveBeenCalled();
  });

  it.each(quickAccessObjectives.filter((objective) => objective !== "Outro"))(
    "sends the quick objective %s without changing the category",
    async (objective) => {
      vi.mocked(registerAccessEntry).mockResolvedValue(createdRecord);
      const user = userEvent.setup();
      renderPage();

      await user.type(screen.getByLabelText(/Placa do veículo/), "OBJ-1A23");
      await user.type(
        screen.getByLabelText(/Nome do condutor/),
        "Pessoa fictícia",
      );
      await selectFieldOption(
        user,
        screen.getByLabelText(/Categoria do acesso/),
        "Entrega",
      );
      await user.click(screen.getByRole("radio", { name: objective }));
      await user.click(
        screen.getByRole("button", { name: "Registrar e continuar" }),
      );

      await waitFor(() => expect(registerAccessEntry).toHaveBeenCalledTimes(1));
      expect(registerAccessEntry).toHaveBeenCalledWith(
        expect.objectContaining({ categoryName: "Entrega", objective }),
      );
    },
  );

  it.each(vehicleTypeOptions.filter((vehicleType) => vehicleType !== "Outro"))(
    "sends the known vehicle type %s exactly as selected",
    async (vehicleType) => {
      vi.mocked(registerAccessEntry).mockResolvedValue(createdRecord);
      const user = userEvent.setup();
      renderPage();

      await fillRequiredFields(user, "TIP-1A23");
      await chooseVehicleType(user, vehicleType);
      await user.click(
        screen.getByRole("button", { name: "Registrar e continuar" }),
      );

      await waitFor(() => expect(registerAccessEntry).toHaveBeenCalledTimes(1));
      expect(registerAccessEntry).toHaveBeenCalledWith(
        expect.objectContaining({ vehicleType }),
      );
    },
  );

  it("sends custom objective and vehicle type values in the current API contract", async () => {
    vi.mocked(registerAccessEntry).mockResolvedValue(createdRecord);
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText(/Placa do veículo/), "CUS-1A23");
    await user.type(
      screen.getByLabelText(/Nome do condutor/),
      "Pessoa fictícia",
    );
    await chooseCustomObjective(user, "Visita técnica fictícia");
    await chooseVehicleType(user, "Outro");
    const customVehicleType = await screen.findByLabelText(
      /Outro tipo de veículo/,
    );
    await user.type(customVehicleType, "Triciclo fictício");
    await confirmCurrentDriverIfPresent(user);
    await user.click(
      screen.getByRole("button", { name: "Registrar e continuar" }),
    );

    await waitFor(() => expect(registerAccessEntry).toHaveBeenCalledTimes(1));
    expect(registerAccessEntry).toHaveBeenCalledWith({
      categoryName: "Visitante",
      driverName: "Pessoa fictícia",
      exitDeadlineMinutes: null,
      objective: "Visita técnica fictícia",
      observation: undefined,
      plate: "CUS1A23",
      vehicleType: "Triciclo fictício",
    });
  });

  it("associates conditional validation errors and focuses revealed fields", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText(/Placa do veículo/), "VAL-1A23");
    await user.type(
      screen.getByLabelText(/Nome do condutor/),
      "Pessoa fictícia",
    );
    await user.click(objectives().getByRole("radio", { name: "Outro" }));
    const objectiveOther = await screen.findByLabelText(/Outro objetivo/);
    await waitFor(() => expect(objectiveOther).toHaveFocus());
    await chooseVehicleType(user, "Outro");
    const vehicleTypeOther = await screen.findByLabelText(
      /Outro tipo de veículo/,
    );
    await waitFor(() => expect(vehicleTypeOther).toHaveFocus());
    await confirmCurrentDriverIfPresent(user);
    await user.click(
      screen.getByRole("button", { name: "Registrar e continuar" }),
    );

    expect(objectiveOther).toHaveAttribute("aria-invalid", "true");
    expect(objectiveOther).toHaveAttribute(
      "aria-describedby",
      "objectiveOther-error",
    );
    expect(vehicleTypeOther).toHaveAttribute("aria-invalid", "true");
    expect(vehicleTypeOther).toHaveAttribute(
      "aria-describedby",
      "vehicleTypeOther-error",
    );
    expect(registerAccessEntry).not.toHaveBeenCalled();
  });

  it("moves focus to the conditional vehicle type and back using only the keyboard", async () => {
    const user = userEvent.setup();
    renderPage({ strictMode: true });

    const first = vehicleTypes().getByRole("radio", { name: "Automóvel" });
    const custom = vehicleTypes().getByRole("radio", { name: "Outro" });
    first.focus();
    await user.keyboard("{End}");

    const vehicleTypeOther = await screen.findByLabelText(
      /Outro tipo de veículo/,
    );
    await waitFor(() => expect(vehicleTypeOther).toHaveFocus());
    await user.type(vehicleTypeOther, "Triciclo fictício");

    await user.tab({ shift: true });
    expect(custom).toHaveFocus();
    await user.keyboard("{Home}");

    expect(first).toHaveFocus();
    expectVehicleType("Automóvel");
    expect(
      screen.queryByLabelText(/Outro tipo de veículo/),
    ).not.toBeInTheDocument();
  });

  it("leaves the optional vehicle type empty after a second tap", async () => {
    const user = userEvent.setup();
    renderPage();

    await chooseVehicleType(user, "Van");
    expectVehicleType("Van");
    await chooseVehicleType(user, "Van");
    expectVehicleType(null);
  });

  it("associates API errors with the active custom fields", async () => {
    vi.mocked(registerAccessEntry).mockRejectedValue(
      apiError(400, {
        errors: {
          objective: ["Revise o objetivo informado."],
          vehicleType: ["Revise o tipo informado."],
        },
      }),
    );
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText(/Placa do veículo/), "API-1A23");
    await user.type(
      screen.getByLabelText(/Nome do condutor/),
      "Pessoa fictícia",
    );
    const objectiveOther = await chooseCustomObjective(
      user,
      "Objetivo fictício",
    );
    await chooseVehicleType(user, "Outro");
    const vehicleTypeOther = await screen.findByLabelText(
      /Outro tipo de veículo/,
    );
    await user.type(vehicleTypeOther, "Tipo fictício");
    await confirmCurrentDriverIfPresent(user);
    await user.click(
      screen.getByRole("button", { name: "Registrar e continuar" }),
    );

    expect(
      await screen.findByText("Revise o objetivo informado."),
    ).toHaveAttribute("id", "objectiveOther-error");
    expect(objectiveOther).toHaveAttribute(
      "aria-describedby",
      "objectiveOther-error",
    );
    expect(screen.getByText("Revise o tipo informado.")).toHaveAttribute(
      "id",
      "vehicleTypeOther-error",
    );
    expect(vehicleTypeOther).toHaveAttribute(
      "aria-describedby",
      "vehicleTypeOther-error",
    );
  });

  it("keeps additional details mounted while the section is collapsed", async () => {
    const user = userEvent.setup();
    renderPage();

    const observation = await fillObservation(user, "Observação fictícia");
    await user.click(screen.getByText("Detalhes adicionais"));
    expect(screen.getByText("Detalhes adicionais")).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    await user.click(screen.getByText("Detalhes adicionais"));
    expect(observation).toHaveValue("Observação fictícia");
  });

  it("preserves custom values and details after a network failure", async () => {
    vi.mocked(registerAccessEntry).mockRejectedValue(new Error("network"));
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText(/Placa do veículo/), "NET-1A23");
    await user.type(
      screen.getByLabelText(/Nome do condutor/),
      "Pessoa fictícia",
    );
    const objectiveOther = await chooseCustomObjective(
      user,
      "Objetivo fictício personalizado",
    );
    await chooseVehicleType(user, "Outro");
    const vehicleTypeOther = await screen.findByLabelText(
      /Outro tipo de veículo/,
    );
    await user.type(vehicleTypeOther, "Veículo fictício adaptado");
    const observation = await fillObservation(user, "Detalhe fictício");
    await confirmCurrentDriverIfPresent(user);
    await user.click(
      screen.getByRole("button", { name: "Registrar e continuar" }),
    );

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(objectiveOther).toHaveValue("Objetivo fictício personalizado");
    expect(vehicleTypeOther).toHaveValue("Veículo fictício adaptado");
    expect(observation).toHaveValue("Detalhe fictício");
    expect(registerAccessEntry).toHaveBeenCalledTimes(1);
  });

  it("supports keyboard selection without adding conditional fields to the default tab order", async () => {
    const user = userEvent.setup();
    renderPage();

    const firstObjective = screen.getByRole("radio", {
      name: "Atendimento em setor",
    });
    firstObjective.focus();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("radio", { name: "Reunião" })).toBeChecked();

    const details = screen.getByText("Detalhes adicionais");
    details.focus();
    await user.keyboard("{Enter}");
    expect(details).toHaveAttribute("aria-expanded", "true");
  });

  it("navigates objectives by keyboard and opens the custom field at the end", async () => {
    const user = userEvent.setup();
    renderPage();

    const first = screen.getByRole("radio", { name: quickAccessObjectives[0] });
    const previous = screen.getByRole("radio", {
      name: "Embarque ou desembarque",
    });
    const custom = objectives().getByRole("radio", { name: "Outro" });
    previous.focus();

    await user.keyboard("{Home}");
    expect(first).toBeChecked();
    expect(first).toHaveFocus();

    await user.keyboard("{End}");
    expect(custom).toBeChecked();
    const customField = screen.getByLabelText(/Outro objetivo/);
    await waitFor(() => expect(customField).toHaveFocus());

    custom.focus();
    await user.keyboard("{ArrowUp}");
    expect(previous).toBeChecked();
    expect(previous).toHaveFocus();
    expect(customField).not.toBeInTheDocument();

    await user.keyboard("{ArrowLeft}");
    const activity = screen.getByRole("radio", {
      name: "Participação em atividade",
    });
    expect(activity).toBeChecked();
    expect(activity).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(previous).toBeChecked();
    expect(registerAccessEntry).not.toHaveBeenCalled();
  });

  it("registers a known person from the search without leaving the keyboard", async () => {
    vi.mocked(searchEntrySuggestions).mockResolvedValue([recurringCandidate]);
    let finish!: (record: AccessRecord) => void;
    vi.mocked(registerAccessEntry).mockImplementation(
      () => new Promise((resolve) => (finish = resolve)),
    );
    const user = userEvent.setup();
    renderPage();
    const search = screen.getByRole("combobox", {
      name: "Buscar por placa ou nome do condutor",
    });
    await user.type(search, "REC");
    await screen.findByRole("option", { name: /REC1A23/ });
    await user.keyboard("{Enter}");
    await waitFor(() =>
      expect(screen.getByRole("checkbox", { name: /Confirmei/ })).toHaveFocus(),
    );
    await user.keyboard(" ");
    const objective = screen.getByRole("radio", {
      name: "Atendimento em setor",
    });
    for (let step = 0; step < 6 && document.activeElement !== objective; step++)
      await user.tab();
    expect(objective).toHaveFocus();

    await user.keyboard("{Enter}");
    expect(objective).toBeChecked();
    expect(registerAccessEntry).not.toHaveBeenCalled();

    await user.keyboard("{Enter}");
    await waitFor(() => expect(registerAccessEntry).toHaveBeenCalledOnce());
    await user.keyboard("{Enter}{Enter}");
    expect(registerAccessEntry).toHaveBeenCalledOnce();

    await act(async () => finish(createdRecord));
    await waitFor(() =>
      expect(
        screen.getByRole("combobox", {
          name: "Buscar por placa ou nome do condutor",
        }),
      ).toHaveFocus(),
    );
    await screen.findByText(/Pronto para o próximo veículo/);
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(
      screen.queryByText("Selecione o objetivo do acesso."),
    ).not.toBeInTheDocument();
  });

  it("marks the driver confirmation and the fields in the first submission", async () => {
    vi.mocked(searchEntrySuggestions).mockResolvedValue([recurringCandidate]);
    vi.mocked(registerAccessEntry).mockResolvedValue(createdRecord);
    const user = userEvent.setup();
    renderPage();
    await user.type(candidateSearch(), "REC");
    await user.click(await screen.findByRole("option", { name: /REC1A23/ }));
    const save = screen.getByRole("button", { name: "Registrar e continuar" });
    await user.click(save);

    expect(
      await screen.findByText("Selecione o objetivo do acesso."),
    ).toBeVisible();
    const confirmation = screen.getByRole("checkbox", {
      name: "Confirmei quem está dirigindo agora.",
    });
    expect(confirmation).toBeInvalid();
    expect(confirmation).toHaveAccessibleDescription(
      "Confirme quem está dirigindo agora.",
    );
    // The first problem on screen.
    await waitFor(() => expect(confirmation).toHaveFocus());

    await user.click(confirmation);
    expect(confirmation).toBeValid();
    await user.click(save);
    await waitFor(() =>
      expect(screen.getByRole("radio", { name: "Reunião" })).toBeInvalid(),
    );
    await waitFor(() =>
      expect(document.activeElement).toHaveAttribute("role", "radio"),
    );
    expect(registerAccessEntry).not.toHaveBeenCalled();
  });

  it("does not register from the objective before the driver is confirmed", async () => {
    vi.mocked(searchEntrySuggestions).mockResolvedValue([recurringCandidate]);
    const user = userEvent.setup();
    renderPage();
    await user.type(
      screen.getByRole("combobox", {
        name: "Buscar por placa ou nome do condutor",
      }),
      "REC",
    );
    await user.click(await screen.findByRole("option", { name: /REC1A23/ }));
    const objective = screen.getByRole("radio", { name: "Reunião" });
    await user.click(objective);
    await user.keyboard("{Enter}");
    const confirmation = screen.getByRole("checkbox", {
      name: "Confirmei quem está dirigindo agora.",
    });
    await waitFor(() => expect(confirmation).toHaveFocus());
    expect(confirmation).toHaveAccessibleDescription(
      "Confirme quem está dirigindo agora.",
    );
    expect(screen.queryByText(/Confira o objetivo/)).not.toBeInTheDocument();
    expect(registerAccessEntry).not.toHaveBeenCalled();
  });

  it("keeps the general entry route identical for Porteiro and Vigilante", () => {
    expect(operationalProfiles).toEqual(
      expect.arrayContaining(["Porteiro", "Vigilante"]),
    );
    expect(operationalProfiles.indexOf("Porteiro") + 1).toBe(
      operationalProfiles.indexOf("Vigilante"),
    );
  });

  it("has no serious automated accessibility violations", async () => {
    const { container } = renderPage();

    await expectNoSeriousAccessibilityViolations(container);
  });

  it("has no serious accessibility violations with event choices visible", async () => {
    const user = userEvent.setup();
    const { container } = renderPage();

    await user.click(
      screen.getByRole("button", {
        name: "Vincular uma autorização de evento",
      }),
    );
    await screen.findByRole("radio", { name: /Evento por Placa Fictício/ });

    await expectNoSeriousAccessibilityViolations(container);
  });

  it.each([
    ["Van", "Registrar e continuar", true],
    ["Van", "Registrar e ver acessos", true],
    ["AUTOMÓVEL", "Registrar e continuar", false],
    [null, "Registrar e continuar", false],
  ])(
    "tells when the stored type %s was kept after %s",
    async (vehicleType, action, warns) => {
      vi.mocked(registerAccessEntry).mockResolvedValue({
        ...createdRecord,
        vehicleType,
      });
      const user = userEvent.setup();
      renderPage();
      await fillRequiredFields(user);
      await chooseVehicleType(user, "Automóvel");
      await user.click(screen.getByRole("button", { name: action }));

      const success = await screen.findByText(/registrada/);
      const warning =
        "O cadastro desta placa diz Van, não Automóvel, e continua assim.";
      if (warns) expect(success).toHaveTextContent(warning);
      else expect(success).not.toHaveTextContent("O cadastro desta placa");
      expect(registerAccessEntry).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ vehicleType: "Automóvel" }),
      );
      if (action === "Registrar e continuar")
        await waitFor(() => expect(candidateSearch()).toHaveFocus());
    },
  );

  it("does not mention the stored type when none was typed", async () => {
    vi.mocked(registerAccessEntry).mockResolvedValue({
      ...createdRecord,
      vehicleType: "Van",
    });
    const user = userEvent.setup();
    renderPage();
    await fillRequiredFields(user);
    await user.click(
      screen.getByRole("button", { name: "Registrar e continuar" }),
    );
    expect(
      await screen.findByText(
        "Entrada de DEM1A23 registrada. Pronto para o próximo veículo.",
      ),
    ).toBeVisible();
  });
});
