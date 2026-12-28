import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { AxiosError } from "axios";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  AccessRecordsContractError,
  type AccessRecord,
} from "../features/access-records";
import {
  exceptionallyCloseAccessRecord,
  listOpenAccessRecords,
  registerAccessEntry,
  searchAccessHistory,
} from "../features/access-records/services/accessRecordsService";
import { announceClosure } from "../features/access-records/model/accessClosure";
import { searchEntrySuggestions } from "../features/person-preregistration/services/campusDriversService";
import { expectNoSeriousAccessibilityViolations } from "../test/accessibility";
import { NewAccessPage } from "./NewAccessPage";

vi.mock("../features/authentication", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useAuthenticatedSession: () => ({
    user: { id: 1, profileName: "Porteiro" },
  }),
}));
vi.mock(
  "../features/access-records/services/accessRecordsService",
  async (importOriginal) => ({
    ...(await importOriginal<object>()),
    exceptionallyCloseAccessRecord: vi.fn(),
    listOpenAccessRecords: vi.fn(),
    registerAccessEntry: vi.fn(),
    searchAccessHistory: vi.fn(),
  }),
);
vi.mock(
  "../features/person-preregistration/services/campusDriversService",
  async (importOriginal) => ({
    ...(await importOriginal<object>()),
    searchEntrySuggestions: vi.fn(),
  }),
);

const openRecord: AccessRecord = {
  categoryName: "Visitante",
  createdById: 1,
  driverName: "Condutora Antiga Fictícia",
  entryAtUtc: "2026-09-10T12:05:00.000Z",
  exitAtUtc: null,
  id: 10,
  objective: "Reunião",
  observation: null,
  personId: 2,
  plate: "DEM-1234",
  status: "Aberto",
  updatedById: null,
  vehicleId: 3,
};
const closedRecord: AccessRecord = { ...openRecord, status: "Encerrado" };
const candidate = {
  affiliation: "Aluno" as const,
  driverName: "Condutor Recorrente Fictício",
  expiresAtUtc: null,
  hasOpenAccess: true,
  personId: 22,
  plate: "REC1A23",
  previousObjective: null,
  source: "CampusRegistration" as const,
  vehicleId: 33,
  vehicleType: "Automóvel",
};
const candidateRecord = { ...openRecord, id: 11, plate: "REC1A23" };
const suggestedObservation =
  "Saída não registrada na hora. Percebida quando o veículo voltou à portaria.";

const apiError = (status: number, data: unknown = {}) => ({
  isAxiosError: true,
  response: { data, status },
});
const openAccessConflict = apiError(409, {
  errors: {
    accessRecord: [
      "O veículo já possui um acesso aberto ou os dados informados estão inativos.",
    ],
  },
});

const title = "Este veículo ainda consta dentro do campus.";
const notice = () => screen.findByRole("group", { name: title });
const queryNotice = () => screen.queryByRole("group", { name: title });
const plateField = () => screen.getByLabelText(/Placa do veículo/);
const driverField = () => screen.getByLabelText(/Nome do condutor/);
const registerButton = () =>
  screen.getByRole("button", { name: "Registrar e continuar" });
const forgottenExitButton = () =>
  screen.findByRole("button", { name: "Registrar a saída esquecida" });

function OpenAccessStub() {
  return <p>Busca: {useLocation().state?.plate}</p>;
}

function renderPage() {
  const user = userEvent.setup();
  const view = render(
    <MemoryRouter initialEntries={["/acessos/novo"]}>
      <Routes>
        <Route path="/acessos/novo" element={<NewAccessPage />} />
        <Route path="/acessos/abertos" element={<OpenAccessStub />} />
      </Routes>
    </MemoryRouter>,
  );
  return { user, ...view };
}

async function chooseCandidate(user: UserEvent, plate = "REC1A23") {
  await user.type(
    screen.getByRole("combobox", {
      name: "Buscar por placa ou nome do condutor",
    }),
    plate.slice(0, 3),
  );
  await user.click(
    await screen.findByRole("option", { name: new RegExp(plate) }),
  );
}

async function fillEntry(user: UserEvent, plate = "DEM1234") {
  await user.type(plateField(), plate);
  await user.type(driverField(), "Condutor Novo Fictício");
  await user.click(screen.getByRole("radio", { name: "Atendimento em setor" }));
}

async function confirmExit(user: UserEvent) {
  await user.click(await forgottenExitButton());
  await user.click(screen.getByRole("button", { name: "Confirmar saída" }));
}

function pendingLookup() {
  let answer!: (records: AccessRecord[]) => void;
  vi.mocked(listOpenAccessRecords).mockImplementationOnce(
    () => new Promise((resolve) => (answer = resolve)),
  );
  return (records: AccessRecord[]) => act(async () => answer(records));
}

describe("NewAccessPage with a forgotten exit", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(listOpenAccessRecords).mockResolvedValue([openRecord]);
    vi.mocked(searchEntrySuggestions).mockResolvedValue([candidate]);
    vi.mocked(exceptionallyCloseAccessRecord).mockResolvedValue(closedRecord);
    vi.mocked(registerAccessEntry).mockResolvedValue(openRecord);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("warns about a typed plate as soon as it is complete, without moving the focus", async () => {
    const { user, container } = renderPage();
    await user.type(plateField(), "DEM123");
    expect(listOpenAccessRecords).not.toHaveBeenCalled();
    await user.type(plateField(), "4");

    const warning = await notice();
    expect(warning).toHaveTextContent(
      "Entrou com Condutora Antiga Fictícia em 10/09/2026, 09:05.",
    );
    expect(plateField()).toHaveFocus();
    expect(listOpenAccessRecords).toHaveBeenCalledTimes(1);
    await expectNoSeriousAccessibilityViolations(container);

    await user.click(
      screen.getByRole("link", { name: "Conferir acesso existente" }),
    );
    expect(screen.getByText("Busca: DEM-1234")).toBeInTheDocument();
  });

  it("closes the old access after a confirmation and keeps the whole entry", async () => {
    let finishClosure!: (record: AccessRecord) => void;
    vi.mocked(exceptionallyCloseAccessRecord).mockImplementation(
      () => new Promise((resolve) => (finishClosure = resolve)),
    );
    const { user } = renderPage();
    await fillEntry(user);
    await user.click(await forgottenExitButton());

    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByLabelText("Motivo *")).toHaveTextContent(
      "Registro de saída omitido",
    );
    expect(dialog.getByLabelText("Observação *")).toHaveValue(
      suggestedObservation,
    );
    expect(dialog.getByLabelText("Hora da saída (opcional)")).toHaveValue("");
    expect(exceptionallyCloseAccessRecord).not.toHaveBeenCalled();
    await user.dblClick(
      dialog.getByRole("button", { name: "Confirmar saída" }),
    );
    await act(async () => finishClosure(closedRecord));

    expect(
      await screen.findByText(
        "Saída esquecida de DEM-1234 registrada. Continue a entrada.",
      ),
    ).toBeInTheDocument();
    expect(exceptionallyCloseAccessRecord).toHaveBeenCalledTimes(1);
    expect(exceptionallyCloseAccessRecord).toHaveBeenCalledWith(10, {
      observation: suggestedObservation,
      observedExitAtUtc: null,
      reason: "RegistroDeSaidaOmitido",
    });
    expect(queryNotice()).not.toBeInTheDocument();
    expect(plateField()).toHaveValue("DEM-1234");
    expect(driverField()).toHaveValue("Condutor Novo Fictício");
    expect(
      screen.getByRole("radio", { name: "Atendimento em setor" }),
    ).toBeChecked();
    await waitFor(() => expect(registerButton()).toHaveFocus());
    expect(registerAccessEntry).not.toHaveBeenCalled();

    await user.click(registerButton());
    expect(registerAccessEntry).toHaveBeenCalledTimes(1);
    expect(registerAccessEntry).toHaveBeenCalledWith(
      expect.objectContaining({
        driverName: "Condutor Novo Fictício",
        plate: "DEM1234",
      }),
    );
  });

  it("goes to the driver when it is the next empty field", async () => {
    const { user } = renderPage();
    await user.type(plateField(), "DEM1234");
    await confirmExit(user);
    await waitFor(() => expect(driverField()).toHaveFocus());
  });

  it("returns to the warning when the dialog is cancelled", async () => {
    const { user } = renderPage();
    await user.type(plateField(), "DEM1234");
    await user.click(await forgottenExitButton());
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    const action = await forgottenExitButton();
    await waitFor(() => expect(action).toHaveFocus());
    expect(exceptionallyCloseAccessRecord).not.toHaveBeenCalled();
  });

  it("releases a chosen person and goes to the driver confirmation", async () => {
    vi.mocked(listOpenAccessRecords).mockResolvedValue([candidateRecord]);
    const { user } = renderPage();
    await chooseCandidate(user);
    expect(await notice()).toHaveTextContent("Condutora Antiga Fictícia");
    await confirmExit(user);

    const confirmation = await screen.findByRole("checkbox", {
      name: "Confirmei quem está dirigindo agora.",
    });
    await waitFor(() => expect(confirmation).toHaveFocus());
    expect(queryNotice()).not.toBeInTheDocument();
    expect(exceptionallyCloseAccessRecord).toHaveBeenCalledWith(
      11,
      expect.anything(),
    );

    await user.click(confirmation);
    await user.click(screen.getByRole("radio", { name: "Reunião" }));
    await user.click(registerButton());
    expect(registerAccessEntry).toHaveBeenCalledWith(
      expect.objectContaining({ personId: 22, vehicleId: 33 }),
    );
  });

  it("releases a chosen person when the search was older than the open list", async () => {
    vi.mocked(listOpenAccessRecords).mockResolvedValue([]);
    const { user } = renderPage();
    await chooseCandidate(user);
    expect(
      await screen.findByText(/não consta mais dentro do campus/),
    ).toBeInTheDocument();
    expect(queryNotice()).not.toBeInTheDocument();
  });

  it.each([
    ["answers", () => Promise.resolve([candidateRecord])],
    ["fails", () => Promise.reject(apiError(503))],
  ])(
    "never submits a chosen person with an open access when the consultation %s",
    async (_, answer) => {
      vi.mocked(listOpenAccessRecords).mockImplementation(answer);
      const { user } = renderPage();
      await chooseCandidate(user);
      await user.click(
        await screen.findByRole("checkbox", {
          name: "Confirmei quem está dirigindo agora.",
        }),
      );
      await user.click(screen.getByRole("radio", { name: "Reunião" }));
      for (const name of ["Registrar e continuar", "Registrar e ver acessos"])
        await user.click(screen.getByRole("button", { name }));
      expect(await notice()).toHaveFocus();
      expect(registerAccessEntry).not.toHaveBeenCalled();
    },
  );

  it("does not stay consulting after another person of the same vehicle is chosen", async () => {
    vi.mocked(searchEntrySuggestions).mockResolvedValue([
      candidate,
      {
        ...candidate,
        driverName: "Outra Pessoa Fictícia",
        hasOpenAccess: false,
        personId: 44,
      },
    ]);
    vi.mocked(listOpenAccessRecords).mockRejectedValueOnce(apiError(503));
    const { user } = renderPage();
    const search = screen.getByRole("combobox", {
      name: "Buscar por placa ou nome do condutor",
    });
    await user.type(search, "REC");
    await user.click(await screen.findByRole("option", { name: /Recorrente/ }));
    const answer = pendingLookup();
    await user.click(
      await screen.findByRole("button", { name: "Consultar de novo" }),
    );
    await user.type(search, "REC");
    await user.click(await screen.findByRole("option", { name: /Outra/ }));
    await answer([candidateRecord]);
    expect(await forgottenExitButton()).toBeInTheDocument();
    expect(screen.queryByText("Consultando…")).not.toBeInTheDocument();
  });

  it.each([
    ["closed", () => Promise.resolve([]), /A saída de REC1A23 já está/],
    [
      "still open",
      () => Promise.resolve([candidateRecord]),
      /^REC1A23 ainda consta entre os acessos em aberto/,
    ],
  ])(
    "asks about the vehicle of the dialog after the suggestion expires (%s)",
    async (_, answer, message) => {
      vi.useFakeTimers({
        shouldAdvanceTime: true,
        toFake: ["setTimeout", "clearTimeout", "Date"],
      });
      vi.mocked(searchEntrySuggestions).mockResolvedValue([
        {
          ...candidate,
          affiliation: null,
          expiresAtUtc: new Date(Date.now() + 600_000).toISOString(),
          source: "SameDayVisit" as const,
        },
      ]);
      vi.mocked(listOpenAccessRecords).mockResolvedValueOnce([candidateRecord]);
      vi.mocked(exceptionallyCloseAccessRecord).mockRejectedValue(
        apiError(500),
      );
      const { user } = renderPage();
      await chooseCandidate(user);
      await user.click(await forgottenExitButton());
      await act(() => vi.advanceTimersByTimeAsync(600_000));
      expect(plateField()).toHaveValue("");
      vi.mocked(listOpenAccessRecords).mockImplementation(answer);
      await user.click(screen.getByRole("button", { name: "Confirmar saída" }));
      expect(await screen.findByText(message)).toBeInTheDocument();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    },
  );

  const ownRecord = () => ({
    ...openRecord,
    driverName: "Condutor Novo Fictício",
    entryAtUtc: new Date().toISOString(),
    id: 77,
  });
  const ownNotice = () =>
    screen.findByRole("group", { name: /A entrada já foi registrada às/ });

  it.each([
    ["network", new AxiosError("network", "ERR_NETWORK")],
    ["server", apiError(500)],
    ["contract", new AccessRecordsContractError()],
  ])(
    "recognizes its own entry after an uncertain answer and a refusal (%s)",
    async (_, failure) => {
      vi.mocked(listOpenAccessRecords).mockResolvedValue([]);
      vi.mocked(registerAccessEntry)
        .mockRejectedValueOnce(failure)
        .mockRejectedValueOnce(openAccessConflict);
      const { user } = renderPage();
      await fillEntry(user);
      await user.click(registerButton());
      expect(await screen.findByRole("alert")).toBeInTheDocument();

      // The clock of the device is far behind the one of the server.
      vi.mocked(listOpenAccessRecords).mockResolvedValue([
        { ...ownRecord(), entryAtUtc: "2031-01-01T13:07:00.000Z" },
      ]);
      await user.click(registerButton());
      const warning = await ownNotice();
      expect(warning).toHaveAccessibleName(
        "A entrada já foi registrada às 10:07.",
      );
      await waitFor(() => expect(warning).toHaveFocus());
      expect(
        screen.queryByRole("button", { name: "Registrar a saída esquecida" }),
      ).not.toBeInTheDocument();
      await user.click(registerButton());
      expect(registerAccessEntry).toHaveBeenCalledTimes(2);

      await user.click(
        screen.getByRole("button", { name: "Ir para o próximo veículo" }),
      );
      expect(plateField()).toHaveValue("");
      expect(
        screen.getByRole("combobox", {
          name: "Buscar por placa ou nome do condutor",
        }),
      ).toHaveFocus();
      expect(exceptionallyCloseAccessRecord).not.toHaveBeenCalled();
    },
  );

  it("finds its own entry without a second submission", async () => {
    // The first consultation failed, so only driver and time are known.
    vi.mocked(listOpenAccessRecords)
      .mockRejectedValueOnce(apiError(503))
      .mockImplementation(async () => [ownRecord()]);
    vi.mocked(registerAccessEntry).mockRejectedValue(apiError(500));
    const { user } = renderPage();
    await fillEntry(user);
    await user.click(registerButton());
    expect(await ownNotice()).toBeInTheDocument();
    expect(registerAccessEntry).toHaveBeenCalledTimes(1);
  });

  it("asks to check a recent entry of someone else before closing it", async () => {
    vi.mocked(listOpenAccessRecords).mockResolvedValue([
      {
        ...openRecord,
        entryAtUtc: new Date(Date.now() - 2 * 60_000).toISOString(),
      },
    ]);
    const { user } = renderPage();
    await fillEntry(user);
    expect(await notice()).toHaveTextContent(
      "Confira o acesso antes de continuar.",
    );
    expect(
      screen.getByRole("link", { name: "Conferir acesso existente" }),
    ).toHaveClass("ui-button--primary");
    expect(await forgottenExitButton()).toHaveClass("ui-button--secondary");
  });

  it("announces the warning in a region that was already on the page", async () => {
    const { user } = renderPage();
    const regions = screen.getAllByRole("status");
    await user.type(plateField(), "DEM1234");
    await notice();
    expect(
      regions.some(
        (region) => region.isConnected && region.textContent?.includes(title),
      ),
    ).toBe(true);
  });

  it.each([
    [false, "driverName"],
    [true, "objective"],
  ])(
    "keeps the Tab order equal to the screen (wide: %s)",
    async (matches, next) => {
      vi.stubGlobal("matchMedia", () => ({
        addEventListener: vi.fn(),
        matches,
        removeEventListener: vi.fn(),
      }));
      const { user } = renderPage();
      await user.type(plateField(), "DEM1234");
      const warning = await notice();
      const following = Node.DOCUMENT_POSITION_FOLLOWING;
      expect(warning.compareDocumentPosition(driverField()) & following).toBe(
        next === "driverName" ? following : 0,
      );
      expect(
        warning.compareDocumentPosition(
          screen.getByRole("radio", { name: "Reunião" }),
        ) & following,
      ).toBe(following);
    },
  );

  it("returns to the warning when turning the device replaced the button", async () => {
    let wide = false;
    const listeners = new Set<() => void>();
    vi.stubGlobal("matchMedia", () => ({
      addEventListener: (_: string, listener: () => void) =>
        listeners.add(listener),
      get matches() {
        return wide;
      },
      removeEventListener: (_: string, listener: () => void) =>
        listeners.delete(listener),
    }));
    const { user } = renderPage();
    await user.type(plateField(), "DEM1234");
    const opener = await forgottenExitButton();
    await user.click(opener);
    act(() => {
      wide = true;
      listeners.forEach((listener) => listener());
    });
    expect(opener).not.toBeInTheDocument();
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Cancelar",
      }),
    );
    const warning = await notice();
    await waitFor(() => expect(warning).toHaveFocus());
  });

  it("keeps the cursor on a plate being corrected when a late answer arrives", async () => {
    vi.mocked(listOpenAccessRecords).mockResolvedValueOnce([openRecord]);
    const { user } = renderPage();
    await user.type(plateField(), "DEM1234");
    await user.click(await forgottenExitButton());
    vi.mocked(exceptionallyCloseAccessRecord).mockRejectedValue(apiError(500));
    vi.mocked(listOpenAccessRecords).mockRejectedValueOnce(apiError(503));
    await user.click(screen.getByRole("button", { name: "Confirmar saída" }));
    const retry = await screen.findByRole("button", {
      name: "Consultar de novo",
    });
    const answer = pendingLookup();
    await user.click(retry);
    await user.type(plateField(), "{Backspace}{Backspace}");
    await answer([]);
    await user.keyboard("56");
    expect(plateField()).toHaveFocus();
    expect(driverField()).toHaveValue("");
  });

  it("keeps a chosen person blocked and offers a new consultation when it fails", async () => {
    vi.mocked(listOpenAccessRecords)
      .mockRejectedValueOnce(apiError(503))
      .mockResolvedValue([candidateRecord]);
    const { user } = renderPage();
    await chooseCandidate(user);
    await user.click(
      await screen.findByRole("button", { name: "Consultar de novo" }),
    );
    expect(await forgottenExitButton()).toBeInTheDocument();
  });

  it("does not submit while the warning is active and moves the focus to it", async () => {
    const { user } = renderPage();
    await fillEntry(user);
    const warning = await notice();
    await user.click(registerButton());
    expect(warning).toHaveFocus();
    await user.click(
      screen.getByRole("button", { name: "Registrar e ver acessos" }),
    );
    expect(warning).toHaveFocus();
    expect(registerAccessEntry).not.toHaveBeenCalled();
  });

  it("stays silent when the consultation of a typed plate fails, and warns after the refusal", async () => {
    vi.mocked(listOpenAccessRecords).mockRejectedValueOnce(apiError(503));
    vi.mocked(registerAccessEntry).mockRejectedValueOnce(openAccessConflict);
    const { user } = renderPage();
    await fillEntry(user);
    expect(queryNotice()).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    await user.click(registerButton());
    const warning = await notice();
    await waitFor(() => expect(warning).toHaveFocus());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(registerAccessEntry).toHaveBeenCalledTimes(1);
    expect(driverField()).toHaveValue("Condutor Novo Fictício");
  });

  it("keeps the own message of a vehicle on a fleet trip", async () => {
    const message =
      "O veículo está em viagem da frota. Registre o retorno em Utilizações da frota.";
    vi.mocked(listOpenAccessRecords).mockResolvedValue([]);
    vi.mocked(registerAccessEntry).mockRejectedValue(
      apiError(409, { errors: { accessRecord: [message] } }),
    );
    const { user } = renderPage();
    await fillEntry(user);
    await user.click(registerButton());
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(queryNotice()).not.toBeInTheDocument();
  });

  it("keeps the refusal of the server when the consultation fails", async () => {
    vi.mocked(listOpenAccessRecords).mockRejectedValue(apiError(503));
    vi.mocked(registerAccessEntry).mockRejectedValue(openAccessConflict);
    const { user } = renderPage();
    await fillEntry(user);
    await user.click(registerButton());
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "já possui um acesso aberto",
    );
  });

  it.each([404, 409])(
    "says that the exit exists, without guessing who did it, after a %s",
    async (status) => {
      vi.mocked(exceptionallyCloseAccessRecord).mockRejectedValue(
        apiError(status),
      );
      const { user } = renderPage();
      await fillEntry(user);
      await notice();
      vi.mocked(listOpenAccessRecords).mockResolvedValue([]);
      await confirmExit(user);

      expect(
        await screen.findByText(
          "A saída de DEM-1234 já está registrada, por você ou por outra pessoa. Continue a entrada.",
        ),
      ).toBeInTheDocument();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      await waitFor(() => expect(registerButton()).toHaveFocus());
      await user.click(registerButton());
      expect(registerAccessEntry).toHaveBeenCalledTimes(1);
    },
  );

  it("shows the new open access when the old one changed", async () => {
    vi.mocked(exceptionallyCloseAccessRecord).mockRejectedValueOnce(
      apiError(409),
    );
    const { user } = renderPage();
    await fillEntry(user);
    await notice();
    vi.mocked(listOpenAccessRecords).mockResolvedValue([
      { ...openRecord, driverName: "Outra Pessoa Fictícia", id: 99 },
    ]);
    await confirmExit(user);
    await waitFor(() =>
      expect(queryNotice()).toHaveTextContent(/O registro deste veículo mudou/),
    );
    expect(await notice()).toHaveTextContent("Outra Pessoa Fictícia");
    await confirmExit(user);
    expect(exceptionallyCloseAccessRecord).toHaveBeenLastCalledWith(
      99,
      expect.anything(),
    );
  });

  it.each([
    ["contract", new AccessRecordsContractError()],
    ["network", new AxiosError("network", "ERR_NETWORK")],
    ["time limit", new AxiosError("timeout", "ECONNABORTED")],
    ["server", apiError(500)],
  ])(
    "consults instead of repeating a closure with an uncertain answer (%s)",
    async (_, failure) => {
      vi.mocked(exceptionallyCloseAccessRecord).mockRejectedValue(failure);
      const { user } = renderPage();
      await fillEntry(user);
      await notice();
      vi.mocked(listOpenAccessRecords)
        .mockRejectedValueOnce(apiError(503))
        .mockResolvedValue([]);
      await confirmExit(user);

      // Nothing here can repeat the closure before a new consultation.
      const retry = await screen.findByRole("button", {
        name: "Consultar de novo",
      });
      expect(
        screen.queryByRole("button", { name: "Registrar a saída esquecida" }),
      ).not.toBeInTheDocument();
      await waitFor(() => expect(retry).toHaveFocus());
      expect(queryNotice()).toHaveTextContent(
        "A saída de DEM-1234 pode ter sido registrada, mas não foi possível conferir. Confira os acessos em aberto antes de registrar a saída de novo.",
      );
      await user.click(retry);

      expect(
        await screen.findByText(/A saída deste veículo já está registrada/),
      ).toBeInTheDocument();
      expect(exceptionallyCloseAccessRecord).toHaveBeenCalledTimes(1);
    },
  );

  it("keeps what was written when the access is still open", async () => {
    vi.mocked(exceptionallyCloseAccessRecord).mockRejectedValueOnce(
      apiError(500),
    );
    const { user } = renderPage();
    await fillEntry(user);
    await user.click(await forgottenExitButton());
    const observation = screen.getByLabelText("Observação *");
    await user.clear(observation);
    await user.type(observation, "Condutor contou que saiu ontem.");
    await user.type(
      screen.getByLabelText("Hora da saída (opcional)"),
      "2026-09-10T18:30",
    );
    await user.click(screen.getByRole("button", { name: "Confirmar saída" }));

    expect(
      await screen.findByText(
        "DEM-1234 ainda consta entre os acessos em aberto. Se o veículo saiu, confirme a saída de novo.",
      ),
    ).toBeInTheDocument();
    await user.click(await forgottenExitButton());
    expect(screen.getByLabelText("Observação *")).toHaveValue(
      "Condutor contou que saiu ontem.",
    );
    expect(screen.getByLabelText("Hora da saída (opcional)")).toHaveValue(
      "2026-09-10T18:30",
    );
  });

  it("keeps the dialog open for a plain refusal", async () => {
    vi.mocked(exceptionallyCloseAccessRecord).mockRejectedValue(apiError(403));
    const { user } = renderPage();
    await fillEntry(user);
    await confirmExit(user);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "não possui permissão",
    );
    expect(screen.getByRole("alert")).toHaveFocus();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(listOpenAccessRecords).toHaveBeenCalledTimes(1);
  });

  it("ignores a late answer about another plate", async () => {
    const answerFirst = pendingLookup();
    const answerSecond = pendingLookup();
    const { user } = renderPage();
    await user.type(plateField(), "DEM1234");
    await user.clear(plateField());
    await user.type(plateField(), "ALT4B56");
    await waitFor(() => expect(listOpenAccessRecords).toHaveBeenCalledTimes(2));

    // Both vehicles are in the late answer, so only its age can discard it.
    await answerFirst([
      openRecord,
      { ...openRecord, id: 12, plate: "ALT4B56" },
    ]);
    expect(queryNotice()).not.toBeInTheDocument();
    await answerSecond([openRecord]);
    expect(queryNotice()).not.toBeInTheDocument();
  });

  it("never releases another vehicle with a late answer", async () => {
    vi.mocked(searchEntrySuggestions).mockResolvedValue([
      candidate,
      { ...candidate, personId: 44, plate: "REC4B56", vehicleId: 55 },
    ]);
    const answerFirst = pendingLookup();
    const answerSecond = pendingLookup();
    const { user } = renderPage();
    await chooseCandidate(user);
    await chooseCandidate(user, "REC4B56");
    await answerFirst([]);
    expect(await notice()).toBeInTheDocument();
    await answerSecond([{ ...openRecord, id: 12, plate: "REC4B56" }]);
    expect(await forgottenExitButton()).toBeInTheDocument();
  });

  it("does not let a late refusal cancel the consultation of another plate", async () => {
    vi.mocked(listOpenAccessRecords).mockResolvedValueOnce([]);
    let refuse!: (reason: unknown) => void;
    vi.mocked(registerAccessEntry).mockImplementation(
      () => new Promise((_, reject) => (refuse = reject)),
    );
    const { user } = renderPage();
    await fillEntry(user);
    await user.click(registerButton());
    const answerSecond = pendingLookup();
    await user.clear(plateField());
    await user.type(plateField(), "ALT4B56");
    await act(async () => refuse(openAccessConflict));
    await answerSecond([{ ...openRecord, id: 12, plate: "ALT4B56" }]);
    expect(await notice()).toBeInTheDocument();
    expect(listOpenAccessRecords).toHaveBeenCalledTimes(2);
  });

  it("discards an answer older than an exit registered elsewhere", async () => {
    const answerFirst = pendingLookup();
    const { user } = renderPage();
    await user.type(plateField(), "DEM1234");
    await waitFor(() => expect(listOpenAccessRecords).toHaveBeenCalledOnce());
    const answerSecond = pendingLookup();
    act(() => void announceClosure({}));
    await answerSecond([]);
    await answerFirst([openRecord]);
    expect(queryNotice()).not.toBeInTheDocument();
  });

  it("keeps the cursor in a field when an exit elsewhere releases the entry", async () => {
    const { user } = renderPage();
    await user.type(plateField(), "DEM1234");
    await notice();
    const answer = pendingLookup();
    act(() => void announceClosure({}));
    await user.type(driverField(), "Condutor");
    await answer([]);
    expect(queryNotice()).not.toBeInTheDocument();
    await user.keyboard(" Novo");
    expect(driverField()).toHaveValue("Condutor Novo");
  });

  it("does not offer to close its own entry when an exit elsewhere is announced", async () => {
    const answerFirst = pendingLookup();
    vi.mocked(registerAccessEntry).mockReturnValue(new Promise(() => {}));
    const { user } = renderPage();
    await fillEntry(user);
    await user.click(registerButton());
    vi.mocked(listOpenAccessRecords).mockResolvedValue([ownRecord()]);
    await act(async () => void announceClosure({}));
    expect(listOpenAccessRecords).toHaveBeenCalledOnce();
    expect(queryNotice()).not.toBeInTheDocument();
    await answerFirst([]);
    expect(queryNotice()).not.toBeInTheDocument();
  });

  it("clears the warning when the plate changes", async () => {
    const { user } = renderPage();
    await user.type(plateField(), "DEM1234");
    await notice();
    await user.type(plateField(), "{Backspace}");
    expect(queryNotice()).not.toBeInTheDocument();
  });

  const visit = { ...closedRecord, driverName: "Condutor  NOVO Fictício" };
  const history = (...items: AccessRecord[]) => ({
    items,
    page: 1,
    pageSize: 10,
    totalCount: items.length,
    totalPages: 1,
  });
  it.each([
    [
      "not there",
      [],
      history(closedRecord),
      /Espere um instante e confira em Acessos em aberto antes de/,
    ],
    [
      "gone already",
      [],
      history({ ...visit, exitAtUtc: "2026-09-10T12:06:00.000Z" }),
      /10\/09\/2026.*já tem saída. Se for esta, não registre de novo/,
    ],
    ["just arrived", [], history(visit), /pode ter acabado de ser registrada/],
    ["without history", [], apiError(503), /conferir o Histórico/],
    [
      "unknown",
      apiError(503),
      history(),
      /pode ter sido registrada, mas não foi/,
    ],
  ])(
    "tells an entry without an answer and keeps the form (%s)",
    async (_case, found, past, message) => {
      vi.mocked(listOpenAccessRecords).mockResolvedValue([]);
      vi.mocked(registerAccessEntry).mockRejectedValueOnce(
        new AxiosError("timeout", "ECONNABORTED"),
      );
      if ("items" in past)
        vi.mocked(searchAccessHistory).mockResolvedValue(past);
      else vi.mocked(searchAccessHistory).mockRejectedValue(past);
      const { user } = renderPage();
      await fillEntry(user);
      if (Array.isArray(found))
        vi.mocked(listOpenAccessRecords).mockResolvedValue(found);
      else vi.mocked(listOpenAccessRecords).mockRejectedValue(found);
      await user.click(registerButton());

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent("A entrada de DEM-1234");
      expect(alert).toHaveTextContent(message);
      expect(plateField()).toHaveValue("DEM-1234");
      expect(driverField()).toHaveValue("Condutor Novo Fictício");
      expect(registerButton()).toBeEnabled();
      expect(registerAccessEntry).toHaveBeenCalledOnce();
    },
  );

  it("does not say that it checked a plate that was changed meanwhile", async () => {
    vi.mocked(listOpenAccessRecords).mockResolvedValue([]);
    let lose!: (reason: unknown) => void;
    vi.mocked(registerAccessEntry).mockReturnValueOnce(
      new Promise((_resolve, reject) => (lose = reject)),
    );
    const { user } = renderPage();
    await fillEntry(user);
    await user.click(registerButton());
    await user.clear(plateField());
    await user.type(plateField(), "OUT1A23");
    await act(async () => lose(new AxiosError("timeout", "ECONNABORTED")));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "A entrada de DEM-1234 pode ter sido registrada. Confira em Acessos em aberto e no Histórico antes de registrar DEM-1234 de novo.",
    );
    expect(plateField()).toHaveValue("OUT1A23");
    expect(plateField()).toHaveFocus();
    expect(searchAccessHistory).not.toHaveBeenCalled();
  });

  it("forgets that it could not check once a later consultation answers", async () => {
    vi.mocked(exceptionallyCloseAccessRecord).mockRejectedValue(apiError(500));
    const { user } = renderPage();
    await fillEntry(user);
    await notice();
    vi.mocked(listOpenAccessRecords)
      .mockRejectedValueOnce(apiError(503))
      .mockResolvedValue([openRecord]);
    await confirmExit(user);
    await waitFor(() =>
      expect(queryNotice()).toHaveTextContent(/não foi possível conferir/),
    );

    // Another exit was registered on the same page, by the deadline notice.
    act(() => announceClosure({}));
    await forgottenExitButton();
    expect(queryNotice()).not.toHaveTextContent(/não foi possível conferir/);
    expect(queryNotice()).toHaveTextContent("Condutora Antiga Fictícia");
  });
});
