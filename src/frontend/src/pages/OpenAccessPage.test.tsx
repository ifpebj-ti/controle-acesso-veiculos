import { accessRecordSchema } from "../features/access-records/schemas/accessRecordSchemas";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  Link,
  MemoryRouter,
  Route,
  Routes,
  useNavigate,
} from "react-router-dom";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AccessRecord } from "../features/access-records";
import {
  type ProfileName,
  useAuthenticatedSession,
} from "../features/authentication";
import {
  closeAccessRecord,
  exceptionallyCloseAccessRecord,
  listOpenAccessRecords,
} from "../features/access-records/services/accessRecordsService";
import { describeApiError } from "../services/api-errors";
import { expectNoSeriousAccessibilityViolations } from "../test/accessibility";
import { selectFieldOption } from "../test/selectField";
import { OpenAccessPage } from "./OpenAccessPage";

vi.mock(
  "../features/access-records/services/accessRecordsService",
  async () => {
    const actual = await vi.importActual<
      typeof import("../features/access-records/services/accessRecordsService")
    >("../features/access-records/services/accessRecordsService");
    const listOpenAccessRecords = vi.fn();
    return {
      ...actual,
      closeAccessRecord: vi.fn(),
      exceptionallyCloseAccessRecord: vi.fn(),
      extendExitDeadline: vi.fn(),
      listOpenAccessRecords,
      readOpenAccess: async () => ({
        records: await listOpenAccessRecords(),
        serverTime: Date.parse(serverTime),
      }),
    };
  },
);

vi.mock("../features/authentication", async () => {
  const actual = await vi.importActual<
    typeof import("../features/authentication")
  >("../features/authentication");
  return { ...actual, useAuthenticatedSession: vi.fn() };
});

vi.mock("../services/api-errors", () => ({
  describeApiError: vi.fn(),
  getApiValidationErrors: () => ({}),
}));

const serverTime = "2026-09-11T12:30:00.000Z";

const record: AccessRecord = {
  categoryName: "Visitante",
  createdById: 1,
  driverName: "Pessoa Fictícia",
  entryAtUtc: "2026-09-11T12:00:00.000Z",
  exitAtUtc: null,
  id: 10,
  objective: "Atendimento fictício",
  observation: null,
  personId: 2,
  plate: "DEM1A23",
  status: "Aberto",
  updatedById: null,
  vehicleId: 3,
  vehicleType: "Motocicleta",
};

const secondRecord: AccessRecord = {
  ...record,
  categoryName: "Entrega",
  driverName:
    "Condutora Fictícia com Nome Longo para Validar a Quebra Segura do Conteúdo",
  id: 11,
  objective: "Entrega fictícia de materiais para atividade acadêmica",
  plate: "DMO2B34",
  vehicleId: 4,
  vehicleType: "Van",
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((promiseResolve, promiseReject) => {
    resolve = promiseResolve;
    reject = promiseReject;
  });
  return { promise, reject, resolve };
}

function mockProfile(profileName: ProfileName) {
  vi.mocked(useAuthenticatedSession).mockReturnValue({
    completePasswordChange: vi.fn(),
    expiresAtUtc: "2030-06-10T22:00:00Z",
    login: vi.fn(),
    logout: vi.fn(),
    restoreExternalSession: vi.fn(),
    sessionEndReason: null,
    status: "authenticated",
    user: {
      email: "operador.ficticio@example.test",
      id: 1,
      profileName,
      requiresPasswordChange: false,
    },
  });
}

function renderPage(
  profileName: ProfileName = "Porteiro",
  state?: { notice?: string; plate?: string },
) {
  mockProfile(profileName);
  return render(
    <StrictMode>
      <MemoryRouter initialEntries={[{ pathname: "/acessos/abertos", state }]}>
        <OpenAccessPage />
      </MemoryRouter>
    </StrictMode>,
  );
}

function mobileList() {
  return screen.getByTestId("open-access-cards");
}

function exitButton(accessRecord = record) {
  return within(mobileList()).getByRole("button", {
    name: `Registrar saída de ${accessRecord.plate}, condutor ${accessRecord.driverName}`,
  });
}

function exceptionalButton(accessRecord = record) {
  return within(mobileList()).getByRole("button", {
    name: `Já saiu e ninguém registrou: ${accessRecord.plate}, condutor ${accessRecord.driverName}`,
  });
}

describe("OpenAccessPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(describeApiError).mockReturnValue({
      kind: "network",
      message: "Falha de rede fictícia.",
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the notice of an entry once and keeps the search", async () => {
    vi.mocked(listOpenAccessRecords).mockResolvedValue([record, secondRecord]);
    mockProfile("Porteiro");
    const notice = `Entrada do veículo ${record.plate} registrada com sucesso.`;
    function OtherScreen() {
      const navigate = useNavigate();
      return <button onClick={() => navigate(-1)}>Voltar</button>;
    }
    render(
      <StrictMode>
        <MemoryRouter
          initialEntries={[
            {
              pathname: "/acessos/abertos",
              state: { notice, passage: {}, plate: record.plate },
            },
          ]}
        >
          <Link to="/outra">Outra tela</Link>
          <Routes>
            <Route element={<OpenAccessPage />} path="/acessos/abertos" />
            <Route element={<OtherScreen />} path="/outra" />
          </Routes>
        </MemoryRouter>
      </StrictMode>,
    );
    const user = userEvent.setup();

    await screen.findByTestId("open-access-cards");
    expect(screen.getByText(notice)).toBeInTheDocument();
    await user.click(screen.getByRole("searchbox"));
    expect(screen.getByRole("searchbox")).toHaveFocus();

    await user.click(screen.getByRole("link", { name: "Outra tela" }));
    await user.click(screen.getByRole("button", { name: "Voltar" }));

    await screen.findByTestId("open-access-cards");
    expect(screen.queryByText(notice)).not.toBeInTheDocument();
    expect(screen.getByRole("searchbox")).toHaveValue(record.plate);
  });

  it("does not bring the entry notice back after an exit is started", async () => {
    vi.mocked(listOpenAccessRecords).mockResolvedValue([record]);
    renderPage("Porteiro", { notice: "Entrada fictícia registrada." });
    const user = userEvent.setup();

    await screen.findByTestId("open-access-cards");
    expect(
      screen.getByText("Entrada fictícia registrada."),
    ).toBeInTheDocument();
    await user.click(exitButton());

    expect(
      screen.queryByText("Entrada fictícia registrada."),
    ).not.toBeInTheDocument();
  });

  it("opens on the vehicle chosen in the overview", async () => {
    vi.mocked(listOpenAccessRecords).mockResolvedValue([record, secondRecord]);
    renderPage("Porteiro", { plate: secondRecord.plate });

    await screen.findByTestId("open-access-cards");
    expect(screen.getByRole("searchbox")).toHaveValue(secondRecord.plate);
    expect(exitButton(secondRecord)).toBeEnabled();
    expect(within(mobileList()).queryByText(record.driverName)).toBeNull();
  });

  it.each([
    ["Pendente", "Aguardando conferência do papel"],
    ["Conferida", "Papel conferido"],
    ["Recusada", "Conferência do papel recusada"],
    ["NovoEstado", "Situação da conferência indisponível"],
  ])(
    "shows paper review state %s without blocking normal exit",
    async (status, label) => {
      const paperRecord = accessRecordSchema.parse({
        ...record,
        paperReviewStatus: status,
      });
      const ordinaryRecord = accessRecordSchema.parse({
        ...secondRecord,
        paperReviewStatus: null,
      });
      vi.mocked(listOpenAccessRecords).mockResolvedValue([
        paperRecord,
        ordinaryRecord,
      ]);

      renderPage();

      const table = await screen.findByTestId("open-access-table");
      expect(within(table).getAllByText(label)).toHaveLength(1);
      expect(within(mobileList()).getAllByText(label)).toHaveLength(1);
      expect(exitButton(paperRecord)).toBeEnabled();
      expect(exitButton(ordinaryRecord)).toBeEnabled();
    },
  );

  it("renders compact desktop rows and mobile cards with the operational fields", async () => {
    vi.mocked(listOpenAccessRecords).mockResolvedValue([record, secondRecord]);

    renderPage();

    const table = await screen.findByTestId("open-access-table");
    const cards = screen.getByTestId("open-access-cards");
    expect(cards).toHaveClass("md:grid-cols-2", "2xl:hidden");
    expect(table).toHaveClass("2xl:block");
    expect(
      within(table).getByRole("columnheader", { name: "Placa" }),
    ).toBeInTheDocument();
    expect(
      within(table).getByRole("columnheader", { name: "Tipo" }),
    ).toBeInTheDocument();
    expect(
      within(table).getByRole("columnheader", { name: "Tempo transcorrido" }),
    ).toBeInTheDocument();
    expect(within(table).getByText("Pessoa Fictícia")).toBeInTheDocument();
    expect(within(table).getByText("Motocicleta")).toBeInTheDocument();
    expect(
      table.querySelector(
        '.open-access-vehicle-icon[data-vehicle-kind="motorcycle"]',
      ),
    ).toBeInTheDocument();
    expect(
      table.querySelector('.open-access-vehicle-icon[data-vehicle-kind="van"]'),
    ).toBeInTheDocument();
    expect(
      within(cards).getByText(secondRecord.driverName),
    ).toBeInTheDocument();
    expect(screen.getByText("2 em aberto")).toBeInTheDocument();
    expect(screen.getByText(/Última atualização:/)).toBeInTheDocument();
    expect(
      screen.queryByText(/atrasad|irregular|vencid|fora do prazo/i),
    ).not.toBeInTheDocument();
  });

  it("uses a distinct icon for each supported vehicle type returned by the API", async () => {
    const vehicleTypes = [
      ["Automóvel", "car"],
      ["Motocicleta", "motorcycle"],
      ["Caminhonete", "pickup"],
      ["Van", "van"],
      ["Ônibus", "bus"],
      ["Caminhão", "truck"],
      ["Veículo de emergência", "emergency"],
      ["Outro", "unknown"],
    ] as const;

    vi.mocked(listOpenAccessRecords).mockResolvedValue(
      vehicleTypes.map(([vehicleType], index) => ({
        ...record,
        id: index + 20,
        plate: `TST${index}A00`,
        vehicleId: index + 20,
        vehicleType,
      })),
    );

    renderPage();

    const table = await screen.findByTestId("open-access-table");
    for (const [, kind] of vehicleTypes) {
      expect(
        table.querySelector(
          `.open-access-vehicle-icon[data-vehicle-kind="${kind}"]`,
        ),
      ).toBeInTheDocument();
    }
  });

  it("filters the successful result locally without another request", async () => {
    vi.mocked(listOpenAccessRecords).mockResolvedValue([record, secondRecord]);
    const user = userEvent.setup();
    renderPage();

    await screen.findByText("2 em aberto");
    await user.type(screen.getByLabelText("Buscar acesso aberto"), "DMO-2");

    expect(within(mobileList()).queryByText("DEM1A23")).not.toBeInTheDocument();
    expect(within(mobileList()).getByText("DMO2B34")).toBeInTheDocument();
    expect(screen.getByText("2 em aberto · 1 exibido(s)")).toBeInTheDocument();
    expect(listOpenAccessRecords).toHaveBeenCalledTimes(1);
  });

  it("combines clickable category options with the existing local search", async () => {
    vi.mocked(listOpenAccessRecords).mockResolvedValue([record, secondRecord]);
    const user = userEvent.setup();
    renderPage();

    await screen.findByText("2 em aberto");
    const allOption = screen.getByRole("button", { name: "Todos" });
    const visitorOption = screen.getByRole("button", { name: "Visitante" });
    const deliveryOption = screen.getByRole("button", { name: "Entrega" });
    const search = screen.getByLabelText("Buscar acesso aberto");

    expect(allOption).toHaveAttribute("aria-pressed", "true");
    expect(visitorOption).toHaveAttribute("aria-pressed", "false");
    expect(
      screen.queryByRole("button", { name: "Prestador de serviço" }),
    ).not.toBeInTheDocument();

    deliveryOption.focus();
    await user.keyboard("{Enter}");
    expect(deliveryOption).toHaveAttribute("aria-pressed", "true");
    expect(within(mobileList()).queryByText("DEM1A23")).not.toBeInTheDocument();
    expect(within(mobileList()).getByText("DMO2B34")).toBeInTheDocument();

    await user.type(search, "Pessoa");
    expect(
      screen.getByText("Nenhum acesso aberto encontrado"),
    ).toBeInTheDocument();
    expect(screen.getByText("2 em aberto · 0 exibido(s)")).toBeInTheDocument();

    await user.clear(search);
    expect(deliveryOption).toHaveAttribute("aria-pressed", "true");
    expect(within(mobileList()).getByText("DMO2B34")).toBeInTheDocument();

    await user.type(search, "DEM1");
    allOption.focus();
    await user.keyboard(" ");
    expect(search).toHaveValue("DEM1");
    expect(allOption).toHaveAttribute("aria-pressed", "true");
    expect(within(mobileList()).getByText("DEM1A23")).toBeInTheDocument();
    expect(within(mobileList()).queryByText("DMO2B34")).not.toBeInTheDocument();
    expect(listOpenAccessRecords).toHaveBeenCalledTimes(1);
  });

  it("offers the same category filter through the compact mobile selector", async () => {
    vi.mocked(listOpenAccessRecords).mockResolvedValue([record, secondRecord]);
    const user = userEvent.setup();
    renderPage();

    await screen.findByText("2 em aberto");
    const categorySelect = screen.getByLabelText("Categoria");

    expect(categorySelect).toHaveTextContent("Todas as categorias");

    await selectFieldOption(user, categorySelect, "Entrega");
    expect(categorySelect).toHaveTextContent("Entrega");
    expect(within(mobileList()).queryByText("DEM1A23")).not.toBeInTheDocument();
    expect(within(mobileList()).getByText("DMO2B34")).toBeInTheDocument();
    expect(screen.getByText("2 em aberto · 1 exibido(s)")).toBeInTheDocument();

    await selectFieldOption(user, categorySelect, "");
    expect(categorySelect).toHaveTextContent("Todas as categorias");
    expect(within(mobileList()).getByText("DEM1A23")).toBeInTheDocument();
    expect(within(mobileList()).getByText("DMO2B34")).toBeInTheDocument();
    expect(listOpenAccessRecords).toHaveBeenCalledTimes(1);
  });

  it("returns to all categories when a refresh removes the selected option", async () => {
    vi.mocked(listOpenAccessRecords)
      .mockResolvedValueOnce([record, secondRecord])
      .mockResolvedValueOnce([record]);
    const user = userEvent.setup();
    renderPage();

    await screen.findByText("2 em aberto");
    await user.click(screen.getByRole("button", { name: "Entrega" }));
    await user.click(screen.getByRole("button", { name: "Atualizar lista" }));

    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Entrega" }),
      ).not.toBeInTheDocument(),
    );
    expect(screen.getByRole("button", { name: "Todos" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(within(mobileList()).getByText("DEM1A23")).toBeInTheDocument();
    expect(screen.getByText("1 em aberto")).toBeInTheDocument();
  });

  it("keeps previous records visible while a manual refresh succeeds", async () => {
    const refresh = deferred<AccessRecord[]>();
    vi.mocked(listOpenAccessRecords)
      .mockResolvedValueOnce([record])
      .mockReturnValueOnce(refresh.promise);
    const user = userEvent.setup();
    renderPage();

    await screen.findByText("1 em aberto");
    await user.click(screen.getByRole("button", { name: "Atualizar lista" }));

    expect(
      screen.getByText(/dados anteriores continuam disponíveis/i),
    ).toBeInTheDocument();
    expect(within(mobileList()).getByText("DEM1A23")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Atualizando…" })).toBeDisabled();

    refresh.resolve([secondRecord]);
    expect(
      await within(mobileList()).findByText("DMO2B34"),
    ).toBeInTheDocument();
    expect(within(mobileList()).queryByText("DEM1A23")).not.toBeInTheDocument();
  });

  it("keeps the last successful result and count when refresh fails, then retries", async () => {
    vi.mocked(listOpenAccessRecords)
      .mockResolvedValueOnce([record])
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce([record, secondRecord]);
    const user = userEvent.setup();
    renderPage();

    await screen.findByText("1 em aberto");
    await user.click(screen.getByRole("button", { name: "Atualizar lista" }));

    expect(
      await screen.findByText(/dados exibidos podem estar desatualizados/i),
    ).toBeInTheDocument();
    expect(within(mobileList()).getByText("DEM1A23")).toBeInTheDocument();
    expect(screen.getByText("1 em aberto")).toBeInTheDocument();
    expect(
      screen.queryByText("Nenhum acesso aberto encontrado"),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(await screen.findByText("2 em aberto")).toBeInTheDocument();
    expect(listOpenAccessRecords).toHaveBeenCalledTimes(3);
  });

  it("shows an empty state only after a successful empty response", async () => {
    vi.mocked(listOpenAccessRecords).mockResolvedValue([]);
    renderPage();

    expect(
      await screen.findByText("Nenhum acesso aberto encontrado"),
    ).toBeInTheDocument();
    expect(screen.getByText("0 em aberto")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows an initial query failure without a false empty result", async () => {
    vi.mocked(listOpenAccessRecords)
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce([]);
    const user = userEvent.setup();
    renderPage();

    expect(
      await screen.findByText("Falha de rede fictícia."),
    ).toBeInTheDocument();
    expect(screen.queryByText("0 em aberto")).not.toBeInTheDocument();
    expect(
      screen.queryByText("Nenhum acesso aberto encontrado"),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(
      await screen.findByText("Nenhum acesso aberto encontrado"),
    ).toBeInTheDocument();
  });

  it("identifies plate and driver in the dialog and restores focus after cancel", async () => {
    vi.mocked(listOpenAccessRecords).mockResolvedValue([record]);
    const user = userEvent.setup();
    renderPage();

    const trigger = await waitFor(() => exitButton());
    await user.click(trigger);
    const dialog = screen.getByRole("dialog", { name: "Registrar saída?" });
    expect(dialog).toHaveTextContent("DEM1A23");
    expect(dialog).toHaveTextContent("Pessoa Fictícia");
    expect(
      within(dialog).getByRole("button", { name: "Cancelar" }),
    ).toHaveFocus();

    await user.keyboard("{Shift>}{Tab}{/Shift}");
    expect(
      within(dialog).getByRole("button", { name: "Confirmar saída" }),
    ).toHaveFocus();
    await user.tab();
    expect(
      within(dialog).getByRole("button", { name: "Cancelar" }),
    ).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(closeAccessRecord).not.toHaveBeenCalled();
  });

  it.each(["Porteiro", "Vigilante"] as const)(
    "offers exceptional closure to profile %s while preserving normal exit",
    async (profileName) => {
      vi.mocked(listOpenAccessRecords).mockResolvedValue([record]);
      renderPage(profileName);

      await screen.findByText("1 em aberto");
      expect(
        screen.getByRole("link", { name: "Registrar entrada" }),
      ).toBeVisible();
      expect(exitButton()).toBeInTheDocument();
      expect(exceptionalButton()).toBeInTheDocument();
    },
  );

  it("shows the open accesses to Administrador without any registration", async () => {
    vi.mocked(listOpenAccessRecords).mockResolvedValue(
      Array.from({ length: 13 }, (_, index) => ({ ...record, id: index + 1 })),
    );
    const user = userEvent.setup();
    const { container } = renderPage("Administrador");

    await screen.findByText("13 em aberto");
    expect(
      screen.queryByRole("link", { name: "Registrar entrada" }),
    ).toBeNull();
    expect(
      screen.queryByRole("button", { name: /Registrar|Já saiu/ }),
    ).toBeNull();
    expect(screen.queryByRole("columnheader", { name: "Ações" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Mostrar mais 1" }));
    expect(document.activeElement).toHaveAttribute("data-exit", "13");
    await expectNoSeriousAccessibilityViolations(container);
  });

  it("keeps open accesses and exit actions for Transportation without offering a new entry", async () => {
    vi.mocked(listOpenAccessRecords).mockResolvedValue([record]);
    renderPage("SetorTransporte");

    await screen.findByText("1 em aberto");
    expect(
      screen.queryByRole("link", { name: "Registrar entrada" }),
    ).toBeNull();
    expect(exitButton()).toBeInTheDocument();
    expect(
      within(mobileList()).queryByRole("button", {
        name: /Já saiu e ninguém registrou/,
      }),
    ).toBeInTheDocument();
  });

  it("applies the canonical exceptional response before list revalidation", async () => {
    const mutation = deferred<AccessRecord>();
    const revalidation = deferred<AccessRecord[]>();
    vi.mocked(listOpenAccessRecords)
      .mockResolvedValueOnce([record])
      .mockReturnValueOnce(revalidation.promise);
    vi.mocked(exceptionallyCloseAccessRecord).mockReturnValue(mutation.promise);
    const user = userEvent.setup();
    renderPage();

    await user.click(await waitFor(() => exceptionalButton()));
    await selectFieldOption(
      user,
      screen.getByLabelText("Motivo *"),
      "RegistroDeSaidaOmitido",
    );
    await user.type(
      screen.getByLabelText("Observação *"),
      "Saída confirmada posteriormente.",
    );
    await user.dblClick(
      screen.getByRole("button", {
        name: "Confirmar saída",
      }),
    );

    expect(exceptionallyCloseAccessRecord).toHaveBeenCalledTimes(1);
    expect(exceptionallyCloseAccessRecord).toHaveBeenCalledWith(10, {
      observation: "Saída confirmada posteriormente.",
      observedExitAtUtc: null,
      reason: "RegistroDeSaidaOmitido",
    });

    mutation.resolve({
      ...record,
      closureType: "Excepcional",
      exceptionalClosureObservation: "Saída confirmada posteriormente.",
      exceptionalClosureReason: "RegistroDeSaidaOmitido",
      regularizedAtUtc: "2026-09-11T15:10:00.000Z",
      status: "Encerrado",
      updatedById: 5,
    });

    const exceptionalFeedback = (
      await screen.findByText(
        "Saída do veículo DEM1A23 registrada com sucesso.",
      )
    ).closest('[role="status"]');
    expect(exceptionalFeedback).toHaveClass(
      "fixed",
      "inset-x-4",
      "md:left-auto",
      "md:max-w-xl",
    );
    expect(exceptionalFeedback).toHaveAttribute("aria-live", "polite");
    await waitFor(() => expect(exceptionalFeedback).toHaveFocus());
    expect(screen.queryByText("DEM1A23")).not.toBeInTheDocument();
    expect(listOpenAccessRecords).toHaveBeenCalledTimes(2);
    expect(
      screen.getByText(/dados anteriores continuam disponíveis/i),
    ).toBeInTheDocument();

    revalidation.resolve([]);
    await waitFor(() =>
      expect(
        screen.queryByText(/dados anteriores continuam disponíveis/i),
      ).not.toBeInTheDocument(),
    );
  });

  it("executes one exit mutation, uses its canonical response and revalidates", async () => {
    const mutation = deferred<AccessRecord>();
    vi.mocked(listOpenAccessRecords)
      .mockResolvedValueOnce([record])
      .mockResolvedValueOnce([]);
    vi.mocked(closeAccessRecord).mockReturnValue(mutation.promise);
    const user = userEvent.setup();
    renderPage();

    await user.click(await waitFor(() => exitButton()));
    const confirm = screen.getByRole("button", { name: "Confirmar saída" });
    await user.dblClick(confirm);

    expect(closeAccessRecord).toHaveBeenCalledTimes(1);
    expect(closeAccessRecord).toHaveBeenCalledWith(10);
    expect(
      screen.getByRole("button", { name: "Registrando saída…" }),
    ).toBeDisabled();

    mutation.resolve({
      ...record,
      exitAtUtc: "2026-09-11T15:00:00.000Z",
      plate: "DEM1A23",
      status: "Encerrado",
      updatedById: 5,
    });

    const normalFeedback = (
      await screen.findByText(
        "Saída do veículo DEM1A23 registrada com sucesso.",
      )
    ).closest('[role="status"]');
    expect(normalFeedback).toHaveClass(
      "fixed",
      "inset-x-4",
      "md:left-auto",
      "md:max-w-xl",
    );
    expect(normalFeedback).toHaveAttribute("aria-live", "polite");
    await waitFor(() => expect(listOpenAccessRecords).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(normalFeedback).toHaveFocus());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByTestId("gate-scene")).toBeInTheDocument();
  });

  it("keeps the dialog open for a conflict and does not retry the mutation", async () => {
    vi.mocked(listOpenAccessRecords).mockResolvedValue([record]);
    vi.mocked(closeAccessRecord).mockRejectedValue(new Error("conflict"));
    vi.mocked(describeApiError).mockReturnValue({
      kind: "conflict",
      message: "O acesso fictício já foi encerrado.",
      status: 409,
    });
    const user = userEvent.setup();
    renderPage();

    await user.click(await waitFor(() => exitButton()));
    await user.click(screen.getByRole("button", { name: "Confirmar saída" }));

    expect(
      await screen.findByText("O acesso fictício já foi encerrado."),
    ).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(within(mobileList()).getByText("DEM1A23")).toBeInTheDocument();
    expect(closeAccessRecord).toHaveBeenCalledTimes(1);
  });

  it("keeps the record and dialog available after an exit network failure", async () => {
    vi.mocked(listOpenAccessRecords).mockResolvedValue([record]);
    vi.mocked(closeAccessRecord).mockRejectedValue(new Error("network"));
    const user = userEvent.setup();
    renderPage();

    await user.click(await waitFor(() => exitButton()));
    await user.click(screen.getByRole("button", { name: "Confirmar saída" }));

    const failure = await screen.findByText(
      /DEM1A23 ainda consta entre os acessos em aberto/,
    );
    expect(failure.closest('[role="alert"]')).toHaveAttribute(
      "aria-live",
      "assertive",
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(within(mobileList()).getByText("DEM1A23")).toBeInTheDocument();
    expect(closeAccessRecord).toHaveBeenCalledTimes(1);
    expect(listOpenAccessRecords).toHaveBeenCalledTimes(2);
    expect(failure.closest('[role="alert"]')).toHaveFocus();
  });

  it.each([
    ["the answer was lost", { kind: "network", message: "Falha fictícia." }],
    ["others were faster", { kind: "conflict", message: "x", status: 409 }],
  ] as const)(
    "closes the dialog and says that the exit exists when %s",
    async (_, description) => {
      vi.mocked(listOpenAccessRecords).mockResolvedValue([record]);
      vi.mocked(closeAccessRecord).mockRejectedValue(new Error("fixture"));
      vi.mocked(describeApiError).mockReturnValue(description);
      const user = userEvent.setup();
      renderPage();
      await user.click(await waitFor(() => exitButton()));
      vi.mocked(listOpenAccessRecords).mockResolvedValue([]);
      await user.click(screen.getByRole("button", { name: "Confirmar saída" }));

      const notice = await screen.findByText(
        "A saída de DEM1A23 já está registrada, por você ou por outra pessoa.",
      );
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(screen.getByText("0 em aberto")).toBeInTheDocument();
      await waitFor(() =>
        expect(notice.closest('[role="status"]')).toHaveFocus(),
      );
      expect(closeAccessRecord).toHaveBeenCalledTimes(1);
    },
  );

  it("checks a forgotten exit without an answer and keeps what was typed", async () => {
    vi.mocked(listOpenAccessRecords).mockResolvedValue([record]);
    vi.mocked(exceptionallyCloseAccessRecord).mockRejectedValue(
      new Error("network"),
    );
    const user = userEvent.setup();
    renderPage();
    await user.click(await waitFor(() => exceptionalButton()));
    await selectFieldOption(
      user,
      screen.getByLabelText("Motivo *"),
      "RegistroDeSaidaOmitido",
    );
    const observation = screen.getByLabelText("Observação *");
    await user.type(observation, "Saída fictícia conferida depois.");
    const confirm = screen.getByRole("button", { name: "Confirmar saída" });

    await user.click(confirm);
    expect(
      await screen.findByText(/ainda consta entre os acessos em aberto/),
    ).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveFocus();
    expect(observation).toHaveValue("Saída fictícia conferida depois.");

    vi.mocked(listOpenAccessRecords).mockResolvedValue([]);
    await user.click(confirm);
    expect(
      await screen.findByText(/A saída de DEM1A23 já está registrada/),
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(exceptionallyCloseAccessRecord).toHaveBeenCalledTimes(2);
  });

  it("explains a successful exit followed by a failed list revalidation", async () => {
    vi.mocked(listOpenAccessRecords)
      .mockResolvedValueOnce([record])
      .mockRejectedValueOnce(new Error("network"));
    vi.mocked(closeAccessRecord).mockResolvedValue({
      ...record,
      exitAtUtc: "2026-09-11T15:00:00.000Z",
      status: "Encerrado",
      updatedById: 5,
    });
    const user = userEvent.setup();
    renderPage();

    await user.click(await waitFor(() => exitButton()));
    await user.click(screen.getByRole("button", { name: "Confirmar saída" }));

    expect(
      await screen.findByText(/A saída de DEM1A23 foi registrada/),
    ).toBeInTheDocument();
    expect(screen.getByText(/sem repetir a saída/i)).toBeInTheDocument();
    expect(closeAccessRecord).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("DEM1A23")).not.toBeInTheDocument();
  });

  it("renders the explicit access denied state for a 403 response", async () => {
    vi.mocked(listOpenAccessRecords).mockRejectedValue(new Error("forbidden"));
    vi.mocked(describeApiError).mockReturnValue({
      kind: "access-denied",
      message: "Perfil fictício sem permissão.",
      status: 403,
    });
    renderPage();

    expect(
      await screen.findByRole("heading", { name: "Acesso negado" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Perfil fictício sem permissão."),
    ).toBeInTheDocument();
  });

  it("updates elapsed information without another request for profiles outside gatehouse monitoring", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-11T12:30:00.000Z"));
    vi.mocked(listOpenAccessRecords).mockResolvedValue([record]);
    renderPage("Administrador");

    await act(async () => Promise.resolve());
    expect(within(mobileList()).getByText("30 min")).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30 * 60_000);
    });
    expect(within(mobileList()).getByText("1 h 00 min")).toBeInTheDocument();
    expect(listOpenAccessRecords).toHaveBeenCalledTimes(1);
  });

  describe("exit deadlines", () => {
    const withDeadline = (id: number, plate: string, minutes: number) => ({
      ...record,
      exitDeadlineAtUtc: new Date(
        Date.parse(serverTime) + minutes * 60_000,
      ).toISOString(),
      id,
      plate,
    });
    const listedPlates = () =>
      [...mobileList().querySelectorAll(".vehicle-plate")].map(
        (plate) => plate.textContent,
      );

    it("puts the oldest overdue vehicle first and keeps the other ones in order", async () => {
      vi.mocked(listOpenAccessRecords).mockResolvedValue([
        record,
        withDeadline(21, "SOO1A23", 5),
        withDeadline(22, "OUT1A23", -3),
        secondRecord,
        withDeadline(23, "OLD1A23", -9),
      ]);
      const user = userEvent.setup();
      const { container } = renderPage();

      await screen.findByText("5 em aberto");
      expect(listedPlates()).toEqual([
        "OLD1A23",
        "OUT1A23",
        "DEM1A23",
        "SOO1A23",
        "DMO2B34",
      ]);
      expect(
        within(mobileList()).getByText("Prazo passou há 9 min"),
      ).toBeInTheDocument();
      expect(
        within(mobileList()).getByText("Prazo termina em 5 min"),
      ).toBeInTheDocument();
      expect(
        screen.getByText("2 veículos passaram do prazo"),
      ).toBeInTheDocument();
      await expectNoSeriousAccessibilityViolations(container);

      await user.type(screen.getByLabelText("Buscar acesso aberto"), "1A23");
      expect(listedPlates()).toEqual([
        "OLD1A23",
        "OUT1A23",
        "DEM1A23",
        "SOO1A23",
      ]);
    });

    it("keeps an overdue vehicle within the first of a hundred", async () => {
      vi.mocked(listOpenAccessRecords).mockResolvedValue([
        ...Array.from({ length: 99 }, (_, index) => ({
          ...record,
          id: 100 + index,
        })),
        withDeadline(50, "OLD1A23", -1),
      ]);
      renderPage();
      await screen.findByText("100 em aberto");
      expect(listedPlates()).toHaveLength(12);
      expect(listedPlates()[0]).toBe("OLD1A23");
    });

    it.each(["SetorTransporte", "Administrador"] as const)(
      "keeps the deadline running for %s without the notice or a new request",
      async (profileName) => {
        vi.useFakeTimers();
        // Years away from the server, as a device with a wrong clock.
        vi.setSystemTime(new Date("2020-01-01T00:00:00.000Z"));
        vi.mocked(listOpenAccessRecords).mockResolvedValue([
          withDeadline(21, "SOO1A23", 2),
        ]);
        renderPage(profileName);
        await act(async () => vi.advanceTimersByTimeAsync(0));
        expect(
          within(mobileList()).getByText("Prazo termina em 2 min"),
        ).toBeInTheDocument();

        await act(async () => vi.advanceTimersByTimeAsync(5 * 60_000));
        expect(
          within(mobileList()).getByText("Prazo passou há 3 min"),
        ).toBeInTheDocument();
        expect(screen.queryByText(/passou do prazo/)).not.toBeInTheDocument();
        expect(listOpenAccessRecords).toHaveBeenCalledTimes(1);
      },
    );

    it("registers the exit from the notice with the confirmation of the list", async () => {
      vi.mocked(listOpenAccessRecords)
        .mockResolvedValueOnce([withDeadline(23, "OLD1A23", -9)])
        .mockResolvedValue([]);
      vi.mocked(closeAccessRecord).mockResolvedValue({
        ...withDeadline(23, "OLD1A23", -9),
        status: "Encerrado",
      });
      const user = userEvent.setup();
      renderPage();
      const notice = (
        await screen.findByText("1 veículo passou do prazo")
      ).closest<HTMLElement>("[tabindex]")!;
      await user.click(
        within(notice).getByRole("button", { name: /Registrar saída/ }),
      );
      await user.click(screen.getByRole("button", { name: "Confirmar saída" }));
      expect(
        await screen.findByText(
          "Saída do veículo OLD1A23 registrada com sucesso.",
        ),
      ).toBeInTheDocument();
      expect(closeAccessRecord).toHaveBeenCalledExactlyOnceWith(23);
      expect(screen.queryByText(/passou do prazo/)).not.toBeInTheDocument();
    });
  });

  it("has no serious accessibility violations in the list and confirmation dialog", async () => {
    vi.mocked(listOpenAccessRecords).mockResolvedValue([record, secondRecord]);
    const user = userEvent.setup();
    const { container } = renderPage();

    await screen.findByText("2 em aberto");
    await expectNoSeriousAccessibilityViolations(container);
    await user.click(exitButton());
    await expectNoSeriousAccessibilityViolations(container);
  });
});
