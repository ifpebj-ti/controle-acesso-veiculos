import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  type AdministrativeReportPage,
  type InstitutionalFleetReportItem,
  ReportExportReauthenticationError,
  type VehicleMovementReportItem,
  exportVehicleMovementReport,
  getReportExportConfirmation,
  searchInstitutionalFleetReport,
  searchVehicleMovementReport,
} from "../features/administrative-reports";
import { useAuthenticatedSession } from "../features/authentication";
import { describeApiError } from "../services/api-errors";
import { expectNoSeriousAccessibilityViolations } from "../test/accessibility";
import { selectFieldOption } from "../test/selectField";
import { ReportsPage } from "./ReportsPage";

vi.mock("../features/authentication", () => ({
  useAuthenticatedSession: vi.fn(),
}));
vi.mock(
  "../features/administrative-reports/services/administrativeReportsService",
  async (importOriginal) => {
    const original =
      await importOriginal<
        typeof import("../features/administrative-reports/services/administrativeReportsService")
      >();
    return {
      ...original,
      exportInstitutionalFleetReport: vi.fn(),
      exportVehicleMovementReport: vi.fn(),
      searchInstitutionalFleetReport: vi.fn(),
      searchVehicleMovementReport: vi.fn(),
      getReportExportConfirmation: vi.fn(),
    };
  },
);
vi.mock("../services/api-errors", () => ({ describeApiError: vi.fn() }));

const movementPage: AdministrativeReportPage<VehicleMovementReportItem> = {
  items: [
    {
      id: 1,
      entryAtUtc: "2026-10-10T12:00:00Z",
      exitAtUtc: null,
      driverName: "Pessoa Fictícia",
      vehicleType: "Automóvel",
      plate: null,
      vehicleIdentification: "INTERNO-01",
      categoryName: "Visitante",
      objective: "Atendimento",
      status: "Aberto",
      closureType: null,
      eventName: null,
      entryRecordedBy: {
        userId: 2,
        name: "Porteiro Fictício",
        profile: "Porteiro",
      },
      exitRecordedBy: null,
    },
  ],
  page: 1,
  pageSize: 25,
  totalCount: 1,
  totalPages: 1,
  from: "2026-10-01",
  to: "2026-10-15",
  timeZoneId: "America/Recife",
};

function administrator() {
  vi.mocked(useAuthenticatedSession).mockReturnValue({
    user: {
      id: 1,
      email: "admin.local@example.test",
      profileName: "Administrador",
      requiresPasswordChange: false,
    },
  } as ReturnType<typeof useAuthenticatedSession>);
}

function renderPage() {
  return render(
    <MemoryRouter>
      <ReportsPage />
    </MemoryRouter>,
  );
}

describe("ReportsPage", () => {
  it.each(["Aluno", "Terceirizado", "Federal"])(
    "renders the real %s category with its presentation label",
    async (categoryName) => {
      vi.mocked(searchVehicleMovementReport).mockResolvedValue({
        ...movementPage,
        items: movementPage.items.map((item) => ({ ...item, categoryName })),
      });
      renderPage();
      expect(
        (
          await screen.findAllByText(
            categoryName === "Federal" ? "Servidor federal" : categoryName,
          )
        ).length,
      ).toBeGreaterThan(0);
    },
  );
  beforeEach(() => {
    vi.clearAllMocks();
    administrator();
    vi.mocked(getReportExportConfirmation).mockResolvedValue({
      method: "password",
      status: "none",
      expiresAtUtc: null,
      request: null,
    });
    vi.mocked(searchVehicleMovementReport).mockResolvedValue(movementPage);
    vi.mocked(searchInstitutionalFleetReport).mockResolvedValue({
      ...movementPage,
      items: [],
      totalCount: 0,
      totalPages: 0,
    });
    vi.mocked(describeApiError).mockReturnValue({
      kind: "network",
      message: "Relatório indisponível.",
    });
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: vi.fn(() => "blob:report"),
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      value: vi.fn(),
    });
  });

  it("shows real authorship and keeps internal identification distinct from plate", async () => {
    const { container } = renderPage();

    expect(
      (await screen.findAllByText("Pessoa Fictícia")).length,
    ).toBeGreaterThan(0);
    expect(screen.getAllByText("Não informada").length).toBeGreaterThan(0);
    expect(screen.getAllByText("INTERNO-01").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Porteiro Fictício/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Fuso: America\/Recife/)).toBeInTheDocument();
    await expectNoSeriousAccessibilityViolations(container);
  });

  it("blocks non-administrators before consulting the API", () => {
    vi.mocked(useAuthenticatedSession).mockReturnValue({
      user: {
        id: 2,
        email: "porteiro@example.test",
        profileName: "Porteiro",
        requiresPasswordChange: false,
      },
    } as ReturnType<typeof useAuthenticatedSession>);

    renderPage();
    expect(
      screen.getByRole("heading", { name: "Acesso negado" }),
    ).toBeInTheDocument();
    expect(searchVehicleMovementReport).not.toHaveBeenCalled();
  });

  it("validates the 31-day limit locally and preserves the filters", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findAllByText("Pessoa Fictícia");
    const dates = screen.getAllByDisplayValue(/^\d{4}-\d{2}-\d{2}$/);
    await user.clear(dates[0]);
    await user.type(dates[0], "2026-01-01");
    await user.clear(dates[1]);
    await user.type(dates[1], "2026-02-01");
    await user.click(screen.getByRole("button", { name: "Aplicar filtros" }));

    expect(screen.getByRole("alert")).toHaveTextContent(
      "máximo permitido é de 31 dias",
    );
    expect(searchVehicleMovementReport).toHaveBeenCalledTimes(1);
    expect(dates[0]).toHaveValue("2026-01-01");
  });

  it("clears optional filters and restores the default period", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findAllByText("Pessoa Fictícia");

    const plate = screen.getByLabelText("Placa");
    const dates = screen.getAllByDisplayValue(/^\d{4}-\d{2}-\d{2}$/);
    await user.type(plate, "PMA-1B23456");
    expect(plate).toHaveValue("PMA1B23");
    await user.clear(dates[0]);
    await user.type(dates[0], "2026-01-01");
    await user.click(screen.getByRole("button", { name: "Limpar filtros" }));

    await waitFor(() =>
      expect(searchVehicleMovementReport).toHaveBeenCalledTimes(2),
    );
    expect(plate).toHaveValue("");
    expect(dates[0]).not.toHaveValue("2026-01-01");
    expect(searchVehicleMovementReport).toHaveBeenLastCalledWith(
      expect.objectContaining({ plate: "", status: "", page: 1 }),
    );
  });

  it("uses the public fleet status and presents an empty successful response", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findAllByText("Pessoa Fictícia");
    await user.click(
      screen.getByRole("button", { name: "Frota institucional" }),
    );
    await selectFieldOption(
      user,
      screen.getByLabelText("Situação"),
      "Concluido",
    );
    await user.click(screen.getByRole("button", { name: "Aplicar filtros" }));

    expect(
      await screen.findByText("Nenhum registro encontrado"),
    ).toBeInTheDocument();
    expect(searchInstitutionalFleetReport).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: "Concluido" }),
    );
  });

  it("shows fleet status, missing return data, and zero distance in both layouts", async () => {
    const user = userEvent.setup();
    const departureActor = {
      userId: 2,
      name: "Porteiro Fictício",
      profile: "Porteiro",
    };
    const active: InstitutionalFleetReportItem = {
      id: 11,
      plate: null,
      vehicleIdentification: "FROTA-11",
      driverName: "Condutor Fictício A",
      departureAtUtc: "2026-10-10T12:00:00Z",
      departureMileage: 150,
      returnAtUtc: null,
      returnMileage: null,
      distance: null,
      itinerary: "Portaria",
      status: "EmUso",
      departureRecordedBy: departureActor,
      returnRecordedBy: null,
    };
    const completed: InstitutionalFleetReportItem = {
      ...active,
      id: 12,
      plate: "QAZ8R12",
      vehicleIdentification: null,
      driverName: "Condutor Fictício B",
      returnAtUtc: "2026-10-10T13:00:00Z",
      returnMileage: 150,
      distance: 0,
      status: "Concluido",
      returnRecordedBy: {
        userId: 3,
        name: "Vigilante Fictício",
        profile: "Vigilante",
      },
    };
    vi.mocked(searchInstitutionalFleetReport).mockResolvedValue({
      ...movementPage,
      items: [
        active,
        completed,
        { ...active, id: 13, status: "PendenteRetorno" },
        { ...completed, id: 14, status: "Corrigido" },
        {
          ...completed,
          distance: null,
          id: 15,
          mileageUnderReview: true,
          returnMileage: 120,
        },
      ],
      totalCount: 5,
    });

    renderPage();
    await user.click(
      screen.getByRole("button", { name: "Frota institucional" }),
    );

    const table = await screen.findByRole("table", {
      name: "Relatório de utilizações da frota institucional",
    });
    const activeRow = within(table).getByRole("row", { name: /Registro #11/ });
    const completedRow = within(table).getByRole("row", {
      name: /Registro #12/,
    });
    const activeCard = screen.getByText("Utilização #11").closest("li");
    const completedCard = screen.getByText("Utilização #12").closest("li");

    for (const layout of [
      screen.getByText("Utilização #15").closest("li"),
      within(table).getByRole("row", { name: /Registro #15/ }),
    ])
      expect(layout).toHaveTextContent("Distância: quilometragem em revisão");
    expect(activeCard).toHaveTextContent("Não informada");
    expect(activeRow).toHaveTextContent("Sem placa");
    for (const layout of [activeCard, activeRow]) {
      expect(layout).toHaveTextContent("Não registrada");
      expect(layout).toHaveTextContent(/distância: não calculada/i);
      expect(layout).toHaveTextContent("Em uso");
    }
    for (const layout of [completedCard, completedRow]) {
      expect(layout).toHaveTextContent("QAZ8R12");
      expect(layout).toHaveTextContent("Distância: 0 km");
      expect(layout).toHaveTextContent("Vigilante Fictício");
      expect(layout).toHaveTextContent("Concluído");
    }

    expect(within(table).getByText("Pendente de retorno")).toBeInTheDocument();
    expect(within(table).getByText("Corrigido")).toBeInTheDocument();
  });

  it("shows the plate, the event and how a finished movement was closed in both layouts", async () => {
    const [open] = movementPage.items;
    vi.mocked(searchVehicleMovementReport).mockResolvedValue({
      ...movementPage,
      items: [
        open,
        {
          ...open,
          id: 2,
          plate: "QAZ8R12",
          vehicleIdentification: null,
          vehicleType: null,
          status: "Encerrado",
          closureType: "Saída normal",
          eventName: "Semana Fictícia",
          exitAtUtc: "2026-10-10T13:00:00Z",
          exitRecordedBy: {
            userId: 3,
            name: "Vigilante Fictício",
            profile: "Vigilante",
          },
        },
        { ...open, id: 3, status: "Pendente" },
      ],
      totalCount: 3,
    });
    renderPage();

    const table = await screen.findByRole("table", {
      name: "Relatório de movimentações gerais de veículos",
    });
    const openRow = within(table).getByRole("row", { name: /Registro #1/ });
    const closedRow = within(table).getByRole("row", { name: /Registro #2/ });
    const openCard = screen.getByText("Movimentação #1").closest("li");
    const closedCard = screen.getByText("Movimentação #2").closest("li");

    for (const layout of [closedCard, closedRow]) {
      expect(layout).toHaveTextContent("QAZ8R12");
      expect(layout).toHaveTextContent("Evento: Semana Fictícia");
      expect(layout).toHaveTextContent("Saída normal");
      expect(layout).toHaveTextContent("Vigilante Fictício");
      expect(layout).toHaveTextContent("Encerrado");
    }
    for (const layout of [openCard, openRow]) {
      expect(layout).toHaveTextContent("INTERNO-01");
      expect(layout).toHaveTextContent("Automóvel");
      expect(layout).not.toHaveTextContent("Evento:");
      expect(layout).toHaveTextContent("Aberto");
    }
    expect(openRow).toHaveTextContent("Sem placa");
    expect(closedRow).toHaveTextContent("Tipo não informado");
    expect(within(table).getByText("Pendente")).toBeInTheDocument();
  });

  it("separates an exit nobody recorded from a vehicle on campus in both layouts", async () => {
    const [open] = movementPage.items;
    vi.mocked(searchVehicleMovementReport).mockResolvedValue({
      ...movementPage,
      items: [
        open,
        { ...open, id: 2, status: "Encerrado", closureType: "Excepcional" },
      ],
      totalCount: 2,
    });
    renderPage();

    const table = await screen.findByRole("table", {
      name: "Relatório de movimentações gerais de veículos",
    });
    for (const closed of [
      within(table).getByRole("row", { name: /Registro #2/ }),
      screen.getByText("Movimentação #2").closest("li"),
    ])
      expect(closed).toHaveTextContent("Não anotada");
    for (const onCampus of [
      within(table).getByRole("row", { name: /Registro #1/ }),
      screen.getByText("Movimentação #1").closest("li"),
    ])
      expect(onCampus).not.toHaveTextContent("Não anotada");
  });

  it("says how many of the extra filters are in use in each tab", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findAllByText("Pessoa Fictícia");
    await user.click(screen.getByText("Mais filtros"));
    await user.type(screen.getByLabelText("Categoria"), "Visitante");
    expect(screen.getByText("Mais filtros (1 em uso)")).toBeVisible();

    await user.click(
      screen.getByRole("button", { name: "Frota institucional" }),
    );
    expect(screen.getByText("Mais filtros")).toBeVisible();
  });

  it("restores each tab's filters and selection focus while sharing only the period", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findAllByText("Pessoa Fictícia");
    fireEvent.change(screen.getByLabelText("Data inicial"), {
      target: { value: "2026-10-01" },
    });
    fireEvent.change(screen.getByLabelText("Data final"), {
      target: { value: "2026-10-15" },
    });
    await user.type(screen.getByLabelText("Placa"), "ABC");
    await user.type(screen.getByLabelText("Condutor"), "Pessoa Movimento");
    await selectFieldOption(user, screen.getByLabelText("Situação"), "Aberto");
    await user.click(screen.getByRole("button", { name: "Aplicar filtros" }));
    await waitFor(() =>
      expect(searchVehicleMovementReport).toHaveBeenCalledTimes(2),
    );
    const fleetTab = screen.getByRole("button", {
      name: "Frota institucional",
    });
    await user.click(fleetTab);
    await screen.findByText("Nenhum registro encontrado");
    expect(fleetTab).toHaveFocus();
    expect(screen.getByLabelText("Data inicial")).toHaveValue("2026-10-01");
    expect(screen.getByLabelText("Data final")).toHaveValue("2026-10-15");
    expect(screen.getByLabelText("Placa")).toHaveValue("");
    expect(screen.getByLabelText("Condutor")).toHaveValue("");
    await user.type(screen.getByLabelText("Placa"), "XYZ");
    await user.type(screen.getByLabelText("Condutor"), "Pessoa Frota");
    await user.type(screen.getByLabelText("Identificação interna"), "FROTA");
    await selectFieldOption(
      user,
      screen.getByLabelText("Situação"),
      "Concluido",
    );
    await user.click(screen.getByRole("button", { name: "Aplicar filtros" }));
    const movementsTab = screen.getByRole("button", {
      name: "Movimentações gerais",
    });
    await user.click(movementsTab);
    await screen.findAllByText("Pessoa Fictícia");
    expect(movementsTab).toHaveFocus();
    expect(screen.getByLabelText("Placa")).toHaveValue("ABC");
    expect(screen.getByLabelText("Condutor")).toHaveValue("Pessoa Movimento");
    expect(searchVehicleMovementReport).toHaveBeenLastCalledWith(
      expect.objectContaining({
        plate: "ABC",
        driverName: "Pessoa Movimento",
        status: "Aberto",
        from: "2026-10-01",
        to: "2026-10-15",
      }),
    );
    await user.click(fleetTab);
    await screen.findByText("Nenhum registro encontrado");
    expect(screen.getByLabelText("Placa")).toHaveValue("XYZ");
    expect(screen.getByLabelText("Condutor")).toHaveValue("Pessoa Frota");
    expect(screen.getByLabelText("Identificação interna")).toHaveValue("FROTA");
    expect(searchInstitutionalFleetReport).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: "Concluido", categoryName: "" }),
    );
    expect(exportVehicleMovementReport).not.toHaveBeenCalled();
  });

  it("clears the password after a failed confirmation without repeating the export", async () => {
    let rejectExport: (error: Error) => void = () => {
      throw new Error("Export was not requested");
    };
    vi.mocked(exportVehicleMovementReport).mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          rejectExport = reject;
        }),
    );
    const user = userEvent.setup();
    renderPage();
    await screen.findAllByText("Pessoa Fictícia");
    await user.click(screen.getByRole("button", { name: "Baixar PDF" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Confirmar exportação",
    });
    const input = within(dialog).getByLabelText("Senha atual");
    await user.type(input, "temporary-secret");
    await user.click(
      within(dialog).getByRole("button", { name: "Exportar PDF" }),
    );

    expect(input).toBeDisabled();
    expect(input).toHaveValue("");
    const frame = vi.spyOn(window, "requestAnimationFrame").mockReturnValue(1);
    try {
      rejectExport(new ReportExportReauthenticationError());
      expect(await within(dialog).findByRole("alert")).toHaveTextContent(
        "sessão continua ativa",
      );
      expect(input).toBeEnabled();
      expect(input).toHaveValue("");
      await waitFor(() => expect(input).toHaveFocus());
    } finally {
      frame.mockRestore();
    }
    expect(exportVehicleMovementReport).toHaveBeenCalledTimes(1);
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it("downloads the server PDF once and announces the result", async () => {
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);
    vi.mocked(exportVehicleMovementReport).mockResolvedValue({
      blob: new Blob(["pdf"], { type: "application/pdf" }),
      fileName: "relatorio.pdf",
    });
    const user = userEvent.setup();
    renderPage();
    await screen.findAllByText("Pessoa Fictícia");
    await user.click(screen.getByRole("button", { name: "Baixar PDF" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Confirmar exportação",
    });
    await user.type(
      within(dialog).getByLabelText("Senha atual"),
      "temporary-secret",
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Exportar PDF" }),
    );

    expect(await screen.findByRole("status")).toHaveTextContent(
      "download do relatório foi iniciado",
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(exportVehicleMovementReport).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:report"),
    );
  });

  it("contains keyboard focus, closes with Escape and returns focus", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findAllByText("Pessoa Fictícia");
    const trigger = screen.getByRole("button", { name: "Baixar PDF" });
    await user.click(trigger);
    const dialog = await screen.findByRole("dialog", {
      name: "Confirmar exportação",
    });
    const password = within(dialog).getByLabelText("Senha atual");
    expect(password).toHaveFocus();

    const close = within(dialog).getByRole("button", { name: "Fechar" });
    close.focus();
    await user.keyboard("{Shift>}{Tab}{/Shift}");
    expect(
      within(dialog).getByRole("button", { name: "Cancelar" }),
    ).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("preserves applied filters when the API is unavailable", async () => {
    vi.mocked(searchVehicleMovementReport).mockRejectedValue(
      new Error("offline"),
    );
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Relatório indisponível",
    );
    await user.type(screen.getByLabelText("Placa"), "ABC");
    await user.click(screen.getByRole("button", { name: "Aplicar filtros" }));
    await waitFor(() =>
      expect(searchVehicleMovementReport).toHaveBeenCalledTimes(2),
    );
    expect(screen.getByLabelText("Placa")).toHaveValue("ABC");
  });

  it("replaces report content with the API access barrier on 403", async () => {
    vi.mocked(searchVehicleMovementReport).mockRejectedValue(
      new Error("forbidden"),
    );
    vi.mocked(describeApiError).mockReturnValue({
      kind: "access-denied",
      message: "Seu perfil não possui permissão para consultar relatórios.",
      status: 403,
    });

    renderPage();

    expect(
      await screen.findByRole("heading", { name: "Acesso negado" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Pessoa Fictícia")).not.toBeInTheDocument();
  });

  it("treats HTTP 429 as its own recoverable export state", async () => {
    vi.mocked(exportVehicleMovementReport).mockRejectedValue(
      new Error("rate limited"),
    );
    vi.mocked(describeApiError).mockReturnValue({
      kind: "rate-limited",
      message: "Muitas tentativas em pouco tempo. Aguarde e tente novamente.",
      status: 429,
    });
    const user = userEvent.setup();
    renderPage();
    await screen.findAllByText("Pessoa Fictícia");
    await user.click(screen.getByRole("button", { name: "Baixar PDF" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Confirmar exportação",
    });
    await user.type(within(dialog).getByLabelText("Senha atual"), "secret");
    await user.click(
      within(dialog).getByRole("button", { name: "Exportar PDF" }),
    );

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Muitas tentativas",
    );
    expect(within(dialog).getByLabelText("Senha atual")).toHaveValue("");
    expect(exportVehicleMovementReport).toHaveBeenCalledTimes(1);
  });
});
