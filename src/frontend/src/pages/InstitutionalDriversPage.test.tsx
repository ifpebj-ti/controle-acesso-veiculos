import { act, render, screen, waitFor, within } from "@testing-library/react";
import { runFramesBeforeRender } from "../test/animationFrame";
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
  listInactiveInstitutionalDrivers,
  listInstitutionalDrivers,
  reactivateInstitutionalDriver,
  type InstitutionalDriver,
} from "../features/institutional-drivers";
import { listOpenInstitutionalUsages } from "../features/institutional-usages/services/institutionalUsagesService";
import type { InstitutionalVehicleUsage } from "../features/institutional-usages";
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
    listInactiveInstitutionalDrivers: vi.fn(),
    listInstitutionalDrivers: vi.fn(),
    reactivateInstitutionalDriver: vi.fn(),
  };
});

vi.mock(
  "../features/institutional-usages/services/institutionalUsagesService",
  () => ({ listOpenInstitutionalUsages: vi.fn() }),
);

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

const inactiveDriver: InstitutionalDriver = {
  ...driver,
  id: 6,
  name: "Motorista Desativada Fictícia",
  personId: 90,
};

/** What the page reads from a refusal: a status and the fields. */
function refuseWith(errors: Record<string, string>) {
  vi.mocked(describeApiError).mockReturnValue({
    kind: "validation",
    message: "Revise os dados informados.",
    status: 400,
  });
  vi.mocked(getApiValidationErrors).mockReturnValue(errors);
}

function renderPage(profileName: ProfileName = "SetorTransporte") {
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
    vi.mocked(listInactiveInstitutionalDrivers).mockResolvedValue([
      inactiveDriver,
    ]);
    vi.mocked(reactivateInstitutionalDriver).mockReset();
    vi.mocked(describeApiError).mockReturnValue({
      kind: "network",
      message: "Não foi possível consultar os motoristas.",
    });
    vi.mocked(getApiValidationErrors).mockReturnValue({});
    vi.mocked(listOpenInstitutionalUsages).mockResolvedValue([]);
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
        requestKey: expect.any(String),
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
      status: 403,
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
    refuseWith({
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
    refuseWith({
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
      await screen.findByText(
        "A autorização de Segunda Pessoa não consta na lista. Confira os dados e autorize de novo.",
      ),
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
      status: 403,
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
      `A autorização de ${driver.name} continua ativa. Tente de novo.`,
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

  const openUsage: InstitutionalVehicleUsage = {
    createdById: 1,
    departureAtUtc: "2026-09-05T12:00:00Z",
    departureMileage: 100,
    driverId: driver.personId,
    driverName: driver.name,
    id: 70,
    itinerary: "Trajeto fictício",
    plate: "DEM1A23",
    returnAtUtc: null,
    returnMileage: null,
    status: "EmUso",
    updatedById: null,
    vehicleId: 4,
    vehicleIdentification: null,
  };

  it.each([
    [{ plate: "DEM1A23" }, "DEM1A23"],
    [{ plate: null, vehicleIdentification: "VEICULO 04" }, "VEICULO 04"],
    [{ plate: null }, "da frota"],
  ])(
    "warns about the open trip of the person before deactivating: %j",
    async (vehicle, label) => {
      vi.mocked(listOpenInstitutionalUsages).mockResolvedValue([
        { ...openUsage, ...vehicle },
      ]);
      const user = userEvent.setup();
      renderPage();
      await screen.findByText(driver.name);
      const deactivate = screen.getByRole("button", {
        name: "Desativar autorização",
      });
      await user.click(deactivate);

      const dialog = await screen.findByRole("alertdialog");
      expect(dialog).toHaveTextContent(
        `Este motorista está em viagem com o veículo ${label}. O retorno ainda poderá ser registrado em Utilizações da frota.`,
      );
      await user.keyboard("{Escape}");
      await waitFor(() => expect(deactivate).toHaveFocus());
      expect(deactivateInstitutionalDriver).not.toHaveBeenCalled();
    },
  );

  it("does not mistake the authorization id for the driver of a trip", async () => {
    vi.mocked(listOpenInstitutionalUsages).mockResolvedValue([
      { ...openUsage, driverId: driver.id },
    ]);
    const user = userEvent.setup();
    renderPage();
    await user.click(
      await screen.findByRole("button", { name: "Desativar autorização" }),
    );
    expect(await screen.findByRole("alertdialog")).not.toHaveTextContent(
      "em viagem",
    );
  });

  it("still allows the deactivation when open trips cannot be checked", async () => {
    vi.mocked(listOpenInstitutionalUsages).mockRejectedValue(new Error());
    vi.mocked(deactivateInstitutionalDriver).mockResolvedValue();
    const user = userEvent.setup();
    renderPage();
    await user.click(
      await screen.findByRole("button", { name: "Desativar autorização" }),
    );
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent(
      "Não foi possível conferir se há viagem aberta.",
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Desativar autorização" }),
    );
    await waitFor(() =>
      expect(deactivateInstitutionalDriver).toHaveBeenCalledWith(driver.id),
    );
  });

  async function submitRepeatedName(document = "") {
    vi.mocked(authorizeInstitutionalDriver).mockRejectedValueOnce(new Error());
    refuseWith({
      possibleDuplicate:
        "Já existe um motorista ativo com este nome. Confirme somente se for outra pessoa.",
    });
    const user = userEvent.setup();
    renderPage();
    await user.click(
      await screen.findByRole("button", { name: "Nova autorização" }),
    );
    await user.type(screen.getByLabelText("Nome completo"), driver.name);
    if (document) {
      await user.type(screen.getByLabelText(/Tipo de documento/), "ID");
      await user.type(screen.getByLabelText(/Número do documento/), document);
    }
    await user.dblClick(
      screen.getByRole("button", { name: "Autorizar motorista" }),
    );
    return { user, dialog: await screen.findByRole("alertdialog") };
  }

  it("creates another person with the same name only after the confirmation", async () => {
    const { user, dialog } = await submitRepeatedName();
    expect(dialog).toHaveTextContent(
      "Já existe um motorista ativo com este nome.",
    );
    expect(dialog).toHaveTextContent(
      "informar o documento ou um nome que diferencie as duas pessoas",
    );
    expect(authorizeInstitutionalDriver).toHaveBeenCalledOnce();

    vi.mocked(authorizeInstitutionalDriver).mockResolvedValueOnce({
      ...driver,
      id: 5,
      personId: 9,
    });
    await user.dblClick(
      within(dialog).getByRole("button", { name: "É outra pessoa, autorizar" }),
    );
    expect(
      await screen.findByText(
        "Motorista institucional autorizado com sucesso.",
      ),
    ).toBeVisible();
    expect(authorizeInstitutionalDriver).toHaveBeenCalledTimes(2);
    expect(authorizeInstitutionalDriver).toHaveBeenLastCalledWith({
      confirmPossibleDuplicate: true,
      documentNumber: null,
      documentType: null,
      name: driver.name,
      requestKey: expect.any(String),
    });
    // The confirmation changes the content, and the first one was refused.
    const [[refused], [confirmed]] = vi.mocked(authorizeInstitutionalDriver)
      .mock.calls;
    expect(confirmed.requestKey).not.toBe(refused.requestKey);
    expect(screen.getAllByText(driver.name)).toHaveLength(2);
  });

  it("goes back to the filled form without exposing the typed document", async () => {
    const { user, dialog } = await submitRepeatedName("DOC-FICTICIO");
    expect(dialog).not.toHaveTextContent("DOC-FICTICIO");
    expect(dialog).toHaveTextContent("voltar e usar um nome que diferencie");
    await user.click(
      within(dialog).getByRole("button", { name: "Voltar ao formulário" }),
    );
    const name = screen.getByLabelText("Nome completo");
    await waitFor(() => expect(name).toHaveFocus());
    expect(name).toHaveValue(driver.name);
    expect(
      screen.getByRole("button", { name: "Autorizar motorista" }),
    ).toBeEnabled();
    expect(authorizeInstitutionalDriver).toHaveBeenCalledOnce();
  });

  it("shows why an already authorized person was refused", async () => {
    vi.mocked(authorizeInstitutionalDriver).mockRejectedValueOnce(new Error());
    refuseWith({
      driver: "A pessoa já possui uma autorização ativa.",
    });
    const user = userEvent.setup();
    renderPage();
    await user.click(
      await screen.findByRole("button", { name: "Nova autorização" }),
    );
    await user.type(screen.getByLabelText("Nome completo"), driver.name);
    await user.click(
      screen.getByRole("button", { name: "Autorizar motorista" }),
    );
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("já possui uma autorização ativa");
    expect(alert).toHaveFocus();
  });

  async function openInactiveList(
    profileName: ProfileName = "SetorTransporte",
  ) {
    const user = userEvent.setup();
    renderPage(profileName);
    await user.click(
      await screen.findByRole("button", { name: "Ver desativados" }),
    );
    const reactivate = await screen.findByRole("button", {
      name: `Reativar ${inactiveDriver.name}`,
    });
    return { user, reactivate };
  }

  it.each<ProfileName>(["Porteiro", "Vigilante"])(
    "offers no deactivated list to %s",
    async (profileName) => {
      renderPage(profileName);
      await screen.findByText(driver.name);
      expect(
        screen.queryByRole("button", { name: "Ver desativados" }),
      ).not.toBeInTheDocument();
      expect(listInactiveInstitutionalDrivers).not.toHaveBeenCalled();
    },
  );

  it.each<ProfileName>(["SetorTransporte"])(
    "lets %s reactivate the same authorization once",
    async (profileName) => {
      let finish: (() => void) | undefined;
      vi.mocked(reactivateInstitutionalDriver).mockReturnValue(
        new Promise((resolve) => {
          finish = resolve;
        }),
      );
      const { user, reactivate } = await openInactiveList(profileName);
      expect(
        screen.getByRole("heading", { name: "Motoristas desativados" }),
      ).toBeVisible();
      expect(screen.getByText("1 motorista(s) desativado(s)")).toBeVisible();
      expect(screen.queryByText(driver.name)).not.toBeInTheDocument();

      await user.dblClick(reactivate);
      expect(vi.mocked(reactivateInstitutionalDriver).mock.calls).toEqual([
        [inactiveDriver.id],
      ]);
      expect(reactivate).toBeDisabled();
      expect(reactivate).toHaveTextContent("Reativando…");
      finish?.();

      expect(
        await screen.findByText(
          `Autorização de ${inactiveDriver.name} reativada. As viagens anteriores continuam no mesmo cadastro.`,
        ),
      ).toBeVisible();
      expect(screen.getByText("Nenhum motorista desativado")).toBeVisible();
      await user.click(
        screen.getByRole("button", { name: "Voltar aos ativos" }),
      );
      expect(screen.getByText(inactiveDriver.name)).toBeVisible();
      expect(screen.getByText(driver.name)).toBeVisible();
    },
  );

  it("reactivates beside an active namesake only after the confirmation", async () => {
    vi.mocked(reactivateInstitutionalDriver).mockRejectedValueOnce(new Error());
    refuseWith({
      possibleDuplicate:
        "Já existe um motorista ativo com este nome. Confirme somente se for outra pessoa.",
    });
    const { user, reactivate } = await openInactiveList();
    await user.click(reactivate);

    let dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Já existe um motorista ativo");
    await user.click(
      within(dialog).getByRole("button", { name: "Manter desativado" }),
    );
    await waitFor(() => expect(reactivate).toHaveFocus());
    expect(reactivateInstitutionalDriver).toHaveBeenCalledOnce();

    vi.mocked(reactivateInstitutionalDriver)
      .mockRejectedValueOnce(new Error())
      .mockResolvedValueOnce();
    await user.click(reactivate);
    dialog = await screen.findByRole("alertdialog");
    await user.dblClick(
      within(dialog).getByRole("button", { name: "É outra pessoa, reativar" }),
    );
    expect(await screen.findByText(/reativada\. As viagens/)).toBeVisible();
    expect(reactivateInstitutionalDriver).toHaveBeenCalledTimes(3);
    expect(reactivateInstitutionalDriver).toHaveBeenLastCalledWith(
      inactiveDriver.id,
      { confirmPossibleDuplicate: true },
    );
  });

  it("returns the focus to the button even when the frame comes before the render", async () => {
    vi.mocked(reactivateInstitutionalDriver).mockRejectedValueOnce(new Error());
    refuseWith({
      possibleDuplicate: "Já existe um motorista ativo com este nome.",
    });
    const { user, reactivate } = await openInactiveList();
    await user.click(reactivate);
    const dialog = await screen.findByRole("alertdialog");
    runFramesBeforeRender();

    await user.click(
      within(dialog).getByRole("button", { name: "Manter desativado" }),
    );

    await waitFor(() => expect(reactivate).toBeEnabled());
    expect(reactivate).toHaveFocus();
    expect(reactivateInstitutionalDriver).toHaveBeenCalledOnce();
  });

  it("shows the server text when the driver is already active and updates the active list", async () => {
    vi.mocked(reactivateInstitutionalDriver).mockRejectedValueOnce(new Error());
    refuseWith({
      driver: "O motorista já está ativo.",
    });
    vi.mocked(describeApiError).mockReturnValue({
      kind: "conflict",
      message: "Conflito.",
      status: 409,
    });
    const { user, reactivate } = await openInactiveList();
    vi.mocked(listInstitutionalDrivers).mockResolvedValue([
      driver,
      inactiveDriver,
    ]);
    await user.click(reactivate);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("O motorista já está ativo.");
    expect(alert).toHaveFocus();
    expect(reactivateInstitutionalDriver).toHaveBeenCalledOnce();
    await user.click(screen.getByRole("button", { name: "Fechar mensagem" }));
    expect(alert).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Voltar aos ativos" }));
    expect(screen.getByText(inactiveDriver.name)).toBeVisible();
  });

  it("keeps a deactivation made while an older list was still arriving", async () => {
    vi.mocked(reactivateInstitutionalDriver).mockRejectedValueOnce(new Error());
    refuseWith({ driver: "O motorista já está ativo." });
    vi.mocked(describeApiError).mockReturnValue({
      kind: "conflict",
      message: "Conflito.",
      status: 409,
    });
    const { user, reactivate } = await openInactiveList();
    let answerOld!: (drivers: InstitutionalDriver[]) => void;
    vi.mocked(listInstitutionalDrivers)
      .mockReturnValueOnce(new Promise((resolve) => (answerOld = resolve)))
      .mockResolvedValueOnce([]);
    await user.click(reactivate);
    await screen.findByRole("alert");
    await user.click(screen.getByRole("button", { name: "Voltar aos ativos" }));
    vi.mocked(deactivateInstitutionalDriver).mockResolvedValueOnce();
    await user.click(
      screen.getByRole("button", { name: "Desativar autorização" }),
    );
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Desativar autorização",
      }),
    );
    await screen.findByText(/desativada com sucesso/);
    await act(async () => answerOld([driver]));
    expect(screen.queryByText(driver.name)).not.toBeInTheDocument();
  });

  it("explains a registration that no longer exists", async () => {
    vi.mocked(reactivateInstitutionalDriver).mockRejectedValueOnce(new Error());
    vi.mocked(describeApiError).mockReturnValue({
      kind: "unexpected",
      message: "Erro genérico.",
      status: 404,
    });
    const { user, reactivate } = await openInactiveList();
    await user.click(reactivate);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Este cadastro não foi encontrado.",
    );
    expect(reactivate).toBeEnabled();
  });

  it.each(["list", "reactivation"])(
    "hides the drivers when the server denies the %s",
    async (step) => {
      const denied = {
        kind: "access-denied" as const,
        message: "Seu perfil não pode reativar motoristas.",
        status: 403,
      };
      if (step === "list") {
        vi.mocked(listInactiveInstitutionalDrivers).mockRejectedValue(
          new Error(),
        );
        vi.mocked(describeApiError).mockReturnValue(denied);
        const user = userEvent.setup();
        renderPage();
        await user.click(
          await screen.findByRole("button", { name: "Ver desativados" }),
        );
      } else {
        vi.mocked(reactivateInstitutionalDriver).mockRejectedValue(new Error());
        const { user, reactivate } = await openInactiveList();
        vi.mocked(describeApiError).mockReturnValue(denied);
        await user.click(reactivate);
      }
      expect(await screen.findByText(denied.message)).toBeVisible();
      expect(screen.queryByText(inactiveDriver.name)).not.toBeInTheDocument();
    },
  );

  it("retries the deactivated list and ignores a late answer", async () => {
    let answerLate: ((drivers: InstitutionalDriver[]) => void) | undefined;
    vi.mocked(listInactiveInstitutionalDrivers)
      .mockRejectedValueOnce(new Error("network"))
      .mockReturnValueOnce(
        new Promise((resolve) => {
          answerLate = resolve;
        }),
      )
      .mockResolvedValueOnce([]);
    const user = userEvent.setup();
    renderPage();
    await user.click(
      await screen.findByRole("button", { name: "Ver desativados" }),
    );
    expect(
      await screen.findByText(
        "Não foi possível carregar os motoristas desativados",
      ),
    ).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(
      screen.getByText("Carregando motoristas desativados…"),
    ).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Voltar aos ativos" }));
    await user.click(screen.getByRole("button", { name: "Ver desativados" }));
    expect(
      await screen.findByText("Nenhum motorista desativado"),
    ).toBeVisible();
    answerLate?.([inactiveDriver]);
    await Promise.resolve();
    expect(screen.queryByText(inactiveDriver.name)).not.toBeInTheDocument();
  });

  async function submitDeactivatedName() {
    vi.mocked(authorizeInstitutionalDriver).mockRejectedValueOnce(new Error());
    refuseWith({
      possibleDuplicate:
        "Já existe um motorista desativado com este nome. Reative o cadastro existente ou confirme se for outra pessoa.",
    });
    const user = userEvent.setup();
    renderPage();
    await user.click(
      await screen.findByRole("button", { name: "Nova autorização" }),
    );
    await user.type(
      screen.getByLabelText("Nome completo"),
      "motorista desativada ficticia{Enter}",
    );
    expect(await screen.findByRole("alert")).toHaveFocus();
    return user;
  }

  it("takes the person from the repeated name to the deactivated driver", async () => {
    const user = await submitDeactivatedName();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    await user.tab();
    await user.keyboard("{Enter}");

    expect(
      await screen.findByRole("button", {
        name: `Reativar ${inactiveDriver.name}`,
      }),
    ).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "Motoristas desativados" }),
    ).toHaveFocus();
    expect(screen.queryByLabelText("Nome completo")).not.toBeInTheDocument();
    expect(authorizeInstitutionalDriver).toHaveBeenCalledOnce();
  });

  it("registers another person with the name of a deactivated driver", async () => {
    const user = await submitDeactivatedName();
    vi.mocked(authorizeInstitutionalDriver).mockResolvedValueOnce({
      ...driver,
      id: 7,
      name: "motorista desativada ficticia",
    });
    await user.click(
      screen.getByRole("button", { name: "É outra pessoa, autorizar" }),
    );
    expect(
      await screen.findByText(
        "Motorista institucional autorizado com sucesso.",
      ),
    ).toBeVisible();
    expect(authorizeInstitutionalDriver).toHaveBeenLastCalledWith({
      confirmPossibleDuplicate: true,
      documentNumber: null,
      documentType: null,
      name: "motorista desativada ficticia",
      requestKey: expect.any(String),
    });
  });

  it("asks again after the typed name changes", async () => {
    const user = await submitDeactivatedName();
    const name = screen.getByLabelText("Nome completo");
    await user.type(name, " Silva");
    expect(
      screen.queryByRole("button", { name: "É outra pessoa, autorizar" }),
    ).not.toBeInTheDocument();
    expect(name).toHaveValue("motorista desativada ficticia Silva");
  });

  it("goes back to the active list after authorizing from the deactivated one", async () => {
    const created = { ...driver, id: 8, name: "Condutora de Teste" };
    vi.mocked(authorizeInstitutionalDriver).mockResolvedValue(created);
    const { user } = await openInactiveList();
    await user.click(screen.getByRole("button", { name: "Nova autorização" }));
    await user.type(
      screen.getByLabelText("Nome completo"),
      `${created.name}{Enter}`,
    );
    expect(await screen.findByText(created.name)).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "Motoristas institucionais" }),
    ).toBeVisible();
  });

  it("lets Administrador consult active and deactivated drivers without changing them", async () => {
    const user = userEvent.setup();
    renderPage("Administrador");
    await screen.findByText(driver.name);
    for (const name of ["Nova autorização", "Desativar autorização"])
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Ver desativados" }));
    expect(await screen.findByText(inactiveDriver.name)).toBeVisible();
    expect(
      screen.queryByRole("button", { name: /Reativar/ }),
    ).not.toBeInTheDocument();
  });

  describe("after a write without an answer", () => {
    const registered = { ...driver, id: 7, name: "Pessoa  de TESTE" };

    async function authorize() {
      const user = userEvent.setup();
      renderPage();
      await screen.findByText(driver.name);
      await user.click(
        screen.getByRole("button", { name: "Nova autorização" }),
      );
      const name = screen.getByLabelText("Nome completo");
      await user.type(name, "Pessoa de Teste");
      vi.mocked(authorizeInstitutionalDriver).mockRejectedValueOnce(
        new Error("no answer"),
      );
      return { name, user };
    }
    const send = () =>
      screen.getByRole("button", { name: "Autorizar motorista" });

    it("asks to compare an equal name, which does not prove who it is", async () => {
      const { name, user } = await authorize();
      vi.mocked(listInstitutionalDrivers).mockResolvedValue([
        driver,
        registered,
      ]);
      await user.click(send());
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Para saber se é a mesma pessoa, autorize de novo: nada será gravado duas vezes.",
      );
      expect(name).toHaveValue("Pessoa de Teste");
      expect(authorizeInstitutionalDriver).toHaveBeenCalledOnce();
    });

    const sentBodies = () =>
      vi.mocked(authorizeInstitutionalDriver).mock.calls.map(([body]) => body);
    /** What the server answers with a code. */
    function refuseWithCode(code: string) {
      vi.mocked(authorizeInstitutionalDriver).mockImplementationOnce(() => {
        vi.mocked(describeApiError).mockReturnValue({
          kind: "conflict",
          message: "Não foi possível autorizar o motorista institucional.",
          status: 409,
        });
        return Promise.reject({
          isAxiosError: true,
          response: { data: { code }, status: 409 },
        });
      });
    }

    it("repeats the same request and lists the driver once", async () => {
      const { user } = await authorize();
      vi.mocked(listInstitutionalDrivers).mockResolvedValue([
        driver,
        registered,
      ]);
      await user.click(send());
      await screen.findByRole("alert");
      vi.mocked(authorizeInstitutionalDriver).mockResolvedValueOnce(registered);
      await user.click(send());
      expect(
        await screen.findByText(
          "Motorista institucional autorizado com sucesso.",
        ),
      ).toBeVisible();
      const [first, second] = sentBodies();
      expect(second).toEqual(first);
      expect(screen.getAllByText(/Pessoa\s+de TESTE/)).toHaveLength(1);
    });

    it("repeats the confirmation of another person without asking again", async () => {
      const { dialog, user } = await submitRepeatedName();
      vi.mocked(authorizeInstitutionalDriver).mockRejectedValueOnce(
        new Error("no answer"),
      );
      vi.mocked(describeApiError).mockReturnValue({
        kind: "network",
        message: "Sem resposta.",
      });
      vi.mocked(getApiValidationErrors).mockReturnValue({});
      await user.click(
        within(dialog).getByRole("button", {
          name: "É outra pessoa, autorizar",
        }),
      );
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "nada será gravado duas vezes",
      );
      vi.mocked(authorizeInstitutionalDriver).mockResolvedValueOnce(registered);
      await user.click(send());
      await screen.findByText(
        "Motorista institucional autorizado com sucesso.",
      );
      const [, confirmed, repeated] = sentBodies();
      expect(confirmed.confirmPossibleDuplicate).toBe(true);
      expect(repeated).toEqual(confirmed);
    });

    it("tells that the first values were saved when the name changed meanwhile", async () => {
      const { name, user } = await authorize();
      await user.click(send());
      await screen.findByRole("alert");
      await user.type(name, " Silva");
      vi.mocked(listInstitutionalDrivers).mockResolvedValue([
        driver,
        registered,
      ]);
      refuseWithCode("institutional_driver_request_key_reused");
      await user.click(send());
      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent(
        "O envio anterior foi salvo, com os dados de antes da alteração.",
      );
      expect(alert).toHaveFocus();
      expect(await screen.findByText(/Pessoa\s+de TESTE/)).toBeVisible();
      expect(name).toHaveValue("Pessoa de Teste Silva");

      vi.mocked(authorizeInstitutionalDriver).mockResolvedValueOnce({
        ...registered,
        id: 9,
      });
      await user.click(send());
      await waitFor(() => expect(sentBodies()).toHaveLength(3));
      const [first, second, third] = sentBodies();
      expect(second.requestKey).toBe(first.requestKey);
      expect(third.requestKey).not.toBe(first.requestKey);
    });

    it("leads to the deactivated list when the driver was deactivated meanwhile", async () => {
      const { user } = await authorize();
      await user.click(send());
      await screen.findByRole("alert");
      refuseWithCode("institutional_driver_already_inactive");
      await user.click(send());
      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent(
        "Pessoa de Teste já tinha sido autorizado e depois foi desativado.",
      );
      expect(screen.queryByText(/com sucesso/)).not.toBeInTheDocument();
      await user.click(
        within(alert).getByRole("button", { name: "Ver motorista desativado" }),
      );
      expect(
        screen.getByRole("heading", { name: "Motoristas desativados" }),
      ).toHaveFocus();
      expect(sentBodies()).toHaveLength(2);
    });

    it("uses another key for another driver after one that was deactivated", async () => {
      const { name, user } = await authorize();
      await user.click(send());
      await screen.findByRole("alert");
      refuseWithCode("institutional_driver_already_inactive");
      await user.click(send());
      await screen.findByText(/depois foi desativado/);
      vi.mocked(authorizeInstitutionalDriver).mockResolvedValueOnce(registered);
      await user.clear(name);
      await user.type(name, "Outra Pessoa{Enter}");
      await screen.findByText(/autorizado com sucesso/);
      const [first, second, third] = sentBodies();
      expect(second.requestKey).toBe(first.requestKey);
      expect(third.requestKey).not.toBe(first.requestKey);
    });

    it("keeps a driver authorized while an older list was still arriving", async () => {
      const { user } = await authorize();
      await user.click(send());
      await screen.findByRole("alert");
      let answerOld!: (drivers: InstitutionalDriver[]) => void;
      vi.mocked(listInstitutionalDrivers)
        .mockReturnValueOnce(new Promise((resolve) => (answerOld = resolve)))
        .mockResolvedValueOnce([driver, inactiveDriver, registered]);
      refuseWithCode("institutional_driver_request_key_reused");
      await user.click(send());
      await screen.findByText(/O envio anterior foi salvo/);
      vi.mocked(authorizeInstitutionalDriver).mockResolvedValueOnce(registered);
      await user.click(send());
      await screen.findByText(/autorizado com sucesso/);
      await act(async () => answerOld([driver]));
      expect(screen.getByText(/Pessoa\s+de TESTE/)).toBeVisible();
      // What the older list would have brought is read again.
      expect(screen.getByText(inactiveDriver.name)).toBeVisible();
    });

    it("uses another key for another driver after the form is closed", async () => {
      const { user } = await authorize();
      await user.click(send());
      await screen.findByRole("alert");
      await user.click(screen.getByRole("button", { name: "Cancelar" }));
      await user.click(
        screen.getByRole("button", { name: "Nova autorização" }),
      );
      vi.mocked(authorizeInstitutionalDriver).mockResolvedValueOnce(registered);
      await user.type(
        screen.getByLabelText("Nome completo"),
        "Outra Pessoa{Enter}",
      );
      await waitFor(() => expect(sentBodies()).toHaveLength(2));
      const [first, second] = sentBodies();
      expect(second.requestKey).not.toBe(first.requestKey);
    });

    it("keeps what was typed, and the cursor of who is searching, when nobody can tell", async () => {
      const { name, user } = await authorize();
      let fail!: (reason: Error) => void;
      vi.mocked(listInstitutionalDrivers).mockReturnValue(
        new Promise((_resolve, reject) => (fail = reject)),
      );
      await user.click(send());
      const search = screen.getByRole("searchbox");
      await user.type(search, "Mot");
      await act(async () => fail(new Error("no answer")));
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Pessoa de Teste pode ter sido autorizado, mas não foi possível conferir.",
      );
      expect(search).toHaveFocus();
      expect(name).toHaveValue("Pessoa de Teste");
      expect(authorizeInstitutionalDriver).toHaveBeenCalledOnce();
    });

    it("recognizes the driver that was reactivated", async () => {
      const user = userEvent.setup();
      renderPage();
      await user.click(
        await screen.findByRole("button", { name: "Ver desativados" }),
      );
      vi.mocked(reactivateInstitutionalDriver).mockRejectedValueOnce(
        new Error("no answer"),
      );
      const reactivate = await screen.findByRole("button", {
        name: `Reativar ${inactiveDriver.name}`,
      });
      vi.mocked(listInstitutionalDrivers).mockResolvedValue([
        driver,
        inactiveDriver,
      ]);
      await user.click(reactivate);
      expect(await screen.findByText(/já está ativa, por você/)).toBeVisible();
      expect(reactivate).not.toBeInTheDocument();
      expect(reactivateInstitutionalDriver).toHaveBeenCalledOnce();
    });
  });
});
