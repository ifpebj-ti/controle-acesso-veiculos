import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ConfirmationProvider } from "../components/ui/ConfirmationProvider";
import {
  type ProfileName,
  useAuthenticatedSession,
} from "../features/authentication";
import {
  authorizeInstitutionalDriver,
  deactivateInstitutionalDriver,
  listInstitutionalDrivers,
  type InstitutionalDriver,
} from "../features/institutional-drivers";
import {
  describeApiError,
  getApiValidationErrors,
} from "../services/api-errors";
import { expectNoSeriousAccessibilityViolations } from "../test/accessibility";
import { InstitutionalDriversPage } from "./InstitutionalDriversPage";

vi.mock("../features/authentication", () => ({
  useAuthenticatedSession: vi.fn(),
}));

vi.mock("../features/institutional-drivers", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("../features/institutional-drivers")>();
  return {
    ...original,
    authorizeInstitutionalDriver: vi.fn(),
    deactivateInstitutionalDriver: vi.fn(),
    listInstitutionalDrivers: vi.fn(),
  };
});

vi.mock("../services/api-errors", () => ({
  describeApiError: vi.fn(),
  getApiValidationErrors: vi.fn(),
}));

const driver: InstitutionalDriver = {
  authorizedAtUtc: "2026-09-04T12:00:00Z",
  authorizedById: 1,
  id: 4,
  name: "Motorista Fictício",
  personId: 8,
  updatedAtUtc: null,
  updatedById: null,
};

function renderPage(profileName: ProfileName = "Administrador") {
  vi.mocked(useAuthenticatedSession).mockReturnValue({
    completePasswordChange: vi.fn(),
    expiresAtUtc: "2026-09-06T22:00:00Z",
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
        <InstitutionalDriversPage />
      </MemoryRouter>
    </ConfirmationProvider>,
  );
}

describe("InstitutionalDriversPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(listInstitutionalDrivers).mockResolvedValue([driver]);
    vi.mocked(describeApiError).mockReturnValue({
      kind: "network",
      message: "Não foi possível consultar os motoristas.",
    });
    vi.mocked(getApiValidationErrors).mockReturnValue({});
  });

  it("allows operational profiles to confer drivers without maintenance actions", async () => {
    renderPage("Porteiro");

    expect(await screen.findByText(driver.name)).toBeInTheDocument();
    expect(
      screen.getByText("Consulta para conferência operacional"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Nova autorização" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Desativar autorização" }),
    ).not.toBeInTheDocument();
  });

  it("authorizes a driver without retaining the submitted document in the catalog", async () => {
    const created = { ...driver, id: 5, name: "Condutora de Teste" };
    vi.mocked(authorizeInstitutionalDriver).mockResolvedValue(created);
    const user = userEvent.setup();
    renderPage("SetorTransporte");
    await screen.findByText(driver.name);

    await user.click(screen.getByRole("button", { name: "Nova autorização" }));
    await user.type(screen.getByLabelText("Nome completo"), created.name);
    await user.type(screen.getByLabelText(/Tipo de documento/), "ID");
    await user.type(
      screen.getByLabelText(/Número do documento/),
      "DOC-FICTICIO",
    );
    await user.click(
      screen.getByRole("button", { name: "Autorizar motorista" }),
    );

    await waitFor(() =>
      expect(authorizeInstitutionalDriver).toHaveBeenCalledWith({
        documentNumber: "DOC-FICTICIO",
        documentType: "ID",
        name: created.name,
      }),
    );
    expect(
      await screen.findByText(
        "Motorista institucional autorizado com sucesso.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(created.name)).toBeInTheDocument();
    expect(screen.queryByText("DOC-FICTICIO")).not.toBeInTheDocument();
  });

  it("summarizes authorizations using only catalog data", async () => {
    renderPage("Administrador");

    await screen.findByText(driver.name);
    expect(
      screen.getByText("Mostrando 1 de 1 motorista(s)"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/CPF|CNH/)).not.toBeInTheDocument();
  });

  it("recovers the catalog after a failed request", async () => {
    vi.mocked(listInstitutionalDrivers).mockRejectedValueOnce(new Error());
    const user = userEvent.setup();
    renderPage();

    expect(
      await screen.findByText("Não foi possível consultar os motoristas."),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Tentar novamente" }));

    expect(await screen.findByText(driver.name)).toBeInTheDocument();
  });

  it("hides the catalog when the server denies access", async () => {
    vi.mocked(listInstitutionalDrivers).mockRejectedValue(new Error());
    vi.mocked(describeApiError).mockReturnValue({
      kind: "access-denied",
      message: "Seu perfil não pode consultar motoristas.",
    });
    renderPage("Porteiro");

    expect(
      await screen.findByText("Seu perfil não pode consultar motoristas."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
  });

  it("explains an empty catalog to a consultation profile", async () => {
    vi.mocked(listInstitutionalDrivers).mockResolvedValue([]);
    renderPage("Porteiro");

    expect(
      await screen.findByText(
        "O setor responsável ainda não disponibilizou motoristas ativos.",
      ),
    ).toBeInTheDocument();
  });

  it("associates a local document-pair error with the invalid field", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(driver.name);
    await user.click(screen.getByRole("button", { name: "Nova autorização" }));
    await user.type(screen.getByLabelText("Nome completo"), "Pessoa de Teste");
    await user.type(screen.getByLabelText(/Tipo de documento/), "ID");
    await user.click(
      screen.getByRole("button", { name: "Autorizar motorista" }),
    );

    const field = screen.getByLabelText(/Número do documento/);
    const error = await screen.findByText(
      "Informe o tipo e o número do documento juntos.",
    );
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(field).toHaveAttribute(
      "aria-describedby",
      "driver-documentNumber-error",
    );
    expect(error).toHaveAttribute("id", "driver-documentNumber-error");
    expect(authorizeInstitutionalDriver).not.toHaveBeenCalled();
  });

  it("associates a document error returned by the API with both fields", async () => {
    vi.mocked(authorizeInstitutionalDriver).mockRejectedValue(
      new Error("validation"),
    );
    vi.mocked(getApiValidationErrors).mockReturnValue({
      document: "Documento fictício inválido.",
    });
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(driver.name);
    await user.click(screen.getByRole("button", { name: "Nova autorização" }));
    await user.type(screen.getByLabelText("Nome completo"), "Pessoa de Teste");
    await user.type(screen.getByLabelText(/Tipo de documento/), "ID");
    await user.type(
      screen.getByLabelText(/Número do documento/),
      "DOC-FICTICIO",
    );
    await user.click(
      screen.getByRole("button", { name: "Autorizar motorista" }),
    );

    const typeField = screen.getByLabelText(/Tipo de documento/);
    const numberField = screen.getByLabelText(/Número do documento/);
    expect(
      await screen.findAllByText("Documento fictício inválido."),
    ).toHaveLength(2);
    expect(typeField).toHaveAttribute(
      "aria-describedby",
      "driver-documentType-error",
    );
    expect(numberField).toHaveAttribute(
      "aria-describedby",
      "driver-documentNumber-error",
    );
  });

  it("points to the field named by the API and ignores unknown ones", async () => {
    vi.mocked(authorizeInstitutionalDriver).mockRejectedValue(
      new Error("validation"),
    );
    vi.mocked(getApiValidationErrors).mockReturnValue({
      name: "Nome fictício recusado.",
      unknownField: "Campo que a tela não conhece.",
    });
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(driver.name);
    await user.click(screen.getByRole("button", { name: "Nova autorização" }));
    await user.type(screen.getByLabelText("Nome completo"), "Pessoa de Teste");
    await user.click(
      screen.getByRole("button", { name: "Autorizar motorista" }),
    );

    expect(
      await screen.findByText("Nome fictício recusado."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Nome completo")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(screen.queryByText(/não conhece/)).not.toBeInTheDocument();
  });

  it("removes an earlier success message before a later authorization fails", async () => {
    vi.mocked(authorizeInstitutionalDriver)
      .mockResolvedValueOnce({ ...driver, id: 5, name: "Primeira Pessoa" })
      .mockRejectedValueOnce(new Error("network"));
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(driver.name);

    await user.click(screen.getByRole("button", { name: "Nova autorização" }));
    await user.type(screen.getByLabelText("Nome completo"), "Primeira Pessoa");
    await user.click(
      screen.getByRole("button", { name: "Autorizar motorista" }),
    );
    expect(
      await screen.findByText(
        "Motorista institucional autorizado com sucesso.",
      ),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Nova autorização" }));
    expect(
      screen.queryByText("Motorista institucional autorizado com sucesso."),
    ).not.toBeInTheDocument();
    await user.type(screen.getByLabelText("Nome completo"), "Segunda Pessoa");
    await user.click(
      screen.getByRole("button", { name: "Autorizar motorista" }),
    );

    expect(
      await screen.findByText("Não foi possível consultar os motoristas."),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Motorista institucional autorizado com sucesso."),
    ).not.toBeInTheDocument();
  });

  it("blocks form actions while an authorization is pending", async () => {
    let resolveAuthorization:
      ((value: InstitutionalDriver) => void) | undefined;
    vi.mocked(authorizeInstitutionalDriver).mockReturnValue(
      new Promise((resolve) => {
        resolveAuthorization = resolve;
      }),
    );
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(driver.name);
    await user.click(screen.getByRole("button", { name: "Nova autorização" }));
    await user.type(screen.getByLabelText("Nome completo"), "Pessoa de Teste");
    await user.click(
      screen.getByRole("button", { name: "Autorizar motorista" }),
    );

    expect(
      await screen.findByRole("button", { name: "Autorizando…" }),
    ).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeDisabled();
    expect(
      screen.getAllByRole("button", { name: "Desativar autorização" })[0],
    ).toBeDisabled();
    expect(authorizeInstitutionalDriver).toHaveBeenCalledTimes(1);

    resolveAuthorization?.({ ...driver, id: 5, name: "Pessoa de Teste" });
    expect(
      await screen.findByText(
        "Motorista institucional autorizado com sucesso.",
      ),
    ).toBeInTheDocument();
  });

  it("requires confirmation before deactivating an authorization", async () => {
    vi.mocked(deactivateInstitutionalDriver).mockResolvedValue();
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(driver.name);

    await user.click(
      screen.getByRole("button", { name: "Desativar autorização" }),
    );

    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent(driver.name);
    await user.click(
      within(dialog).getByRole("button", { name: "Desativar autorização" }),
    );
    await waitFor(() =>
      expect(deactivateInstitutionalDriver).toHaveBeenCalledWith(driver.id),
    );
    expect(
      await screen.findByText(
        `Autorização de ${driver.name} desativada com sucesso.`,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(driver.name)).not.toBeInTheDocument();
  });

  it("distinguishes a failed query from a successful empty catalog and retries", async () => {
    vi.mocked(listInstitutionalDrivers)
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce([]);
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível consultar os motoristas.",
    );
    expect(
      screen.queryByText("0 motorista(s) autorizado(s)"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText("Nenhum motorista autorizado"),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(
      await screen.findByText("0 motorista(s) autorizado(s)"),
    ).toBeInTheDocument();
    expect(screen.getByText("Nenhum motorista autorizado")).toBeInTheDocument();
  });

  it("presents an explicit access-denied state", async () => {
    vi.mocked(listInstitutionalDrivers).mockRejectedValue(
      new Error("forbidden"),
    );
    vi.mocked(describeApiError).mockReturnValue({
      kind: "access-denied",
      message: "Você não possui permissão para consultar motoristas.",
    });
    renderPage();

    expect(
      await screen.findByText(
        "Você não possui permissão para consultar motoristas.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(driver.name)).not.toBeInTheDocument();
  });

  it("filters authorized names and distinguishes no match from an empty catalog", async () => {
    vi.mocked(listInstitutionalDrivers).mockResolvedValue([
      driver,
      { ...driver, id: 9, name: "Pessoa de Ensaio" },
    ]);
    const user = userEvent.setup();
    renderPage("Vigilante");
    await screen.findByText(driver.name);

    const search = screen.getByPlaceholderText("Nome do motorista");
    await user.type(search, "  FICTÍCIO  ");
    expect(screen.getByText(driver.name)).toBeVisible();
    expect(screen.queryByText("Pessoa de Ensaio")).not.toBeInTheDocument();

    await user.clear(search);
    await user.type(search, "fora do catálogo");
    expect(
      screen.getByText("Nenhum motorista corresponde à busca"),
    ).toBeVisible();
    expect(
      screen.queryByText("Nenhum motorista autorizado"),
    ).not.toBeInTheDocument();
    expect(listInstitutionalDrivers).toHaveBeenCalledOnce();
  });

  it("cancels deactivation without changing the catalog", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(driver.name);

    await user.click(
      screen.getByRole("button", { name: "Desativar autorização" }),
    );
    const dialog = await screen.findByRole("alertdialog");
    await user.keyboard("{Escape}");

    expect(dialog).not.toBeInTheDocument();
    expect(deactivateInstitutionalDriver).not.toHaveBeenCalled();
    expect(screen.getByText(driver.name)).toBeVisible();
  });

  it("keeps the existing authorization on a transient failure and allows an explicit retry", async () => {
    vi.mocked(deactivateInstitutionalDriver)
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce();
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(driver.name);

    async function confirmDeactivation() {
      await user.click(
        screen.getByRole("button", { name: "Desativar autorização" }),
      );
      const dialog = await screen.findByRole("alertdialog");
      await user.click(
        within(dialog).getByRole("button", { name: "Desativar autorização" }),
      );
    }

    await confirmDeactivation();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível consultar os motoristas.",
    );
    expect(screen.getByText(driver.name)).toBeVisible();
    expect(deactivateInstitutionalDriver).toHaveBeenCalledOnce();

    await confirmDeactivation();
    const notice = await screen.findByText(
      `Autorização de ${driver.name} desativada com sucesso.`,
    );
    expect(screen.queryByText(driver.name)).not.toBeInTheDocument();
    expect(deactivateInstitutionalDriver).toHaveBeenCalledTimes(2);
    await user.click(screen.getByRole("button", { name: "Fechar mensagem" }));
    expect(notice).not.toBeInTheDocument();
  });

  it("hides loaded driver data and authorization controls when a new authorization is denied", async () => {
    vi.mocked(authorizeInstitutionalDriver).mockRejectedValueOnce(
      new Error("forbidden"),
    );
    vi.mocked(describeApiError).mockReturnValue({
      kind: "access-denied",
      status: 403,
      message: "A autorização foi recusada para o perfil atual.",
    });
    const user = userEvent.setup();
    renderPage("SetorTransporte");
    await screen.findByText(driver.name);

    await user.click(screen.getByRole("button", { name: "Nova autorização" }));
    await user.type(screen.getByLabelText("Nome completo"), "Pessoa de Teste");
    await user.click(
      screen.getByRole("button", { name: "Autorizar motorista" }),
    );

    expect(
      await screen.findByText(
        "A autorização foi recusada para o perfil atual.",
      ),
    ).toBeVisible();
    expect(screen.queryByText(driver.name)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Nova autorização" }),
    ).not.toBeInTheDocument();
  });

  it("hides loaded driver data when a confirmed deactivation is denied", async () => {
    vi.mocked(deactivateInstitutionalDriver).mockRejectedValueOnce(
      new Error("forbidden"),
    );
    vi.mocked(describeApiError).mockReturnValue({
      kind: "access-denied",
      status: 403,
      message: "A desativação foi recusada para o perfil atual.",
    });
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(driver.name);

    await user.click(
      screen.getByRole("button", { name: "Desativar autorização" }),
    );
    const dialog = await screen.findByRole("alertdialog");
    await user.click(
      within(dialog).getByRole("button", { name: "Desativar autorização" }),
    );

    expect(
      await screen.findByText(
        "A desativação foi recusada para o perfil atual.",
      ),
    ).toBeVisible();
    expect(screen.queryByText(driver.name)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Desativar autorização" }),
    ).not.toBeInTheDocument();
  });

  it("has no serious or critical automated accessibility violations", async () => {
    const { container } = renderPage();
    await screen.findByText(driver.name);
    await expectNoSeriousAccessibilityViolations(container);
  });
});
