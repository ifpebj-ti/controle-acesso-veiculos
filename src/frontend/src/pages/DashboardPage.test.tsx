import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  type ProfileName,
  useAuthenticatedSession,
} from "../features/authentication";
import {
  type DailyOperationalSummary,
  getDailyOperationalSummary,
} from "../features/operational-summary";
import { listOpenAccessRecords } from "../features/access-records/services/accessRecordsService";
import { announceClosure } from "../features/access-records/model/accessClosure";
import type { AccessRecord } from "../features/access-records/types";
import { describeApiError } from "../services/api-errors";
import { expectNoSeriousAccessibilityViolations } from "../test/accessibility";
import { DashboardPage } from "./DashboardPage";

vi.mock("../features/authentication", () => ({
  profileLabels: {
    Administrador: "Administrador",
    Porteiro: "Porteiro",
    SetorTransporte: "Setor de Transporte",
    Vigilante: "Vigilante",
  },
  useAuthenticatedSession: vi.fn(),
}));
vi.mock(
  "../features/operational-summary/services/operationalSummaryService",
  () => ({ getDailyOperationalSummary: vi.fn() }),
);
vi.mock("../features/access-records/services/accessRecordsService", () => {
  const listOpenAccessRecords = vi.fn();
  return {
    closeAccessRecord: vi.fn(),
    exceptionallyCloseAccessRecord: vi.fn(),
    listOpenAccessRecords,
    readOpenAccess: async () => ({
      records: await listOpenAccessRecords(),
      serverTime: null,
    }),
  };
});
vi.mock("../features/pending-decisions/pendingDecisionsService", () => {
  const none = () => Promise.resolve({ own: 0, waiting: 0 });
  return {
    countPendingAccessCorrections: none,
    countPendingMileageCorrections: none,
    countPendingPaperLines: none,
  };
});
vi.mock("../services/api-errors", () => ({ describeApiError: vi.fn() }));

const summary: DailyOperationalSummary = {
  accessCategories: [
    { count: 6, label: "Visitante" },
    { count: 2, label: "Entrega" },
  ],
  eventAccess: { entries: 2, eventsWithEntries: 1 },
  generalAccess: { entries: 8, exits: 5, openAtEnd: 4, openAtStart: 1 },
  hourlyAccess: Array.from({ length: 24 }, (_, hour) => ({
    entries: hour === 8 ? 3 : hour === 14 ? 2 : 0,
    exits: hour === 17 ? 2 : 0,
    hour,
  })),
  institutionalUsages: {
    departures: 3,
    openAtEnd: 2,
    openAtStart: 1,
    returns: 2,
  },
  localDate: "2030-06-10",
  periodEndUtcExclusive: "2030-06-11T03:00:00Z",
  periodStartUtc: "2030-06-10T03:00:00Z",
  recentDailyAccess: Array.from({ length: 14 }, (_, index) => {
    const day = index < 4 ? index + 28 : index - 3;
    const month = index < 4 ? "05" : "06";
    return {
      entries: index + 1,
      exits: index,
      localDate: `2030-${month}-${String(day).padStart(2, "0")}`,
    };
  }),
  timeZoneId: "America/Recife",
  vehicleTypes: [
    { count: 5, label: "Automóvel" },
    { count: 3, label: "Motocicleta" },
  ],
};

function openAccess(id: number): AccessRecord {
  return {
    categoryName: "Visitante",
    createdById: 1,
    driverName: `Pessoa Fictícia ${id}`,
    entryAtUtc: "2030-06-10T12:00:00Z",
    exitAtUtc: null,
    id,
    objective: "Reunião",
    observation: null,
    personId: id,
    plate: `DEM1A${String(id).padStart(2, "0")}`,
    status: "Aberto",
    updatedById: null,
    vehicleId: id,
    vehicleType: "Retroescavadeira",
  } as AccessRecord;
}

function renderPage(profileName: ProfileName = "Porteiro") {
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
    <MemoryRouter>
      <DashboardPage />
    </MemoryRouter>,
  );
}

describe("DashboardPage", () => {
  it("uses real counts for the new categories and labels Federal as Servidor federal", async () => {
    vi.mocked(getDailyOperationalSummary).mockResolvedValue({
      ...summary,
      accessCategories: [
        { label: "Aluno", count: 2 },
        { label: "Terceirizado", count: 3 },
        { label: "Federal", count: 3 },
      ],
    });
    renderPage("Administrador");
    expect(await screen.findByText("Servidor federal")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Usuários e permissões" }),
    ).toHaveAttribute("href", "/administracao");
    expect(screen.getByText("Aluno")).toBeInTheDocument();
    expect(screen.getByText("Terceirizado")).toBeInTheDocument();
  });
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getDailyOperationalSummary).mockResolvedValue(summary);
    vi.mocked(listOpenAccessRecords).mockResolvedValue([]);
    vi.mocked(describeApiError).mockReturnValue({
      kind: "network",
      message: "Não foi possível consultar o resumo operacional.",
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the vehicles on campus and leads each one to its exit", async () => {
    vi.mocked(listOpenAccessRecords).mockResolvedValue(
      Array.from({ length: 11 }, (_, index) => ({
        ...openAccess(index + 1),
        entryAtUtc: `2030-06-10T12:${10 + index}:00Z`,
      })),
    );
    renderPage();

    // The API returns the oldest entry first. The screen starts by the latest.
    const vehicle = await screen.findByRole("link", {
      name: /^Ir para a saída de DEM1A11 Retroescavadeira Pessoa Fictícia 11/,
    });
    expect(screen.getAllByRole("link", { name: /^Ir para a saída/ })[0]).toBe(
      vehicle,
    );
    expect(vehicle).toHaveAttribute("href", "/acessos/abertos");
    expect(
      screen.getAllByRole("link", { name: /^Ir para a saída/ }),
    ).toHaveLength(8);
    expect(
      screen.getByRole("link", { name: "Ver todos os 11 veículos" }),
    ).toHaveAttribute("href", "/acessos/abertos");
    expect(
      screen.getByRole("heading", { name: "Veículos no campus (11)" }),
    ).toBeVisible();
  });

  it("keeps the daily summary when the list of vehicles fails", async () => {
    vi.mocked(listOpenAccessRecords).mockRejectedValueOnce(
      new Error("offline"),
    );
    const user = userEvent.setup();
    renderPage();

    expect(
      await screen.findByText("Lista de veículos indisponível"),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("heading", { name: "Acessos gerais" }),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "Atualizar veículos" }),
    );
    expect(
      await screen.findByText(/Nenhum veículo no campus agora/),
    ).toBeInTheDocument();
  });

  it.each<ProfileName>(["SetorTransporte", "Administrador"])(
    "does not request the vehicle list for %s",
    async (profile) => {
      renderPage(profile);
      await screen.findByRole("textbox", { name: "Data do resumo" });
      expect(listOpenAccessRecords).not.toHaveBeenCalled();
    },
  );

  it.each<ProfileName>(["Porteiro", "Vigilante"])(
    "loads the same authorized summary for the %s profile",
    async (profile) => {
      renderPage(profile);

      expect(
        await screen.findByRole("heading", { name: "Acessos gerais" }),
      ).toBeInTheDocument();
      expect(getDailyOperationalSummary).toHaveBeenCalledWith(undefined);
      expect(
        screen.queryByRole("heading", { name: "Fluxo de acessos" }),
      ).not.toBeInTheDocument();
      expect(screen.getByLabelText("Data do resumo")).toHaveValue("10/06/2030");
    },
  );

  it("renders a dedicated management dashboard for the administrator", async () => {
    renderPage("Administrador");

    expect(
      await screen.findByRole("heading", {
        name: "Visão geral administrativa",
      }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Movimentações de acesso" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Fluxo de acessos" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Tipos de acesso" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Acessos por dia" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Veículos por tipo" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Alertas e pendências" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Status das credenciais" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Setores mais acessados" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/Prévia visual/i)).not.toBeInTheDocument();
    expect(screen.getByText("6 (75%)")).toBeInTheDocument();
    expect(screen.getByText("5 (62,5%)")).toBeInTheDocument();
    expect(
      screen.getByText("14 dias: 28/05/2030 a 10/06/2030"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Entradas e saídas por hora em 10/06/2030"),
    ).toBeInTheDocument();
    expect(
      screen.getAllByText("Entradas")[0].nextElementSibling,
    ).toHaveTextContent("8");
    expect(
      screen.getAllByText("Saídas")[0].nextElementSibling,
    ).toHaveTextContent("5");
    expect(screen.queryByText("Pessoas únicas")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Gerar relatório" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Como ler o resumo")).not.toBeInTheDocument();
  });

  it.each<[ProfileName, boolean]>([
    ["Porteiro", true],
    ["Vigilante", true],
    ["SetorTransporte", false],
    ["Administrador", false],
  ])("offers the gatehouse actions to %s: %s", async (profile, offered) => {
    renderPage(profile);
    await screen.findByRole("textbox", { name: "Data do resumo" });
    const entry = screen.queryByRole("link", { name: "Registrar entrada" });
    const exit = screen.queryByRole("link", { name: "Registrar saída" });
    if (offered) {
      expect(entry).toHaveAttribute("href", "/acessos/novo");
      expect(exit).toHaveAttribute("href", "/acessos/abertos");
    } else {
      expect(entry).not.toBeInTheDocument();
      expect(exit).not.toBeInTheDocument();
    }
  });

  it("shows each total of the day only once", async () => {
    vi.mocked(getDailyOperationalSummary).mockResolvedValue({
      ...summary,
      generalAccess: { entries: 41, exits: 37, openAtEnd: 9, openAtStart: 5 },
    });
    renderPage();
    await screen.findByRole("heading", { name: "Acessos gerais" });
    for (const [label, value] of [
      ["Já estavam no campus", "5"],
      ["Entradas", "41"],
      ["Saídas", "37"],
      ["Ainda estavam no campus", "9"],
    ])
      expect(
        screen.getAllByText(label)[0].nextElementSibling,
      ).toHaveTextContent(value);
    expect(screen.getAllByText("41")).toHaveLength(1);
    expect(screen.getAllByText("37")).toHaveLength(1);
  });

  it("renders the general, institutional and event totals", async () => {
    renderPage();

    expect(
      await screen.findByRole("heading", { name: "Acessos gerais" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Frota institucional" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Eventos" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Entradas vinculadas").nextElementSibling,
    ).toHaveTextContent("2");
    expect(
      screen.getAllByText("Ainda estavam em uso")[0].nextElementSibling,
    ).toHaveTextContent("2");
  });

  it("keeps technical context out of the summary and offers optional guidance", async () => {
    const user = userEvent.setup();
    renderPage();

    expect(
      await screen.findByRole("heading", { name: "Resumo do dia" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Fuso|America\/Recife/)).not.toBeInTheDocument();

    const guidanceToggle = screen.getByText("Como ler o resumo");
    const guidance = guidanceToggle.closest("details");

    expect(guidance).not.toHaveAttribute("open");
    await user.click(guidanceToggle);
    expect(guidance).toHaveAttribute("open");
    expect(
      screen.getByText(/sem saída registrada ao encerrar aquele dia/),
    ).toBeInTheDocument();
  });

  it("uses the campus timezone when the device instant is already on the next UTC day", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2030-06-11T01:30:00Z"));
    vi.mocked(getDailyOperationalSummary).mockResolvedValue({
      ...summary,
      localDate: "2030-06-10",
      timeZoneId: "America/Recife",
    });
    await act(async () => {
      renderPage();
    });

    fireEvent.click(screen.getByText("Como ler o resumo"));

    expect(screen.getByText("segunda-feira, 10 de junho")).toBeVisible();
    expect(screen.getByText("22:30:00")).toBeVisible();
    expect(
      screen.getByText("Acessos que continuam sem saída registrada agora."),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Veículos institucionais que continuam sem retorno registrado agora.",
      ),
    ).toBeInTheDocument();
  });

  it("stops describing the selected date as current after midnight at the campus", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2030-06-11T02:59:59Z"));
    vi.mocked(getDailyOperationalSummary).mockResolvedValue({
      ...summary,
      localDate: "2030-06-10",
      timeZoneId: "America/Recife",
    });
    await act(async () => {
      renderPage();
    });
    fireEvent.click(screen.getByText("Como ler o resumo"));

    expect(
      screen.getByText("Acessos que continuam sem saída registrada agora."),
    ).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });

    expect(
      screen.getByText(
        "Acessos que continuavam sem saída registrada ao encerrar aquele dia.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("00:00:00")).toBeVisible();
  });

  it("loads a selected local date without mixing previous results", async () => {
    vi.mocked(getDailyOperationalSummary)
      .mockResolvedValueOnce(summary)
      .mockResolvedValueOnce({
        ...summary,
        generalAccess: { ...summary.generalAccess, entries: 12 },
        localDate: "2030-06-11",
      });
    renderPage("SetorTransporte");
    expect(
      screen.getByRole("heading", { name: "Painel do Setor de Transporte" }),
    ).toBeInTheDocument();
    await screen.findByRole("heading", { name: "Fluxo de acessos" });

    fireEvent.change(screen.getByLabelText("Data do resumo"), {
      target: { value: "11/06/2030" },
    });

    expect(
      await screen.findByText("Entradas e saídas por hora em 11/06/2030"),
    ).toBeInTheDocument();
    expect(getDailyOperationalSummary).toHaveBeenLastCalledWith("2030-06-11");
    expect(
      screen.getAllByText("Entradas")[0].nextElementSibling,
    ).toHaveTextContent("12");
  });

  it.each<ProfileName>(["Administrador", "SetorTransporte"])(
    "updates the consolidated graphs for %s when the selected date changes",
    async (profile) => {
      const nextSummary: DailyOperationalSummary = {
        ...summary,
        accessCategories: [{ count: 4, label: "Evento" }],
        hourlyAccess: summary.hourlyAccess.map((item) => ({
          ...item,
          entries: item.hour === 9 ? 4 : 0,
          exits: item.hour === 16 ? 3 : 0,
        })),
        localDate: "2030-06-11",
        recentDailyAccess: summary.recentDailyAccess.map((item, index) => ({
          ...item,
          entries: index === 13 ? 4 : 0,
          exits: index === 13 ? 3 : 0,
          localDate:
            index === 13
              ? "2030-06-11"
              : (summary.recentDailyAccess[index + 1]?.localDate ??
                item.localDate),
        })),
        vehicleTypes: [{ count: 4, label: "Van" }],
      };
      vi.mocked(getDailyOperationalSummary)
        .mockResolvedValueOnce(summary)
        .mockResolvedValueOnce(nextSummary);
      renderPage(profile);
      await screen.findByText("6 (75%)");

      fireEvent.change(screen.getByLabelText("Data do resumo"), {
        target: { value: "11/06/2030" },
      });

      expect(await screen.findByText("Evento")).toBeInTheDocument();
      expect(screen.getByText("Van")).toBeInTheDocument();
      expect(screen.queryByText("Visitante")).not.toBeInTheDocument();
      expect(
        screen.getByText("Entradas e saídas por hora em 11/06/2030"),
      ).toBeInTheDocument();
      expect(getDailyOperationalSummary).toHaveBeenLastCalledWith("2030-06-11");
    },
  );

  it.each<ProfileName>(["Administrador", "SetorTransporte"])(
    "removes previous totals for %s after a request failure and retries the query",
    async (profile) => {
      vi.mocked(getDailyOperationalSummary)
        .mockResolvedValueOnce(summary)
        .mockRejectedValueOnce(new Error("network"))
        .mockResolvedValueOnce({ ...summary, localDate: "2030-06-11" });
      const user = userEvent.setup();
      renderPage(profile);
      await screen.findByRole("heading", { name: "Fluxo de acessos" });

      fireEvent.change(screen.getByLabelText("Data do resumo"), {
        target: { value: "11/06/2030" },
      });

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Não foi possível consultar o resumo operacional.",
      );
      expect(
        screen.queryByRole("heading", { name: "Fluxo de acessos" }),
      ).not.toBeInTheDocument();
      await user.click(
        screen.getByRole("button", { name: "Tentar novamente" }),
      );
      expect(
        await screen.findByRole("heading", { name: "Fluxo de acessos" }),
      ).toBeInTheDocument();
      expect(getDailyOperationalSummary).toHaveBeenLastCalledWith("2030-06-11");
    },
  );

  it("shows what waits for a decision only to who decides", async () => {
    const title = { name: "Para você decidir" };
    const { unmount } = renderPage("SetorTransporte");
    expect(await screen.findByText("Nada aguarda sua decisão.")).toBeVisible();
    expect(screen.getByRole("heading", title)).toBeVisible();
    unmount();
    for (const profile of ["Porteiro", "Vigilante", "Administrador"] as const) {
      const view = renderPage(profile);
      expect(screen.queryByRole("heading", title)).toBeNull();
      view.unmount();
    }
  });

  it("waits for a valid date and applies keyboard input without moving focus", async () => {
    const user = userEvent.setup();
    renderPage();
    const date = screen.getByRole("textbox", { name: "Data do resumo" });
    await waitFor(() => expect(date).toHaveValue("10/06/2030"));

    await user.clear(date);
    await user.type(date, "31022030");
    expect(date).toHaveValue("31/02/2030");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Informe uma data válida",
    );
    expect(getDailyOperationalSummary).toHaveBeenCalledTimes(1);

    await user.clear(date);
    await user.type(date, "1106203");
    expect(getDailyOperationalSummary).toHaveBeenCalledTimes(1);
    vi.mocked(getDailyOperationalSummary).mockResolvedValueOnce({
      ...summary,
      localDate: "2030-06-11",
    });
    await user.type(date, "0");
    expect(getDailyOperationalSummary).toHaveBeenLastCalledWith("2030-06-11");
    expect(date).toHaveFocus();
    expect(date).toHaveValue("11/06/2030");
  });

  it("keeps the newest selection when an earlier request resolves late", async () => {
    let resolveEarlier!: (value: DailyOperationalSummary) => void;
    const earlier = new Promise<DailyOperationalSummary>((resolve) => {
      resolveEarlier = resolve;
    });
    vi.mocked(getDailyOperationalSummary)
      .mockResolvedValueOnce(summary)
      .mockReturnValueOnce(earlier)
      .mockResolvedValueOnce({
        ...summary,
        generalAccess: { ...summary.generalAccess, entries: 412 },
        localDate: "2030-06-12",
      });
    renderPage();
    const date = screen.getByRole("textbox", { name: "Data do resumo" });
    await waitFor(() => expect(date).toHaveValue("10/06/2030"));

    fireEvent.change(date, { target: { value: "11/06/2030" } });
    expect(screen.getByRole("status")).toHaveTextContent("Carregando");
    fireEvent.change(date, { target: { value: "12/06/2030" } });
    expect(await screen.findByText("412")).toBeVisible();
    await act(async () => {
      resolveEarlier({
        ...summary,
        generalAccess: { ...summary.generalAccess, entries: 411 },
        localDate: "2030-06-11",
      });
    });
    expect(screen.queryByText("411")).not.toBeInTheDocument();
    expect(screen.getByText("412")).toBeVisible();
    expect(date).toHaveValue("12/06/2030");
  });

  it("shows an explicit access barrier for a forbidden response", async () => {
    vi.mocked(getDailyOperationalSummary).mockRejectedValue(
      new Error("forbidden"),
    );
    vi.mocked(describeApiError).mockReturnValue({
      kind: "access-denied",
      message: "Seu perfil não possui permissão para consultar este resumo.",
      status: 403,
    });

    renderPage("Administrador");

    expect(
      await screen.findByRole("heading", { name: "Acesso negado" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Tentar novamente")).not.toBeInTheDocument();
  });

  it("explains a successful day with no counted movements", async () => {
    vi.mocked(getDailyOperationalSummary).mockResolvedValue({
      ...summary,
      eventAccess: { entries: 0, eventsWithEntries: 0 },
      generalAccess: { entries: 0, exits: 0, openAtEnd: 0, openAtStart: 0 },
      institutionalUsages: {
        departures: 0,
        openAtEnd: 0,
        openAtStart: 0,
        returns: 0,
      },
    });
    renderPage();

    expect(
      await screen.findByText(
        "Nenhuma movimentação foi contabilizada nesta data.",
        {
          exact: false,
        },
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Acessos gerais" }),
    ).toBeInTheDocument();
  });

  it.each<ProfileName>(["Administrador", "SetorTransporte"])(
    "shows accessible empty states for %s when charts have no data",
    async (profile) => {
      vi.mocked(getDailyOperationalSummary).mockResolvedValue({
        ...summary,
        accessCategories: [],
        generalAccess: { entries: 0, exits: 0, openAtEnd: 0, openAtStart: 0 },
        hourlyAccess: summary.hourlyAccess.map((item) => ({
          ...item,
          entries: 0,
          exits: 0,
        })),
        recentDailyAccess: summary.recentDailyAccess.map((item) => ({
          ...item,
          entries: 0,
          exits: 0,
        })),
        vehicleTypes: [],
      });
      renderPage(profile);

      expect(
        await screen.findByText(
          "Nenhuma entrada ou saída foi registrada em 10/06/2030.",
        ),
      ).toBeInTheDocument();
      expect(
        screen.getByText(
          "Nenhuma categoria de acesso foi contabilizada em 10/06/2030.",
        ),
      ).toBeInTheDocument();
      expect(
        screen.getByText(
          "Nenhuma entrada ou saída foi registrada entre 28/05/2030 e 10/06/2030.",
        ),
      ).toBeInTheDocument();
      expect(
        screen.getByText(
          "Nenhum tipo de veículo foi contabilizado nos acessos de 10/06/2030.",
        ),
      ).toBeInTheDocument();
    },
  );

  it("has no serious automated accessibility violations", async () => {
    const { container } = renderPage("Vigilante");
    await waitFor(() => expect(getDailyOperationalSummary).toHaveBeenCalled());
    await screen.findByRole("heading", { name: "Acessos gerais" });
    await expectNoSeriousAccessibilityViolations(container);
  });

  it("renders the administrative dashboard without serious accessibility violations", async () => {
    const { container } = renderPage("Administrador");
    await screen.findByRole("heading", { name: "Fluxo de acessos" });
    await expectNoSeriousAccessibilityViolations(container);
  });

  describe("with the date of today", () => {
    const minute = 60_000;
    const start = Date.parse("2030-06-10T13:32:00Z");
    const totals = (openAtEnd: number, localDate = "2030-06-10") => ({
      ...summary,
      generalAccess: { ...summary.generalAccess, openAtEnd },
      localDate,
    });
    const wait = (milliseconds: number) =>
      act(() => vi.advanceTimersByTimeAsync(milliseconds));
    const onCampus = () =>
      screen.getAllByText("No campus agora")[0].nextElementSibling;

    async function openToday(profile: ProfileName = "Porteiro", at = start) {
      vi.useFakeTimers();
      vi.setSystemTime(at);
      vi.mocked(getDailyOperationalSummary).mockResolvedValue(totals(4));
      renderPage(profile);
      await wait(0);
      expect(onCampus()).toHaveTextContent("4");
    }

    it.each<ProfileName>(["Porteiro", "SetorTransporte", "Administrador"])(
      "follows for %s what other computers register, without a click",
      async (profile) => {
        await openToday(profile);
        expect(screen.getByText("10:32")).toBeInTheDocument();
        vi.mocked(getDailyOperationalSummary).mockResolvedValue(totals(5));
        await wait(minute);
        expect(getDailyOperationalSummary).toHaveBeenCalledTimes(2);
        expect(onCampus()).toHaveTextContent("5");
        expect(screen.getByText("10:33")).toBeInTheDocument();
      },
    );

    it("reads again when the tab is shown and never while hidden", async () => {
      await openToday();
      const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
      act(() => document.dispatchEvent(new Event("visibilitychange")));
      await wait(10 * minute);
      expect(getDailyOperationalSummary).toHaveBeenCalledTimes(1);
      expect(listOpenAccessRecords).toHaveBeenCalledTimes(1);
      hidden.mockRestore();
      act(() => document.dispatchEvent(new Event("visibilitychange")));
      await wait(0);
      expect(getDailyOperationalSummary).toHaveBeenCalledTimes(2);
      expect(listOpenAccessRecords).toHaveBeenCalledTimes(2);
    });

    it("counts an exit registered in the notice and discards the older answer", async () => {
      await openToday();
      let answerOlder!: (value: DailyOperationalSummary) => void;
      vi.mocked(getDailyOperationalSummary)
        .mockReturnValueOnce(
          new Promise((resolve) => {
            answerOlder = resolve;
          }),
        )
        .mockResolvedValue(totals(3));
      await wait(minute);
      act(() => announceClosure({}));
      await wait(0);
      expect(onCampus()).toHaveTextContent("3");
      answerOlder(totals(4));
      await wait(0);
      expect(onCampus()).toHaveTextContent("3");
    });

    it("moves to the new day at midnight, with the date of the field", async () => {
      await openToday("Porteiro", Date.parse("2030-06-11T02:59:30Z"));
      const date = screen.getByLabelText("Data do resumo");
      vi.mocked(getDailyOperationalSummary).mockResolvedValue(
        totals(2, "2030-06-11"),
      );
      await wait(31_000);
      expect(getDailyOperationalSummary).toHaveBeenLastCalledWith(undefined);
      expect(onCampus()).toHaveTextContent("2");
      expect(date).toHaveValue("11/06/2030");
    });

    it("asks again soon, and once, when the answer is from before midnight", async () => {
      await openToday("Porteiro", Date.parse("2030-06-11T02:59:30Z"));
      await wait(31_000);
      expect(getDailyOperationalSummary).toHaveBeenCalledTimes(2);
      await wait(3_000);
      expect(getDailyOperationalSummary).toHaveBeenCalledTimes(3);
      // The server still answers yesterday, so there is no hurry any more.
      await wait(50_000);
      expect(getDailyOperationalSummary).toHaveBeenCalledTimes(3);
      vi.mocked(getDailyOperationalSummary).mockResolvedValue(
        totals(2, "2030-06-11"),
      );
      await wait(10_000);
      expect(onCampus()).toHaveTextContent("2");
    });

    it("does not hurry after a failure that follows a late answer", async () => {
      await openToday("Porteiro", Date.parse("2030-06-11T02:59:30Z"));
      await wait(31_000);
      vi.mocked(getDailyOperationalSummary).mockRejectedValue(
        new Error("offline"),
      );
      await wait(50_000);
      expect(getDailyOperationalSummary).toHaveBeenCalledTimes(3);
    });

    it("says that the numbers of last night are not the end of the day", async () => {
      await openToday("Porteiro", Date.parse("2030-06-11T02:59:30Z"));
      vi.mocked(getDailyOperationalSummary).mockRejectedValue(
        new Error("offline"),
      );
      vi.mocked(listOpenAccessRecords).mockRejectedValue(new Error("offline"));
      await wait(61_000);
      expect(screen.getByText("10/06/2030, 23:59")).toBeInTheDocument();
      expect(
        screen.getByText(/Esta lista é de 10\/06\/2030, 23:59\./),
      ).toBeInTheDocument();
      expect(
        screen.getByText(/Não foi possível atualizar\. Os n/),
      ).toBeVisible();
    });

    it("keeps the numbers, the typed date and the focus when it fails", async () => {
      await openToday();
      const date = screen.getByLabelText<HTMLInputElement>("Data do resumo");
      act(() => date.focus());
      fireEvent.change(date, { target: { value: "09/0" } });
      vi.mocked(getDailyOperationalSummary).mockRejectedValue(
        new Error("offline"),
      );
      vi.mocked(listOpenAccessRecords).mockRejectedValue(new Error("offline"));
      await wait(minute);
      expect(onCampus()).toHaveTextContent("4");
      expect(date).toHaveFocus();
      expect(date).toHaveValue("09/0");
      const failure = screen.getByText(/Não foi possível atualizar\. Os n/);
      expect(failure).toHaveAttribute("role", "status");
      expect(
        screen.getByText(/Não foi possível atualizar\. Esta lista é das 10:32/),
      ).toBeInTheDocument();
      const announced = failure.textContent;
      await wait(minute);
      expect(failure.textContent).toBe(announced);
      expect(getDailyOperationalSummary).toHaveBeenCalledTimes(3);

      vi.mocked(getDailyOperationalSummary).mockResolvedValue(totals(6));
      const again = screen.getByRole("button", { name: "Atualizar números" });
      act(() => again.focus());
      fireEvent.click(again);
      fireEvent.click(again);
      await wait(0);
      expect(getDailyOperationalSummary).toHaveBeenCalledTimes(4);
      expect(onCampus()).toHaveTextContent("6");
      expect(failure).toBeEmptyDOMElement();
      expect(again).toHaveFocus();
      expect(date).toHaveValue("09/0");
    });

    it("announces nothing when a consultation succeeds", async () => {
      await openToday();
      const regions = () =>
        screen.getAllByRole("status").map((region) => region.textContent);
      const before = regions();
      vi.mocked(getDailyOperationalSummary).mockResolvedValue(totals(5));
      const changes: unknown[] = [];
      const observer = new MutationObserver((list) => changes.push(...list));
      for (const region of screen.getAllByRole("status"))
        observer.observe(region, {
          characterData: true,
          childList: true,
          subtree: true,
        });
      await wait(2 * minute);
      expect(onCampus()).toHaveTextContent("5");
      expect(regions()).toEqual(before);
      expect(changes).toEqual([]);
      observer.disconnect();
    });

    it("leaves a past date alone until today is chosen again", async () => {
      await openToday();
      const date = screen.getByLabelText("Data do resumo");
      vi.mocked(getDailyOperationalSummary).mockResolvedValue(
        totals(1, "2030-06-09"),
      );
      fireEvent.change(date, { target: { value: "09/06/2030" } });
      await wait(10 * minute);
      act(() => announceClosure({}));
      await wait(0);
      expect(getDailyOperationalSummary).toHaveBeenCalledTimes(2);
      expect(screen.queryByText(/Última atualização/)).not.toBeInTheDocument();

      vi.mocked(getDailyOperationalSummary).mockResolvedValue(totals(4));
      fireEvent.change(date, { target: { value: "10/06/2030" } });
      await wait(0);
      await wait(minute);
      expect(getDailyOperationalSummary).toHaveBeenCalledTimes(4);
      expect(getDailyOperationalSummary).toHaveBeenLastCalledWith(undefined);
    });
  });
});
