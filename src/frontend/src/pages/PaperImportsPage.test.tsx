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

import { useAuthenticatedSession } from "../features/authentication";
import {
  searchPaperImports,
  type PaperImportPage,
} from "../features/paper-reconciliation/paperImportService";
import {
  listPaperIncidents,
  registerPaperIncident,
  reviewPaperImport,
} from "../features/paper-reconciliation/paperReconciliationService";
import { forgetPaperIntents } from "../features/paper-reconciliation/usePaperIntent";
import { expectNoSeriousAccessibilityViolations } from "../test/accessibility";
import {
  apiFailure,
  networkFailure,
  paperIncident,
  paperSession,
} from "../test/paper";
import { PaperImportsPage } from "./PaperImportsPage";

vi.mock("../features/authentication", () => ({
  useAuthenticatedSession: vi.fn(),
}));
vi.mock(
  "../features/paper-reconciliation/paperReconciliationService",
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import("../features/paper-reconciliation/paperReconciliationService")
    >()),
    listPaperIncidents: vi.fn(),
    registerPaperIncident: vi.fn(),
    reviewPaperImport: vi.fn(),
  }),
);
vi.mock(
  "../features/paper-reconciliation/paperImportService",
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import("../features/paper-reconciliation/paperImportService")
    >()),
    searchPaperImports: vi.fn(),
  }),
);

const session: ReturnType<typeof useAuthenticatedSession> = {
  completePasswordChange: vi.fn(),
  expiresAtUtc: null,
  login: vi.fn(),
  logout: vi.fn(),
  restoreExternalSession: vi.fn(),
  sessionEndReason: null,
  sessionNotice: null,
  status: "authenticated",
  user: {
    id: 1,
    email: "fixture@example.test",
    profileName: "Porteiro",
    requiresPasswordChange: false,
  },
};
const page: PaperImportPage = {
  items: [
    {
      accessRecordId: 9,
      incidentId: paperIncident.incidentId,
      importedById: 7,
      reviewedById: null,
      lineNumber: 5,
      importedAtUtc: "2026-12-05T14:00:00Z",
      observedEntryAtUtc: "2026-12-05T13:00:00Z",
      observedExitAtUtc: null,
      reviewStatus: "Pendente",
      reviewReason: null,
      reviewedAtUtc: null,
      driverName: "Pessoa fictícia",
      plate: "ABC1D23",
      justification: "Importação fictícia",
      paperAuthorReference: "Autor da folha de ensaio",
      paperReference: "Folha fictícia 12",
      categoryName: "Visitante",
      objective: "Entrega fictícia",
      vehicleType: "Automóvel",
      paperVehicleType: "Automóvel",
      observation: null,
      eventAuthorizationName: null,
      importedByName: "Operador fictício",
      reviewedByName: null,
      correctedFields: [],
    },
  ],
  page: 1,
  pageSize: 25,
  totalCount: 26,
};

const fact = (label: string) =>
  screen.getByText(label, { selector: "dt" }).nextSibling as HTMLElement;

describe("PaperImportsPage", () => {
  beforeEach(() => {
    forgetPaperIntents();
    vi.mocked(searchPaperImports).mockReset();
    vi.mocked(reviewPaperImport).mockReset();
    vi.mocked(registerPaperIncident).mockReset();
    vi.mocked(listPaperIncidents).mockReset().mockResolvedValue([]);
    vi.mocked(useAuthenticatedSession).mockReturnValue(session);
  });

  it("displays the original time separately from import time and filters from page one", async () => {
    vi.mocked(searchPaperImports)
      .mockResolvedValueOnce(page)
      .mockResolvedValueOnce({ ...page, page: 2 })
      .mockResolvedValueOnce({ ...page, items: [], totalCount: 0 });
    const user = userEvent.setup();
    render(<PaperImportsPage />, { wrapper: MemoryRouter });

    expect(await screen.findByText("Pendente · Linha 5")).toBeVisible();
    expect(fact("Entrada")).toHaveTextContent(/10:00$/);
    expect(fact("Saída")).toHaveTextContent("Não anotada");
    expect(
      screen.getByText(/Digitada em .*11:00 por Operador fictício/),
    ).toBeVisible();
    // Nothing to compare here, so what was left empty stays out.
    expect(screen.queryByText("Evento")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Próxima" }));
    expect(await screen.findByText("Página 2 · 26 registros")).toBeVisible();
    expect(searchPaperImports).toHaveBeenLastCalledWith(
      2,
      {},
      expect.any(AbortSignal),
    );

    await user.selectOptions(
      screen.getByLabelText("Situação da conferência"),
      "Recusada",
    );
    expect(
      await screen.findByText("Nenhum registro em papel aqui"),
    ).toBeVisible();
    expect(searchPaperImports).toHaveBeenLastCalledWith(
      1,
      { status: "Recusada" },
      expect.any(AbortSignal),
    );
  });

  it("discards the previous identity request when the session changes", async () => {
    let finishPrevious!: (data: PaperImportPage) => void;
    vi.mocked(searchPaperImports)
      .mockReturnValueOnce(
        new Promise((resolve) => {
          finishPrevious = resolve;
        }),
      )
      .mockResolvedValueOnce({ ...page, items: [], totalCount: 0 });
    const view = render(<PaperImportsPage />, { wrapper: MemoryRouter });

    vi.mocked(useAuthenticatedSession).mockReturnValue({
      ...session,
      user: { ...session.user, id: 2, profileName: "SetorTransporte" },
    });
    view.rerender(<PaperImportsPage />);
    expect(
      await screen.findByText("Nada aguardando conferência"),
    ).toBeVisible();

    await act(async () => finishPrevious(page));
    expect(screen.queryByText("Pendente · Linha 5")).not.toBeInTheDocument();
    expect(vi.mocked(searchPaperImports).mock.calls[0][2].aborted).toBe(true);
  });

  it("uses the singular form for a single transcription", async () => {
    vi.mocked(searchPaperImports).mockResolvedValueOnce({
      ...page,
      totalCount: 1,
    });
    render(<PaperImportsPage />, { wrapper: MemoryRouter });
    expect(await screen.findByText("Página 1 · 1 registro")).toBeVisible();
  });

  it("allows retrying the current page after a failure", async () => {
    vi.mocked(searchPaperImports)
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(page);
    render(<PaperImportsPage />, { wrapper: MemoryRouter });
    expect(await screen.findByRole("alert")).toBeVisible();

    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(await screen.findByText("Pendente · Linha 5")).toBeVisible();
    expect(searchPaperImports).toHaveBeenCalledTimes(2);
  });
});

describe("PaperImportsPage for who checks the sheets", () => {
  const receipt = {
    accessRecordId: 9,
    importedAtUtc: "2026-12-05T14:00:00Z",
    reviewStatus: "Conferida" as const,
  };
  const empty = { ...page, items: [], totalCount: 0 };
  const own = {
    ...page.items[0],
    accessRecordId: 10,
    importedById: 1,
    lineNumber: 6,
  };

  async function renderManager(items = page.items) {
    vi.mocked(searchPaperImports).mockResolvedValueOnce({ ...page, items });
    vi.mocked(listPaperIncidents).mockResolvedValue([paperIncident]);
    const view = render(<PaperImportsPage />, { wrapper: MemoryRouter });
    await screen.findByText("Pendente · Linha 5");
    return view;
  }

  beforeEach(() => {
    forgetPaperIntents();
    vi.mocked(searchPaperImports).mockReset().mockResolvedValue(empty);
    vi.mocked(reviewPaperImport).mockReset();
    vi.mocked(registerPaperIncident).mockReset();
    vi.mocked(listPaperIncidents).mockReset().mockResolvedValue([]);
    vi.mocked(useAuthenticatedSession).mockReturnValue(
      paperSession("SetorTransporte"),
    );
  });

  it("starts with the pending lines and never offers the own line", async () => {
    const { container } = await renderManager([page.items[0], own]);
    expect(searchPaperImports).toHaveBeenCalledWith(
      1,
      { status: "Pendente" },
      expect.any(AbortSignal),
    );
    expect(
      screen.getAllByRole("button", { name: "Confere com a folha" }),
    ).toHaveLength(1);
    expect(screen.getByText(/Outra pessoa precisa conferir/)).toBeVisible();
    expect(screen.getByText(/por Operador fictício/)).toBeVisible();
    expect(screen.getByText(/por você/)).toBeVisible();
    await expectNoSeriousAccessibilityViolations(container);
  });

  it("confirms a line with the suggested text and reads the list again", async () => {
    vi.mocked(reviewPaperImport).mockResolvedValueOnce(receipt);
    const user = userEvent.setup();
    await renderManager();
    await user.click(
      screen.getByRole("button", { name: "Confere com a folha" }),
    );
    const confirm = screen.getByRole("button", {
      name: "Confirmar que confere",
    });
    expect(fireEvent.keyDown(confirm, { key: "Enter", repeat: true })).toBe(
      false,
    );
    await user.keyboard("{Enter}");
    const notice = await screen.findByText(
      "Linha 5, Pessoa fictícia: conferida.",
    );
    expect(notice.closest('[role="status"]')).toHaveFocus();
    expect(reviewPaperImport).toHaveBeenCalledWith(9, {
      accept: true,
      reason: "Conferido com o papel: Folha fictícia 12, linha 5.",
    });
    expect(
      await screen.findByText("Nada aguardando conferência"),
    ).toBeVisible();
  });

  it("asks what is different before refusing", async () => {
    vi.mocked(reviewPaperImport).mockResolvedValueOnce({
      ...receipt,
      reviewStatus: "Recusada",
    });
    const user = userEvent.setup();
    await renderManager();
    await user.click(screen.getByRole("button", { name: "Não confere" }));
    const reason = screen.getByLabelText(/O que está diferente/);
    expect(reason).toHaveFocus();
    await user.type(reason, "curto");
    const confirm = screen.getByRole("button", {
      name: "Confirmar que não confere",
    });
    await user.click(confirm);
    expect(await screen.findByText(/pelo menos 10 letras/)).toBeVisible();
    expect(reason).toHaveFocus();
    expect(reviewPaperImport).not.toHaveBeenCalled();
    await user.type(reason, " demais na folha");
    await user.click(confirm);
    expect(await screen.findByText(/recusada. O registro/)).toBeVisible();
    expect(reviewPaperImport).toHaveBeenCalledWith(9, {
      accept: false,
      reason: "curto demais na folha",
    });
  });

  it("repeats an uncertain decision without letting it change", async () => {
    vi.mocked(reviewPaperImport)
      .mockRejectedValueOnce(networkFailure())
      .mockResolvedValueOnce({ ...receipt, reviewStatus: "Recusada" });
    const user = userEvent.setup();
    const view = await renderManager();
    await user.click(screen.getByRole("button", { name: "Não confere" }));
    await user.type(
      screen.getByLabelText(/O que está diferente/),
      "Placa diferente na folha.",
    );
    await user.click(
      screen.getByRole("button", { name: "Confirmar que não confere" }),
    );
    expect(await screen.findByText(/se a decisão foi salva/)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Voltar" })).toBeNull();
    view.unmount();

    await renderManager();
    expect(screen.getByLabelText(/O que está diferente/)).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await screen.findByText(/recusada. O registro/);
    const [first, second] = vi.mocked(reviewPaperImport).mock.calls;
    expect(second).toEqual(first);
  });

  it.each([
    [403, {}, /Seu perfil não pode decidir/, "Confirmar que confere"],
    [
      403,
      { code: "paper_self_review" },
      /Você digitou esta linha/,
      "Confirmar que confere",
    ],
    [429, {}, /Espere um minuto/, "Confirmar que confere"],
    [404, {}, /não foi encontrada/, "Atualizar a lista"],
    [
      409,
      { code: "paper_review_already_decided" },
      /já tem decisão/,
      "Atualizar a lista",
    ],
  ])("explains a refused decision, %i", async (status, data, text, next) => {
    vi.mocked(reviewPaperImport).mockRejectedValue(apiFailure(status, data));
    const user = userEvent.setup();
    await renderManager();
    await user.click(
      screen.getByRole("button", { name: "Confere com a folha" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Confirmar que confere" }),
    );
    expect(await screen.findByText(text)).toBeVisible();
    expect(screen.getByLabelText(/Observação da conferência/)).toHaveValue(
      "Conferido com o papel: Folha fictícia 12, linha 5.",
    );
    await user.click(screen.getByRole("button", { name: next }));
    if (next === "Atualizar a lista")
      expect(
        await screen.findByText("Nada aguardando conferência"),
      ).toBeVisible();
    else expect(reviewPaperImport).toHaveBeenCalledTimes(2);
  });

  it("goes back without deciding", async () => {
    const user = userEvent.setup();
    await renderManager();
    await user.click(
      screen.getByRole("button", { name: "Confere com a folha" }),
    );
    await user.click(screen.getByRole("button", { name: "Voltar" }));
    expect(screen.getByRole("button", { name: "Não confere" })).toBeVisible();
    expect(reviewPaperImport).not.toHaveBeenCalled();
  });

  it("shows who decided and why", async () => {
    vi.mocked(searchPaperImports).mockResolvedValueOnce({
      ...page,
      items: [
        {
          ...own,
          observedExitAtUtc: "2026-12-05T13:30:00Z",
          plate: null,
          reviewReason: "Placa diferente na folha.",
          reviewStatus: "Recusada",
          reviewedAtUtc: "2026-12-05T15:00:00Z",
          reviewedById: 3,
          reviewedByName: "Gestora fictícia",
        },
        {
          ...own,
          accessRecordId: 11,
          reviewReason: "Conferida com a folha.",
          reviewStatus: "Conferida",
          reviewedAtUtc: "2026-12-05T15:00:00Z",
          reviewedById: 4,
        },
        {
          ...page.items[0],
          accessRecordId: 12,
          reviewReason: "Conferida pela mesma pessoa que lê.",
          reviewStatus: "Conferida",
          reviewedAtUtc: "2026-12-05T15:00:00Z",
          reviewedById: 1,
        },
      ],
    });
    render(<PaperImportsPage />, { wrapper: MemoryRouter });
    expect(
      await screen.findByText(
        /Decisão em .* por Gestora fictícia\. Motivo: Placa diferente na folha\./,
      ),
    ).toBeVisible();
    // The API keeps the name from Porteiro and Vigilante.
    expect(
      screen.getByText(/Decisão em [^p]*\. Motivo: Conferida com a folha\./),
    ).toBeVisible();
    expect(screen.getByText(/Decisão em .* por você\. Motivo/)).toBeVisible();
    expect(screen.queryByText(/usuário nº/)).not.toBeInTheDocument();
    expect(screen.getAllByText("Saída")[0].nextSibling).toHaveTextContent(
      /10:30$/,
    );
    expect(screen.getByText("Sem placa")).toBeVisible();
  });

  it("shows every field of the line and warns where the sheet may differ", async () => {
    await renderManager([
      {
        ...page.items[0],
        correctedFields: ["objective"],
        eventAuthorizationName: "Feira fictícia",
      },
    ]);
    for (const [label, value] of [
      ["Categoria", "Visitante"],
      ["Evento", "Feira fictícia"],
      ["Objetivo", "Entrega fictícia"],
      ["Observação", "Não informada"],
      ["Quem anotou", "Autor da folha de ensaio"],
      ["Tipo do veículo", "Automóvel"],
    ])
      expect(fact(label)).toHaveTextContent(value);
    expect(fact("Objetivo").nextSibling).toHaveTextContent(
      /Corrigido depois da digitação/,
    );
    expect(fact("Categoria").nextSibling).toBeNull();
    expect(fact("Tipo do veículo").nextSibling).toBeNull();
    expect(screen.queryByText(/não muda o cadastro/)).not.toBeInTheDocument();
  });

  it("shows both types when the sheet and the register differ", async () => {
    await renderManager([
      { ...page.items[0], paperVehicleType: "Van" },
      {
        ...page.items[0],
        accessRecordId: 10,
        lineNumber: 6,
        paperVehicleType: "Micro-ônibus",
        vehicleType: null,
      },
    ]);
    const [stored, missing] = screen
      .getAllByRole("listitem")
      .filter((line) => within(line).queryByText("Tipo no cadastro"));
    const value = (line: HTMLElement, label: string) =>
      within(line).getByText(label, { selector: "dt" }).nextSibling;
    expect(value(stored, "Tipo escrito na folha")).toHaveTextContent(/^Van$/);
    expect(value(stored, "Tipo no cadastro")).toHaveTextContent(/^Automóvel$/);
    expect(within(stored).getByText("Diferente da folha")).toBeVisible();
    expect(within(stored).queryByText("Tipo do veículo")).toBeNull();
    expect(
      within(stored).getByText(/não muda o cadastro.*“Corrigir tipo”/),
    ).toBeVisible();
    expect(
      within(stored).getByRole("link", { name: "Histórico de acessos" }),
    ).toHaveAttribute("href", "/acessos/historico");
    expect(value(missing, "Tipo no cadastro")).toHaveTextContent(
      "Não informado",
    );
    expect(within(missing).getByText(/“Informar tipo”/)).toBeVisible();
    // Reading the difference never changes the register.
    expect(reviewPaperImport).not.toHaveBeenCalled();
  });

  it("treats the same type with other capital letters as equal", async () => {
    await renderManager([{ ...page.items[0], paperVehicleType: "AUTOMÓVEL " }]);
    expect(fact("Tipo do veículo")).toHaveTextContent(/^Automóvel$/);
    expect(screen.queryByText("Tipo no cadastro")).not.toBeInTheDocument();
  });

  it("says when only the registered type is known", async () => {
    await renderManager([{ ...page.items[0], paperVehicleType: null }]);
    expect(fact("Tipo do veículo")).toHaveTextContent(/^Automóvel$/);
    expect(fact("Tipo do veículo").nextSibling).toHaveTextContent(
      "Vem do cadastro. Não há tipo da folha guardado.",
    );
    expect(screen.queryByText("Diferente da folha")).not.toBeInTheDocument();
  });

  it.each(["Porteiro", "Vigilante", "Administrador"] as const)(
    "shows the difference to %s without the correction path",
    async (profileName) => {
      vi.mocked(useAuthenticatedSession).mockReturnValue(
        paperSession(profileName),
      );
      vi.mocked(searchPaperImports).mockResolvedValue({
        ...page,
        items: [{ ...page.items[0], paperVehicleType: "Van" }],
      });
      render(<PaperImportsPage />, { wrapper: MemoryRouter });
      expect(await screen.findByText("Tipo escrito na folha")).toBeVisible();
      expect(fact("Tipo no cadastro")).toHaveTextContent("Automóvel");
      expect(screen.queryByText(/não muda o cadastro/)).not.toBeInTheDocument();
    },
  );

  it("shows what was left empty while comparing", async () => {
    await renderManager([
      {
        ...page.items[0],
        correctedFields: ["observation"],
        paperVehicleType: null,
        vehicleType: null,
      },
    ]);
    expect(fact("Evento")).toHaveTextContent("Não informado");
    expect(fact("Tipo do veículo")).toHaveTextContent("Não informado");
    expect(fact("Tipo do veículo").nextSibling).toBeNull();
    expect(fact("Observação").nextSibling).toHaveTextContent(/Corrigido/);
  });

  it("filters one sheet from page one and keeps the status", async () => {
    const user = userEvent.setup();
    await renderManager();
    await user.click(screen.getByRole("button", { name: "Próxima" }));
    await user.selectOptions(
      screen.getByLabelText("Folha"),
      paperIncident.incidentId,
    );
    await waitFor(() =>
      expect(searchPaperImports).toHaveBeenLastCalledWith(
        1,
        { incidentId: paperIncident.incidentId, status: "Pendente" },
        expect.any(AbortSignal),
      ),
    );
    await user.selectOptions(screen.getByLabelText("Folha"), "Todas");
    await waitFor(() =>
      expect(searchPaperImports).toHaveBeenLastCalledWith(
        1,
        { incidentId: undefined, status: "Pendente" },
        expect.any(AbortSignal),
      ),
    );
    expect(screen.getByText(/digitada até a linha 2/)).toBeVisible();
  });

  it("returns to the last page when the decision emptied this one", async () => {
    vi.mocked(searchPaperImports)
      .mockResolvedValueOnce(page)
      .mockResolvedValueOnce({ ...page, page: 2 })
      .mockResolvedValueOnce({ ...page, items: [], page: 2, totalCount: 25 })
      .mockResolvedValueOnce({ ...page, totalCount: 25 });
    vi.mocked(reviewPaperImport).mockResolvedValueOnce(receipt);
    const user = userEvent.setup();
    render(<PaperImportsPage />, { wrapper: MemoryRouter });
    await user.click(await screen.findByRole("button", { name: "Próxima" }));
    await screen.findByText("Página 2 · 26 registros");
    await user.click(
      screen.getByRole("button", { name: "Confere com a folha" }),
    );
    await user.keyboard("{Enter}");
    expect(await screen.findByText("Página 1 · 25 registros")).toBeVisible();
    await user.selectOptions(
      screen.getByLabelText("Situação da conferência"),
      "Pendente",
    );
    expect(searchPaperImports).toHaveBeenCalledTimes(4);
  });

  it("registers a sheet with the period without the system", async () => {
    vi.mocked(registerPaperIncident)
      .mockRejectedValueOnce(networkFailure())
      .mockResolvedValueOnce(paperIncident);
    const user = userEvent.setup();
    render(<PaperImportsPage />, { wrapper: MemoryRouter });
    await screen.findByText("Nenhuma folha cadastrada ainda.");
    await user.click(screen.getByRole("button", { name: "Cadastrar folha" }));
    const form = within(screen.getByRole("form", { name: "Cadastrar folha" }));
    expect(form.getByLabelText(/Identificação/)).toHaveFocus();
    await user.type(form.getByLabelText(/Identificação/), "Folha fictícia 12");
    await user.type(form.getByLabelText(/Dia em que o/), "2026-12-24");
    expect(form.getByLabelText(/Dia em que voltou/)).toHaveValue("2026-12-24");
    await user.type(form.getByLabelText(/Hora em que parou/), "0900");
    await user.type(form.getByLabelText(/Hora em que voltou/), "0700");
    await user.click(form.getByRole("button", { name: "Salvar folha" }));
    expect(await form.findByText(/fim ficou antes do começo/)).toBeVisible();
    expect(registerPaperIncident).not.toHaveBeenCalled();

    await user.clear(form.getByLabelText(/Hora em que parou/));
    await user.type(form.getByLabelText(/Hora em que parou/), "0700");
    await user.clear(form.getByLabelText(/Hora em que voltou/));
    await user.type(form.getByLabelText(/Hora em que voltou/), "0900");
    await user.click(form.getByRole("button", { name: "Salvar folha" }));
    expect(await form.findByText(/se a folha foi cadastrada/)).toBeVisible();
    expect(form.getByLabelText(/Hora em que voltou/)).toBeDisabled();
    await user.click(form.getByRole("button", { name: "Tentar de novo" }));

    expect(await screen.findByText(/Cadastrada: Folha/)).toBeVisible();
    const [first, second] = vi.mocked(registerPaperIncident).mock.calls;
    expect(first[1]).toEqual({
      endedAt: "2026-12-24T09:00:00-03:00",
      paperReference: "Folha fictícia 12",
      startedAt: "2026-12-24T07:00:00-03:00",
    });
    expect(second).toEqual(first);
    expect(
      screen.getByRole("link", { name: /Digitar linhas da folha/ }),
    ).toHaveAttribute(
      "href",
      `/contingencia/transcricoes/nova?folha=${paperIncident.incidentId}`,
    );
  });

  it("keeps a sheet refused by the server and accepts no future time", async () => {
    vi.mocked(registerPaperIncident).mockRejectedValue(
      apiFailure(400, {
        errors: {
          paperReference: ["Referência recusada."],
          period: ["Período recusado."],
        },
      }),
    );
    const user = userEvent.setup();
    render(<PaperImportsPage />, { wrapper: MemoryRouter });
    await user.click(
      await screen.findByRole("button", { name: "Cadastrar folha" }),
    );
    await user.type(screen.getByLabelText(/Identificação/), "Folha 13");
    await user.type(screen.getByLabelText(/Dia em que o/), "2026-12-24");
    await user.type(screen.getByLabelText(/Hora em que parou/), "0700");
    await user.type(screen.getByLabelText(/Hora em que voltou/), "0900");
    const end = screen.getByLabelText(/Dia em que voltou/);
    await user.clear(end);
    await user.type(end, "2099-12-24");
    await user.click(screen.getByRole("button", { name: "Salvar folha" }));
    expect(await screen.findByText(/não pode ser no futuro/)).toBeVisible();
    await user.clear(end);
    await user.type(end, "2026-12-24");
    await user.click(screen.getByRole("button", { name: "Salvar folha" }));
    expect((await screen.findAllByText("Período recusado.")).length).toBe(1);
    expect(screen.getByLabelText(/Identificação/)).toHaveValue("Folha 13");
    await user.click(screen.getByRole("button", { name: "Fechar" }));
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Cadastrar folha" }),
      ).toHaveFocus(),
    );
  });

  it("shows the latest sheets first and the others on request", async () => {
    vi.mocked(listPaperIncidents)
      .mockRejectedValueOnce(networkFailure())
      .mockResolvedValueOnce(
        [1, 2, 3].map((index) => ({
          ...paperIncident,
          incidentId: `${index}1111111-1111-4111-8111-111111111111`,
          paperReference: `Folha fictícia ${index}`,
        })),
      );
    const user = userEvent.setup();
    render(<PaperImportsPage />, { wrapper: MemoryRouter });
    await user.click(
      await screen.findByRole("button", { name: "Buscar folhas de novo" }),
    );
    expect(await screen.findByText("Folha fictícia 2")).toBeVisible();
    expect(screen.queryByText("Folha fictícia 3")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ver todas (3)" }));
    expect(screen.getByText("Folha fictícia 3")).toBeVisible();
  });

  it("lets Administrador follow the queue and the sheets without changing them", async () => {
    vi.mocked(useAuthenticatedSession).mockReturnValue(
      paperSession("Administrador"),
    );
    await renderManager();
    expect(
      await screen.findByRole("heading", { name: "Folhas cadastradas" }),
    ).toBeVisible();
    expect(
      await screen.findByRole("list", { name: "Registros encontrados" }),
    ).toBeVisible();
    expect(searchPaperImports).toHaveBeenCalledWith(
      1,
      { incidentId: undefined, status: "Pendente" },
      expect.anything(),
    );
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", {
        name: /Cadastrar folha|Confere|Não confere|Recusar|Conferir/,
      }),
    ).not.toBeInTheDocument();
  });
});
