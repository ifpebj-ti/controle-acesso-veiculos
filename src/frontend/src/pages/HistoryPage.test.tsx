import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  type AccessRecord,
  type PagedAccessRecords,
} from "../features/access-records";
import {
  countAccessHistoryByCategory,
  correctAccessRecord,
  searchAccessHistory,
} from "../features/access-records/services/accessRecordsService";
import { correctVehicleType } from "../features/access-records/services/vehicleTypesService";
import {
  useAuthenticatedSession,
  type ProfileName,
} from "../features/authentication";
import { describeApiError } from "../services/api-errors";
import { expectNoSeriousAccessibilityViolations } from "../test/accessibility";
import { selectFieldOption } from "../test/selectField";
import {
  generalAccessCategories,
  getAccessCategoryLabel,
} from "../features/access-records/model/accessCategories";
import { historyTargetState } from "../features/access-records/model/historyTarget";
import { HistoryPage } from "./HistoryPage";
import {
  correctionKey,
  pendingCorrection,
  terminalCorrection,
} from "../test/correctionReviewFixtures";
import {
  decideCorrectionRequest,
  searchCorrectionRequests,
  submitCorrectionRequest,
} from "../features/access-corrections/service";
vi.mock("../features/access-corrections/service", async (original) => ({
  ...(await original<
    typeof import("../features/access-corrections/service")
  >()),
  decideCorrectionRequest: vi.fn(),
  searchCorrectionRequests: vi.fn(),
  submitCorrectionRequest: vi.fn(),
}));

vi.mock("../features/access-records/services/accessRecordsService", () => ({
  countAccessHistoryByCategory: vi.fn(),
  correctAccessRecord: vi.fn(),
  searchAccessHistory: vi.fn(),
}));

vi.mock("../features/access-records/services/vehicleTypesService", () => ({
  correctVehicleType: vi.fn(),
}));

vi.mock("../features/authentication", () => ({
  useAuthenticatedSession: vi.fn(),
}));

vi.mock("../services/api-errors", () => ({
  describeApiError: vi.fn(),
  getApiValidationErrors: vi.fn(() => ({})),
}));

const record: AccessRecord = {
  categoryName: "Visitante",
  createdById: 1,
  driverName: "Pessoa histórica fictícia",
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

function pageResult(
  items: AccessRecord[],
  page = 1,
  totalPages = items.length > 0 ? 1 : 0,
  totalCount = totalPages > 1 ? 26 : items.length,
): PagedAccessRecords {
  return {
    items,
    page,
    pageSize: 25,
    totalCount,
    totalPages,
  };
}

function renderPage(profileName: ProfileName = "Porteiro", state?: unknown) {
  vi.mocked(useAuthenticatedSession).mockReturnValue({
    completePasswordChange: vi.fn(),
    expiresAtUtc: "2099-01-01T00:00:00Z",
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

  return render(
    <MemoryRouter initialEntries={[{ pathname: "/acessos/historico", state }]}>
      <HistoryPage />
    </MemoryRouter>,
  );
}

function prepareReview() {
  vi.mocked(searchCorrectionRequests).mockResolvedValue({
    items: [{ ...pendingCorrection, requestedByUserId: 2 }],
    page: 1,
    pageSize: 25,
    totalCount: 1,
    totalPages: 1,
  });
  vi.mocked(decideCorrectionRequest).mockResolvedValue({
    ...terminalCorrection(),
    requestedByUserId: 2,
    decidedByUserId: 1,
  });
}
async function approveRequest(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "Consultar pedidos" }));
  await user.click(
    await screen.findByRole("button", { name: "Conferir solicitação #31" }),
  );
  await user.click(screen.getByRole("button", { name: "Aprovar" }));
  await user.type(
    screen.getByLabelText("Motivo — Aprovar"),
    "Conferência fictícia para aprovação.",
  );
  await user.click(screen.getByRole("button", { name: "Confirmar aprovar" }));
}
async function submitProposal(user: ReturnType<typeof userEvent.setup>) {
  await user.click(
    (
      await screen.findAllByRole("button", {
        name: /Solicitar correção do registro/,
      })
    )[0],
  );
  const dialog = await screen.findByRole("dialog", {
    name: "Solicitar correção",
  });
  await user.clear(within(dialog).getByLabelText("Objetivo"));
  await user.type(
    within(dialog).getByLabelText("Objetivo"),
    pendingCorrection.proposed.objective,
  );
  await selectFieldOption(
    user,
    within(dialog).getByLabelText("Categoria"),
    "Entrega",
  );
  await user.type(
    within(dialog).getByLabelText(/Observação/),
    pendingCorrection.proposed.observation!,
  );
  await user.type(
    within(dialog).getByLabelText("Justificativa da correção"),
    pendingCorrection.justification,
  );
  await user.click(
    within(dialog).getByRole("button", { name: "Enviar solicitação" }),
  );
}

describe("HistoryPage", () => {
  beforeEach(() => {
    vi.spyOn(crypto, "randomUUID").mockReturnValue(correctionKey);
    vi.mocked(submitCorrectionRequest).mockReset();
    vi.mocked(decideCorrectionRequest).mockReset();
    vi.mocked(searchCorrectionRequests).mockReset();
    vi.mocked(searchCorrectionRequests).mockResolvedValue({
      items: [],
      page: 1,
      pageSize: 25,
      totalCount: 0,
      totalPages: 0,
    });
    vi.mocked(correctVehicleType).mockReset();
    vi.mocked(countAccessHistoryByCategory).mockReset();
    vi.mocked(countAccessHistoryByCategory).mockResolvedValue({
      Entrega: 1,
      Evento: 0,
      "Prestador de serviço": 2,
      "Treino ou jogo": 0,
      Visitante: 3,
      "Caminhada com veículo": 4,
      Mototáxi: 5,
      "Permanência excepcional": 0,
      "Outro acesso autorizado": 0,
      Aluno: 6,
      Terceirizado: 7,
      Federal: 6,
    });
    vi.mocked(correctAccessRecord).mockReset();
    vi.mocked(searchAccessHistory).mockReset();
    vi.mocked(describeApiError).mockReset();
    vi.mocked(describeApiError).mockReturnValue({
      kind: "network",
      message: "Não foi possível consultar o histórico.",
    });
  });

  it("opens on the campus day of the access another screen asked for", async () => {
    vi.stubEnv("TZ", "Asia/Tokyo");
    vi.mocked(searchAccessHistory).mockResolvedValue(pageResult([]));
    renderPage(
      "SetorTransporte",
      // 23:30 of the day before in Recife.
      historyTargetState("ABC1D23", "2026-12-21T02:30:00Z"),
    );

    await waitFor(() =>
      expect(searchAccessHistory).toHaveBeenCalledWith(
        expect.objectContaining({
          from: "2026-12-20T03:00:00.000Z",
          plate: "ABC1D23",
          to: "2026-12-21T02:59:59.999Z",
        }),
      ),
    );
    expect(
      screen.getByRole("button", { name: "Personalizado" }),
    ).toHaveAttribute("aria-pressed", "true");
    vi.unstubAllEnvs();
  });

  it.each([null, "x", { historyTarget: { date: "ontem", plate: "ABC1D23" } }])(
    "ignores a navigation state it does not know",
    async (state) => {
      vi.mocked(searchAccessHistory).mockResolvedValue(pageResult([]));
      renderPage("SetorTransporte", state);

      await waitFor(() => expect(searchAccessHistory).toHaveBeenCalled());
      expect(
        vi.mocked(searchAccessHistory).mock.lastCall?.[0]?.plate,
      ).toBeUndefined();
    },
  );

  it("marks only the accesses that came from paper", async () => {
    vi.mocked(searchAccessHistory).mockResolvedValue(
      pageResult([
        { ...record, paperReviewStatus: "Recusada" },
        { ...record, id: 11, paperReviewStatus: null },
      ]),
    );
    renderPage();

    // Once in the card and once in the table.
    expect(
      await screen.findAllByText("Conferência do papel recusada"),
    ).toHaveLength(2);
    expect(
      screen.queryByText("Situação da conferência indisponível"),
    ).not.toBeInTheDocument();
  });

  it("clears previous results when a new request fails", async () => {
    vi.mocked(searchAccessHistory)
      .mockResolvedValueOnce(pageResult([record], 1, 2))
      .mockRejectedValueOnce(new Error("network"));
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findAllByText("DEM1A23")).not.toHaveLength(0);
    expect(screen.getByRole("button", { name: "2" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Aplicar filtros" }));

    expect(
      await screen.findByText("Não foi possível consultar o histórico."),
    ).toBeInTheDocument();
    expect(screen.queryByText("DEM1A23")).not.toBeInTheDocument();
    expect(screen.queryByText("0 registros")).not.toBeInTheDocument();
    expect(
      screen.queryByText("Nenhum registro encontrado"),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "2" })).not.toBeInTheDocument();
  });

  it("shows the empty state only after a successful empty response", async () => {
    vi.mocked(searchAccessHistory).mockResolvedValue(pageResult([]));

    renderPage();

    expect(
      await screen.findByText("Nenhum registro encontrado"),
    ).toBeInTheDocument();
    expect(screen.getByText("0 registros")).toBeInTheDocument();
  });

  it("keeps compact cards through tablet widths and reserves the table for wide desktop", async () => {
    vi.mocked(searchAccessHistory).mockResolvedValue(pageResult([record]));

    renderPage();

    const table = await screen.findByRole("table", {
      name: "Histórico de acessos retornado pela API",
    });
    const card = screen
      .getAllByText("DEM1A23")
      .map((element) => element.closest("article"))
      .find((element): element is HTMLElement => element !== null);

    expect(card?.parentElement).toHaveClass("md:grid-cols-2", "2xl:hidden");
    expect(table.parentElement).toHaveClass("overflow-x-auto", "2xl:block");
    expect(
      within(table).getByRole("button", {
        name: /Solicitar correção do registro DEM1A23/,
      }).parentElement,
    ).toHaveClass("flex-col", "min-w-[10.5rem]");
  });

  it("distinguishes normal exit, observed exceptional exit and unknown exit time", async () => {
    const normal: AccessRecord = {
      ...record,
      closureType: "Normal",
      exitAtUtc: "2026-09-02T14:00:00.000Z",
      id: 11,
      plate: "NOR1A11",
      status: "Encerrado",
    };
    const exceptionalObserved: AccessRecord = {
      ...record,
      closureType: "Excepcional",
      exceptionalClosureObservation: "Confirmada pela equipe da portaria.",
      exceptionalClosureReason: "IndisponibilidadeDoSistema",
      exitAtUtc: "2026-09-02T14:30:00.000Z",
      id: 12,
      plate: "OBS1A12",
      regularizedAtUtc: "2026-09-02T16:00:00.000Z",
      status: "Encerrado",
    };
    const exceptionalUnknown: AccessRecord = {
      ...record,
      closureType: "Excepcional",
      exceptionalClosureObservation: "Saída confirmada sem horário confiável.",
      exceptionalClosureReason: "RegistroDeSaidaOmitido",
      id: 13,
      plate: "UNK1A13",
      regularizedAtUtc: "2026-09-02T17:00:00.000Z",
      status: "Encerrado",
    };
    vi.mocked(searchAccessHistory).mockResolvedValue(
      pageResult([normal, exceptionalObserved, exceptionalUnknown]),
    );

    renderPage();
    await screen.findByText("3 registros");

    const normalCard = screen
      .getAllByText("NOR1A11")
      .map((element) => element.closest("article"))
      .find((element): element is HTMLElement => element !== null)!;
    const observedCard = screen
      .getAllByText("OBS1A12")
      .map((element) => element.closest("article"))
      .find((element): element is HTMLElement => element !== null)!;
    const unknownCard = screen
      .getAllByText("UNK1A13")
      .map((element) => element.closest("article"))
      .find((element): element is HTMLElement => element !== null)!;

    expect(within(normalCard).getByText("Já saiu")).toBeInTheDocument();
    expect(
      within(observedCard).getByText("Já saiu e ninguém registrou"),
    ).toBeInTheDocument();

    // The details and the filter repeat the names of the list.
    const user = userEvent.setup();
    for (const [card, name] of [
      [normalCard, "Já saiu"],
      [observedCard, "Já saiu e ninguém registrou"],
    ] as const) {
      await user.click(
        within(card).getByRole("button", { name: /Ver detalhes/ }),
      );
      const details = within(await screen.findByRole("dialog"));
      expect(details.getAllByText(name).length).toBeGreaterThan(0);
      await user.click(details.getByRole("button", { name: "Fechar" }));
    }
    await selectFieldOption(
      user,
      screen.getByLabelText("Situação"),
      "Encerrado",
    );
    expect(screen.getByLabelText("Situação")).toHaveTextContent("Já saiu");
    expect(
      within(observedCard).getByText(/Saída observada:/),
    ).toBeInTheDocument();
    expect(
      within(observedCard).getByText(/Registrada em:/),
    ).toBeInTheDocument();
    expect(
      within(observedCard).getByText("Motivo: Indisponibilidade do sistema"),
    ).toBeInTheDocument();
    expect(
      within(unknownCard).getByText("Saída observada: horário desconhecido"),
    ).toBeInTheDocument();
    expect(
      within(unknownCard).getByText("Horário de saída desconhecido"),
    ).toBeInTheDocument();
    expect(within(unknownCard).getByText(/Registrada em:/)).toBeInTheDocument();
    expect(
      within(unknownCard).getByText(
        "Observação: Saída confirmada sem horário confiável.",
      ),
    ).toBeInTheDocument();
  });

  it("retries a failed history request", async () => {
    vi.mocked(searchAccessHistory)
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce(pageResult([]));
    const user = userEvent.setup();
    renderPage();

    expect(
      await screen.findByText("Não foi possível consultar o histórico."),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Nenhum registro encontrado"),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Tentar novamente" }));

    expect(
      await screen.findByText("Nenhum registro encontrado"),
    ).toBeInTheDocument();
    expect(searchAccessHistory).toHaveBeenCalledTimes(2);
  });

  it("sends only the filters supported by the history endpoint", async () => {
    vi.mocked(searchAccessHistory).mockResolvedValue(pageResult([]));
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("Nenhum registro encontrado");

    await user.type(screen.getByLabelText("Placa"), "DEM-1A23456");
    expect(screen.getByLabelText("Placa")).toHaveValue("DEM1A23");
    await user.type(screen.getByLabelText("Condutor"), "Pessoa fictícia");
    await selectFieldOption(
      user,
      screen.getByLabelText("Situação"),
      "Encerrado",
    );
    await selectFieldOption(
      user,
      screen.getByLabelText("Categoria"),
      "Mototáxi",
    );
    await user.click(screen.getByRole("button", { name: "Aplicar filtros" }));

    await waitFor(() => expect(searchAccessHistory).toHaveBeenCalledTimes(2));
    expect(searchAccessHistory).toHaveBeenLastCalledWith(
      expect.objectContaining({
        categoryName: "Mototáxi",
        driverName: "Pessoa fictícia",
        page: 1,
        pageSize: 25,
        plate: "DEM1A23",
        status: "Encerrado",
      }),
    );
  });

  it("shows the records first on a phone, with the filters one tap away", async () => {
    vi.stubGlobal("innerWidth", 360);
    vi.mocked(searchAccessHistory).mockResolvedValue(pageResult([]));
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("Nenhum registro encontrado");

    const toggle = screen.getByRole("button", { name: "Mostrar filtros" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(
      screen.getByRole("list", { name: "Filtros aplicados" }),
    ).toBeVisible();

    await user.click(toggle);
    expect(screen.getByRole("textbox", { name: "Condutor" })).toBeVisible();
    vi.unstubAllGlobals();
  });

  it("keeps applied criteria and unsent edits separate when filters are collapsed", async () => {
    vi.mocked(searchAccessHistory).mockResolvedValue(pageResult([]));
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("Nenhum registro encontrado");

    const driver = screen.getByRole("textbox", { name: "Condutor" });
    await user.type(driver, "Pessoa aplicada");
    await user.click(screen.getByRole("button", { name: "Aplicar filtros" }));
    await screen.findByText("Nenhum registro encontrado");
    await user.type(driver, " com edição pendente");
    const toggle = screen.getByRole("button", { name: "Recolher filtros" });
    await user.click(toggle);

    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveFocus();
    expect(driver).not.toBeVisible();
    expect(
      screen.getByRole("list", { name: "Filtros aplicados" }),
    ).toHaveTextContent("Condutor: Pessoa aplicada");
    expect(screen.queryByText(/edição pendente/)).not.toBeInTheDocument();
    expect(searchAccessHistory).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Nenhum registro encontrado")).toBeVisible();

    await user.keyboard("{Enter}");
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(driver).toBeVisible();
    expect(driver).toHaveValue("Pessoa aplicada com edição pendente");
  });

  it("applies featured categories as immediate server-side filters", async () => {
    vi.mocked(searchAccessHistory).mockResolvedValue(pageResult([]));
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("Nenhum registro encontrado");

    expect(
      screen.getByRole("heading", { name: "Histórico de acessos", level: 1 }),
    ).toBeVisible();

    const visitorShortcut = screen.getByRole("button", { name: "Visitante" });
    expect(visitorShortcut).toHaveAttribute("aria-pressed", "false");
    expect(within(visitorShortcut).getByText("3")).toBeInTheDocument();

    await user.click(visitorShortcut);

    await waitFor(() => expect(searchAccessHistory).toHaveBeenCalledTimes(2));
    expect(searchAccessHistory).toHaveBeenLastCalledWith(
      expect.objectContaining({ categoryName: "Visitante", page: 1 }),
    );
    expect(visitorShortcut).toHaveAttribute("aria-pressed", "true");
  });

  it("exposes all twelve categories and preserves the alternative selector", async () => {
    vi.mocked(searchAccessHistory).mockResolvedValue(pageResult([]));
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("Nenhum registro encontrado");

    for (const category of generalAccessCategories) {
      expect(
        screen.getByRole("button", { name: getAccessCategoryLabel(category) }),
      ).toBeInTheDocument();
    }
    expect(
      screen.queryByRole("button", { name: "Mais categorias" }),
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText("Categoria")).toBeInTheDocument();
    const category = screen.getByRole("button", { name: "Mototáxi" });
    category.focus();
    await user.keyboard("{Enter}");
    await waitFor(() =>
      expect(searchAccessHistory).toHaveBeenLastCalledWith(
        expect.objectContaining({ categoryName: "Mototáxi", page: 1 }),
      ),
    );
    expect(category).toHaveAttribute("aria-pressed", "true");
    expect(category).toHaveFocus();
    await user.keyboard("{End}");
    expect(
      screen.getByRole("button", { name: "Servidor federal" }),
    ).toHaveFocus();
    await user.keyboard("{Home}");
    expect(screen.getByRole("button", { name: "Visitante" })).toHaveFocus();
  });

  it.each(["Aluno", "Terceirizado", "Federal"])(
    "filters %s by keyboard without refreshing the category totals",
    async (categoryName) => {
      vi.mocked(searchAccessHistory).mockResolvedValue(pageResult([]));
      const user = userEvent.setup();
      renderPage();
      await screen.findByText("Nenhum registro encontrado");
      await waitFor(() =>
        expect(countAccessHistoryByCategory).toHaveBeenCalledOnce(),
      );
      const shortcut = screen.getByRole("button", {
        name: getAccessCategoryLabel(categoryName),
      });
      expect(shortcut).toHaveAccessibleDescription(
        /\d+ registros no período e filtros atuais/,
      );
      shortcut.focus();
      await user.keyboard("{Enter}");
      await waitFor(() =>
        expect(searchAccessHistory).toHaveBeenLastCalledWith(
          expect.objectContaining({ categoryName, page: 1 }),
        ),
      );
      expect(shortcut).toHaveAttribute("aria-pressed", "true");
      expect(shortcut).toHaveFocus();
      expect(countAccessHistoryByCategory).toHaveBeenCalledOnce();
      await selectFieldOption(
        user,
        screen.getByLabelText("Categoria"),
        categoryName,
      );
      expect(screen.getByLabelText("Categoria")).toHaveTextContent(
        getAccessCategoryLabel(categoryName),
      );
    },
  );

  it("reuses real totals when only category or page changes and refreshes them for other filters", async () => {
    vi.mocked(searchAccessHistory).mockImplementation(async (filters) =>
      pageResult([record], filters.page, 2),
    );
    const user = userEvent.setup();
    renderPage();
    await screen.findAllByText("DEM1A23");
    await waitFor(() =>
      expect(countAccessHistoryByCategory).toHaveBeenCalledOnce(),
    );
    expect(countAccessHistoryByCategory).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 1, pageSize: 1 }),
      generalAccessCategories,
    );
    await user.click(screen.getByRole("button", { name: "Mototáxi" }));
    await waitFor(() => expect(searchAccessHistory).toHaveBeenCalledTimes(2));
    await user.click(screen.getByRole("button", { name: "2" }));
    await waitFor(() => expect(searchAccessHistory).toHaveBeenCalledTimes(3));
    expect(countAccessHistoryByCategory).toHaveBeenCalledOnce();
    await user.type(screen.getByLabelText("Condutor"), "Fictício");
    await user.click(screen.getByRole("button", { name: "Aplicar filtros" }));
    await waitFor(() =>
      expect(countAccessHistoryByCategory).toHaveBeenCalledTimes(2),
    );
  });

  it("announces unavailable totals without showing fabricated zeroes and keeps category filtering usable", async () => {
    vi.mocked(searchAccessHistory).mockResolvedValue(pageResult([]));
    vi.mocked(countAccessHistoryByCategory).mockRejectedValue(
      new Error("unavailable"),
    );
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(
      "As contagens estão indisponíveis. Você ainda pode filtrar por categoria.",
    );
    const category = screen.getByRole("button", { name: "Mototáxi" });
    expect(category).toHaveAccessibleDescription("Contagem indisponível.");
    expect(within(category).queryByText("0")).not.toBeInTheDocument();
    await user.click(category);
    await waitFor(() =>
      expect(searchAccessHistory).toHaveBeenLastCalledWith(
        expect.objectContaining({ categoryName: "Mototáxi" }),
      ),
    );
  });

  it("refreshes unavailable counts when explicitly reapplying unchanged filters", async () => {
    vi.mocked(searchAccessHistory).mockResolvedValue(pageResult([]));
    vi.mocked(countAccessHistoryByCategory)
      .mockRejectedValueOnce(new Error("unavailable"))
      .mockResolvedValue({ Visitante: 3 });
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(
      "As contagens estão indisponíveis. Você ainda pode filtrar por categoria.",
    );
    await user.click(screen.getByRole("button", { name: "Aplicar filtros" }));
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Visitante" }),
      ).toHaveAccessibleDescription("3 registros no período e filtros atuais."),
    );
    expect(countAccessHistoryByCategory).toHaveBeenCalledTimes(2);
    expect(
      screen.queryByText(
        "As contagens estão indisponíveis. Você ainda pode filtrar por categoria.",
      ),
    ).not.toBeInTheDocument();
  });

  it("keeps filter submission focus while the request is pending", async () => {
    let resolveRequest: ((value: PagedAccessRecords) => void) | undefined;
    const pendingRequest = new Promise<PagedAccessRecords>((resolve) => {
      resolveRequest = resolve;
    });
    vi.mocked(searchAccessHistory)
      .mockResolvedValueOnce(pageResult([]))
      .mockReturnValueOnce(pendingRequest);
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("Nenhum registro encontrado");

    const applyButton = screen.getByRole("button", {
      name: "Aplicar filtros",
    });
    await user.click(applyButton);

    expect(applyButton).toHaveFocus();
    expect(applyButton).toHaveAttribute("aria-disabled", "true");
    expect(applyButton).not.toBeDisabled();
    await user.click(applyButton);
    expect(searchAccessHistory).toHaveBeenCalledTimes(2);

    resolveRequest?.(pageResult([]));
    await waitFor(() =>
      expect(applyButton).toHaveAttribute("aria-disabled", "false"),
    );
    expect(applyButton).toHaveFocus();
  });

  it("requests the selected server-side page", async () => {
    vi.mocked(searchAccessHistory)
      .mockResolvedValueOnce(pageResult([record], 1, 2))
      .mockResolvedValueOnce(pageResult([{ ...record, id: 11 }], 2, 2));
    const user = userEvent.setup();
    renderPage();

    await screen.findAllByText("DEM1A23");
    await user.click(screen.getByRole("button", { name: "2" }));

    await waitFor(() =>
      expect(searchAccessHistory).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 2, pageSize: 25 }),
      ),
    );
    expect(await screen.findByText("Página 2 de 2")).toBeInTheDocument();
  });

  it("shows the associated event in desktop and mobile history views", async () => {
    vi.mocked(searchAccessHistory).mockResolvedValue(
      pageResult([
        {
          ...record,
          eventAuthorizationId: 7,
          eventAuthorizationName: "Evento Fictício de Demonstração",
          eventVehicleRuleId: 9,
        },
      ]),
    );

    renderPage();

    expect(
      await screen.findAllByText("Evento Fictício de Demonstração"),
    ).toHaveLength(2);
    expect(screen.getAllByText("Evento:")).toHaveLength(2);
  });

  it("omits event details when the access has no named association", async () => {
    vi.mocked(searchAccessHistory).mockResolvedValue(
      pageResult([
        record,
        {
          ...record,
          eventAuthorizationId: 8,
          eventAuthorizationName: "   ",
          id: 11,
        },
      ]),
    );

    renderPage();

    await screen.findAllByText("DEM1A23");
    expect(screen.queryByText("Evento:")).not.toBeInTheDocument();
    expect(screen.queryByText("8")).not.toBeInTheDocument();
  });

  it.each<ProfileName>([
    "Porteiro",
    "Vigilante",
    "SetorTransporte",
    "Administrador",
  ])(
    "allows %s to inspect the complete record details",
    async (profileName) => {
      vi.mocked(searchAccessHistory).mockResolvedValue(
        pageResult([
          {
            ...record,
            eventAuthorizationName: "Evento Fictício",
            observation: "Observação fictícia do acesso.",
            vehicleType: "Motocicleta",
          },
        ]),
      );
      const user = userEvent.setup();
      const { container } = renderPage(profileName);

      const detailsButton = (
        await screen.findAllByRole("button", {
          name: /Ver detalhes do registro DEM1A23/,
        })
      )[0];
      await user.click(detailsButton);

      const dialog = screen.getByRole("dialog", {
        name: "Detalhes do registro",
      });
      expect(dialog).toHaveTextContent("DEM1A23");
      expect(dialog).toHaveTextContent("Motocicleta");
      expect(dialog).toHaveTextContent("Pessoa histórica fictícia");
      expect(dialog).toHaveTextContent("Atendimento fictício");
      expect(dialog).toHaveTextContent("Evento Fictício");
      expect(dialog).toHaveTextContent("Observação fictícia do acesso.");
      expect(
        within(dialog).getByRole("button", {
          name: "Fechar detalhes do registro",
        }),
      ).toHaveFocus();
      await expectNoSeriousAccessibilityViolations(container);

      await user.keyboard("{Escape}");
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      await waitFor(() => expect(detailsButton).toHaveFocus());
    },
  );

  it("opens the existing audited correction flow from record details", async () => {
    vi.mocked(searchAccessHistory).mockResolvedValue(pageResult([record]));
    const user = userEvent.setup();
    renderPage();

    const detailsButton = (
      await screen.findAllByRole("button", {
        name: /Ver detalhes do registro DEM1A23/,
      })
    )[0];
    await user.click(detailsButton);
    await user.click(
      within(
        screen.getByRole("dialog", { name: "Detalhes do registro" }),
      ).getByRole("button", { name: "Solicitar correção" }),
    );

    expect(
      screen.getByRole("dialog", { name: "Solicitar correção" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Objetivo")).toHaveValue(
      "Atendimento fictício",
    );
  });

  it.each<ProfileName>(["Porteiro", "Vigilante", "SetorTransporte"])(
    "allows %s to request correction without changing the effective row",
    async (profileName) => {
      vi.mocked(searchAccessHistory).mockResolvedValue(pageResult([record]));
      vi.mocked(submitCorrectionRequest).mockResolvedValue(pendingCorrection);
      const user = userEvent.setup();
      renderPage(profileName);
      await submitProposal(user);
      expect(
        await screen.findByText(/Solicitação #31: Pendente/),
      ).toBeInTheDocument();
      expect(screen.getAllByText(record.objective)).toHaveLength(2);
      expect(
        screen.queryByText(pendingCorrection.proposed.objective),
      ).not.toBeInTheDocument();
      expect(searchAccessHistory).toHaveBeenCalledTimes(1);
      expect(submitCorrectionRequest).toHaveBeenCalledExactlyOnceWith(10, {
        requestKey: correctionKey,
        original: pendingCorrection.original,
        proposed: pendingCorrection.proposed,
        justification: pendingCorrection.justification,
      });
      expect(correctAccessRecord).not.toHaveBeenCalled();
      expect(countAccessHistoryByCategory).toHaveBeenCalledTimes(1);
    },
  );
  const typeReason = "Tipo fictício errado na entrada";
  async function openTypeCorrection(profileName: ProfileName) {
    const user = userEvent.setup();
    renderPage(profileName);
    const details = (
      await screen.findAllByRole("button", {
        name: /Ver detalhes do registro DEM1A23/,
      })
    )[0];
    await user.click(details);
    await user.click(
      screen.getByRole("button", { name: /tipo do veículo DEM1A23$/ }),
    );
    const dialog = screen.getByRole("dialog", {
      name: "Corrigir tipo do veículo",
    });
    return { details, dialog, user };
  }
  async function sendType(user: ReturnType<typeof userEvent.setup>) {
    await selectFieldOption(
      user,
      screen.getByRole("combobox", { name: "Tipo correto" }),
      "Motocicleta",
    );
    await user.type(screen.getByLabelText("Motivo da correção"), typeReason);
    await user.click(screen.getByRole("button", { name: "Corrigir tipo" }));
  }

  it("lets Administrador consult records and requests without asking or deciding", async () => {
    vi.mocked(searchAccessHistory).mockResolvedValue(pageResult([record]));
    prepareReview();
    const user = userEvent.setup();
    renderPage("Administrador");
    await user.click(
      (await screen.findAllByRole("button", { name: /Ver detalhes/ }))[0],
    );
    expect(screen.getByRole("dialog")).toBeVisible();
    const actions = /Solicitar correção|Aprovar|Rejeitar|Cancelar pedido/;
    expect(
      screen.queryByRole("button", { name: actions }),
    ).not.toBeInTheDocument();
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Consultar pedidos" }));
    await user.click(
      await screen.findByRole("button", { name: "Ver solicitação #31" }),
    );
    expect(
      screen.getByRole("dialog", { name: "Solicitação #31" }),
    ).toHaveTextContent(pendingCorrection.justification);
    expect(
      screen.queryByRole("button", { name: actions }),
    ).not.toBeInTheDocument();
  });

  it.each<ProfileName>(["Porteiro", "Vigilante", "Administrador"])(
    "does not offer the type correction to %s",
    async (profileName) => {
      vi.mocked(searchAccessHistory).mockResolvedValue(pageResult([record]));
      const user = userEvent.setup();
      renderPage(profileName);
      await user.click(
        (await screen.findAllByRole("button", { name: /Ver detalhes/ }))[0],
      );
      expect(screen.getByRole("dialog")).toBeVisible();
      expect(
        screen.queryByRole("button", { name: /tipo do veículo/ }),
      ).not.toBeInTheDocument();
    },
  );

  it.each<ProfileName>(["SetorTransporte"])(
    "lets %s correct the type and updates every record of the vehicle",
    async (profileName) => {
      vi.mocked(searchAccessHistory).mockResolvedValue(
        pageResult([
          { ...record, vehicleType: "Van" },
          { ...record, id: 11, driverName: "Outra pessoa", vehicleType: "Van" },
          { ...record, id: 12, plate: "DEM2B34", vehicleId: 4 },
        ]),
      );
      vi.mocked(correctVehicleType).mockResolvedValue("Motocicleta");
      const { details, dialog, user } = await openTypeCorrection(profileName);
      expect(
        within(dialog).getByText("Van", { selector: "strong" }),
      ).toBeVisible();
      await sendType(user);

      expect(
        await screen.findByText(
          "Tipo do veículo DEM1A23 corrigido para Motocicleta.",
        ),
      ).toBeVisible();
      expect(correctVehicleType).toHaveBeenCalledExactlyOnceWith(3, {
        currentVehicleType: "Van",
        reason: typeReason,
        vehicleType: "Motocicleta",
      });
      await waitFor(() => expect(details).toHaveFocus());
      expect(searchAccessHistory).toHaveBeenCalledOnce();
      for (const [name, type] of [
        [/DEM1A23 de Outra pessoa/, "Motocicleta"],
        [/DEM2B34/, "Tipo de veículo não informado"],
      ] as const) {
        await user.click(
          screen
            .getAllByRole("button", { name })
            .find((item) => item.textContent?.includes("Ver detalhes"))!,
        );
        expect(
          within(screen.getByRole("dialog")).getByText(type),
        ).toBeVisible();
        await user.keyboard("{Escape}");
      }
    },
  );

  it.each([
    ["Caminhonete", "O tipo gravado agora é Caminhonete."],
    [undefined, "O tipo gravado continua não informado."],
  ])(
    "consults the same page again after a stale type (%s)",
    async (vehicleType, text) => {
      vi.mocked(searchAccessHistory).mockResolvedValue(pageResult([record]));
      vi.mocked(correctVehicleType).mockRejectedValue(new Error("stale"));
      vi.mocked(describeApiError).mockReturnValue({
        kind: "conflict",
        message: "O tipo mudou.",
        status: 409,
      });
      const { details, user } = await openTypeCorrection("SetorTransporte");
      await sendType(user);
      vi.mocked(searchAccessHistory).mockResolvedValue(
        pageResult([{ ...record, vehicleType }]),
      );
      await user.click(
        await screen.findByRole("button", { name: "Conferir tipo gravado" }),
      );
      expect(await screen.findByText(text, { exact: false })).toBeVisible();
      const [first, second] = vi.mocked(searchAccessHistory).mock.calls;
      expect(second).toEqual(first);
      expect(correctVehicleType).toHaveBeenCalledOnce();

      await user.click(screen.getByRole("button", { name: "Cancelar" }));
      await waitFor(() => expect(details).toHaveFocus());
    },
  );

  it("says when the vehicle left the consulted page", async () => {
    vi.mocked(searchAccessHistory).mockResolvedValue(pageResult([record]));
    vi.mocked(correctVehicleType).mockRejectedValue(new Error("network"));
    vi.mocked(describeApiError).mockReturnValue({
      kind: "network",
      message: "Sem rede.",
    });
    const { user } = await openTypeCorrection("SetorTransporte");
    await sendType(user);
    vi.mocked(searchAccessHistory).mockResolvedValue(pageResult([]));
    await user.click(
      await screen.findByRole("button", { name: "Conferir tipo gravado" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "O veículo não aparece mais nesta lista.",
    );
  });

  it("offers requests for both open and closed records", async () => {
    vi.mocked(searchAccessHistory).mockResolvedValue(
      pageResult([
        record,
        {
          ...record,
          id: 11,
          exitAtUtc: "2026-09-02T13:00:00Z",
          status: "Encerrado",
        },
      ]),
    );
    const user = userEvent.setup();
    renderPage();
    const controls = await screen.findAllByRole("button", {
      name: /Solicitar correção do registro/,
    });
    expect(controls).toHaveLength(4);
    await user.click(controls[1]);
    expect(
      await screen.findByRole("dialog", { name: "Solicitar correção" }),
    ).toHaveTextContent("Registro #11");
    expect(screen.queryByLabelText(/Horário/)).not.toBeInTheDocument();
  });
  it("keeps the current row during approval revalidation instead of applying proposed values locally", async () => {
    let resolve!: (value: PagedAccessRecords) => void;
    const pending = new Promise<PagedAccessRecords>((yes) => {
      resolve = yes;
    });
    vi.mocked(searchAccessHistory)
      .mockResolvedValueOnce(pageResult([record]))
      .mockReturnValueOnce(pending);
    prepareReview();
    const user = userEvent.setup();
    renderPage("SetorTransporte");
    await screen.findAllByText(record.plate);
    await approveRequest(user);
    await waitFor(() => expect(searchAccessHistory).toHaveBeenCalledTimes(2));
    expect(screen.getAllByText(record.objective)).toHaveLength(2);
    expect(
      screen.queryByText(pendingCorrection.proposed.objective),
    ).not.toBeInTheDocument();
    await act(async () =>
      resolve(pageResult([{ ...record, ...pendingCorrection.proposed }])),
    );
    expect(
      await screen.findAllByText(pendingCorrection.proposed.objective),
    ).toHaveLength(2);
    expect(decideCorrectionRequest).toHaveBeenCalledTimes(1);
  });
  it("revalidates applied filters and announces when an approved row is no longer in the results", async () => {
    vi.mocked(searchAccessHistory)
      .mockResolvedValueOnce(pageResult([record]))
      .mockResolvedValueOnce(pageResult([record]))
      .mockResolvedValueOnce(pageResult([]));
    prepareReview();
    const user = userEvent.setup();
    renderPage("SetorTransporte");
    await screen.findAllByText(record.plate);
    await user.click(screen.getByRole("button", { name: "Visitante" }));
    await waitFor(() => expect(searchAccessHistory).toHaveBeenCalledTimes(2));
    await approveRequest(user);
    const feedback = await screen.findByText(
      /não aparece no resultado consultado/,
    );
    await waitFor(() =>
      expect(
        feedback.closest("[tabindex] ") ?? feedback.closest("[tabindex]"),
      ).toHaveFocus(),
    );
    expect(searchAccessHistory).toHaveBeenLastCalledWith(
      expect.objectContaining({ categoryName: "Visitante", page: 1 }),
    );
    expect(screen.getByLabelText("Categoria")).toHaveTextContent("Visitante");
    expect(decideCorrectionRequest).toHaveBeenCalledTimes(1);
  });
  it("recounts every canonical category with applied filters after approval, ignoring unapplied drafts", async () => {
    vi.mocked(searchAccessHistory).mockResolvedValue(pageResult([record]));
    prepareReview();
    const user = userEvent.setup();
    renderPage("SetorTransporte");
    await screen.findAllByText(record.plate);
    // Pasted: typing would draw the whole screen again at each letter.
    await user.click(screen.getByLabelText("Condutor"));
    await user.paste("Filtro fictício aplicado");
    await user.click(screen.getByRole("button", { name: "Aplicar filtros" }));
    await waitFor(() => expect(searchAccessHistory).toHaveBeenCalledTimes(2));
    const applied = vi
      .mocked(countAccessHistoryByCategory)
      .mock.calls.at(-1)![0];
    await user.clear(screen.getByLabelText("Condutor"));
    await user.paste("Rascunho não aplicado");
    const countBefore = vi.mocked(countAccessHistoryByCategory).mock.calls
      .length;
    await approveRequest(user);
    await waitFor(() =>
      expect(countAccessHistoryByCategory).toHaveBeenCalledTimes(
        countBefore + 1,
      ),
    );
    expect(countAccessHistoryByCategory).toHaveBeenLastCalledWith(
      applied,
      generalAccessCategories,
    );
    expect(searchAccessHistory).toHaveBeenLastCalledWith(
      expect.objectContaining({
        driverName: "Filtro fictício aplicado",
        page: 1,
      }),
    );
    expect(screen.getByLabelText("Condutor")).toHaveValue(
      "Rascunho não aplicado",
    );
    expect(decideCorrectionRequest).toHaveBeenCalledTimes(1);
  });
  it("preserves a valid applied page after approval", async () => {
    const other = { ...record, id: 11 };
    vi.mocked(searchAccessHistory)
      .mockResolvedValueOnce(pageResult([other], 1, 2))
      .mockResolvedValueOnce(pageResult([record], 2, 2))
      .mockResolvedValueOnce(
        pageResult([{ ...record, ...pendingCorrection.proposed }], 2, 2),
      );
    prepareReview();
    const user = userEvent.setup();
    renderPage("SetorTransporte");
    await screen.findAllByText(record.plate);
    await user.click(screen.getByRole("button", { name: "2" }));
    await screen.findByText("Página 2 de 2");
    await approveRequest(user);
    await waitFor(() => expect(searchAccessHistory).toHaveBeenCalledTimes(3));
    expect(searchAccessHistory).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 2, pageSize: 25 }),
    );
    expect(await screen.findByText("Página 2 de 2")).toBeInTheDocument();
  });
  it("loads the last valid page when approval reduces pagination", async () => {
    vi.mocked(searchAccessHistory)
      .mockResolvedValueOnce(pageResult([record], 1, 2))
      .mockResolvedValueOnce(pageResult([record], 2, 2))
      .mockResolvedValueOnce(pageResult([], 2, 1))
      .mockResolvedValueOnce(
        pageResult([{ ...record, ...pendingCorrection.proposed }], 1, 1),
      );
    prepareReview();
    const user = userEvent.setup();
    renderPage("SetorTransporte");
    await screen.findAllByText(record.plate);
    await user.click(screen.getByRole("button", { name: "2" }));
    await screen.findByText("Página 2 de 2");
    await approveRequest(user);
    await waitFor(() => expect(searchAccessHistory).toHaveBeenCalledTimes(4));
    expect(searchAccessHistory).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 1 }),
    );
    expect(await screen.findByText("Página 1 de 1")).toBeInTheDocument();
    expect(decideCorrectionRequest).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(countAccessHistoryByCategory).toHaveBeenCalledTimes(2),
    );
  });
  it("reports a failed read after approval without repeating the decision", async () => {
    vi.mocked(searchAccessHistory)
      .mockResolvedValueOnce(pageResult([record]))
      .mockRejectedValueOnce(new Error("read fixture"));
    prepareReview();
    const user = userEvent.setup();
    renderPage("SetorTransporte");
    await screen.findAllByText(record.plate);
    await approveRequest(user);
    expect(
      await screen.findByText(/consulta dos registros não foi concluída/),
    ).toBeInTheDocument();
    expect(decideCorrectionRequest).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(countAccessHistoryByCategory).toHaveBeenCalledTimes(2),
    );
  });

  it("has no serious accessibility violations in the empty state", async () => {
    vi.mocked(searchAccessHistory).mockResolvedValue(pageResult([]));
    const { container } = renderPage();

    await screen.findByText("Nenhum registro encontrado");
    await expectNoSeriousAccessibilityViolations(container);
  });
});
