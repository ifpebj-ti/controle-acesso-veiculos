import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ConfirmationProvider } from "../components/ui/ConfirmationProvider";
import {
  type ProfileName,
  useAuthenticatedSession,
} from "../features/authentication";
import { listOpenInstitutionalUsages } from "../features/institutional-usages/services/institutionalUsagesService";
import {
  createInstitutionalVehicle,
  deactivateInstitutionalVehicle,
  listInactiveInstitutionalVehicles,
  listInstitutionalVehicles,
  updateInstitutionalVehicle,
  type InstitutionalVehicle,
} from "../features/institutional-vehicles";
import {
  describeApiError,
  getApiValidationErrors,
} from "../services/api-errors";
import { expectNoSeriousAccessibilityViolations } from "../test/accessibility";
import { FleetPage } from "./FleetPage";

vi.mock("../features/authentication", () => ({
  useAuthenticatedSession: vi.fn(),
}));

vi.mock("../features/institutional-vehicles", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("../features/institutional-vehicles")>();
  return {
    ...original,
    createInstitutionalVehicle: vi.fn(),
    deactivateInstitutionalVehicle: vi.fn(),
    listInactiveInstitutionalVehicles: vi.fn(),
    listInstitutionalVehicles: vi.fn(),
    updateInstitutionalVehicle: vi.fn(),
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

const vehicle: InstitutionalVehicle = {
  brand: "Marca fictícia",
  color: "Branca",
  createdAtUtc: "2026-09-03T12:00:00Z",
  id: 4,
  identification: "VEICULO 04",
  model: "Modelo fictício",
  plate: "DEM1A23",
  vehicleType: "Automóvel",
  year: 2024,
};

function renderPage(profileName: ProfileName = "SetorTransporte") {
  vi.mocked(useAuthenticatedSession).mockReturnValue({
    completePasswordChange: vi.fn(),
    expiresAtUtc: "2026-09-03T22:00:00Z",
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
        <FleetPage />
      </MemoryRouter>
    </ConfirmationProvider>,
  );
}

describe("FleetPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(listInstitutionalVehicles).mockResolvedValue([vehicle]);
    vi.mocked(describeApiError).mockReturnValue({
      kind: "network",
      message: "Não foi possível consultar a frota.",
    });
    vi.mocked(getApiValidationErrors).mockReturnValue({});
    vi.mocked(listOpenInstitutionalUsages).mockResolvedValue([]);
  });

  it("allows operational profiles to confer the active catalog without maintenance actions", async () => {
    renderPage("Porteiro");

    expect(await screen.findByText("DEM1A23")).toBeInTheDocument();
    expect(
      screen.getByText("Consulta para conferência operacional"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Novo veículo" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Editar" }),
    ).not.toBeInTheDocument();
  });

  it("creates a vehicle from the management form", async () => {
    const created = { ...vehicle, id: 5, identification: "VEICULO 05" };
    vi.mocked(createInstitutionalVehicle).mockResolvedValue(created);
    const user = userEvent.setup();
    renderPage("SetorTransporte");
    await screen.findByText("DEM1A23");

    await user.click(screen.getByRole("button", { name: "Novo veículo" }));
    const plate = screen.getByLabelText("Placa");
    await user.click(plate);
    await user.paste("dem 1a23");
    expect(plate).toHaveValue("DEM1A23");
    await user.type(plate, "456");
    expect(plate).toHaveValue("DEM1A23");
    await user.type(
      screen.getByLabelText("Identificação institucional"),
      "VEICULO 05",
    );
    await user.click(screen.getByRole("button", { name: "Cadastrar veículo" }));

    await waitFor(() =>
      expect(createInstitutionalVehicle).toHaveBeenCalledWith({
        brand: null,
        color: null,
        identification: "VEICULO 05",
        model: null,
        plate: "DEM1A23",
        vehicleType: null,
        year: null,
      }),
    );
    expect(
      await screen.findByText("Veículo institucional cadastrado com sucesso."),
    ).toBeInTheDocument();
  });

  it("rejects an invalid plate locally and preserves the filled form", async () => {
    const user = userEvent.setup();
    renderPage("SetorTransporte");
    await screen.findByText("DEM1A23");

    await user.click(screen.getByRole("button", { name: "Novo veículo" }));
    const plate = screen.getByLabelText("Placa");
    await user.type(plate, "777777");
    await user.type(
      screen.getByLabelText("Identificação institucional"),
      "VEICULO 05",
    );
    await user.click(screen.getByRole("button", { name: "Cadastrar veículo" }));

    expect(
      await screen.findByText(
        "Informe uma placa no formato ABC-1234 ou ABC1D23.",
      ),
    ).toBeInTheDocument();
    expect(plate).toHaveValue("777777");
    expect(plate).toHaveAttribute("aria-invalid", "true");
    expect(plate).toHaveAttribute(
      "aria-describedby",
      "fleet-plate-hint fleet-plate-error",
    );
    expect(screen.getByLabelText("Identificação institucional")).toHaveValue(
      "VEICULO 05",
    );
    expect(createInstitutionalVehicle).not.toHaveBeenCalled();
  });

  it("summarizes the active catalog with real vehicle data", async () => {
    renderPage("Administrador");

    await screen.findByText("DEM1A23");
    expect(screen.getByText("1 veículo(s) ativo(s)")).toBeInTheDocument();
    expect(screen.getByText("Mostrando 1 de 1 veículo(s)")).toBeInTheDocument();
  });

  it("blocks form switches and duplicate actions while a request is pending", async () => {
    let resolveCreation: ((value: InstitutionalVehicle) => void) | undefined;
    vi.mocked(createInstitutionalVehicle).mockReturnValue(
      new Promise((resolve) => {
        resolveCreation = resolve;
      }),
    );
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("DEM1A23");

    await user.click(screen.getByRole("button", { name: "Novo veículo" }));
    await user.type(
      screen.getByLabelText("Identificação institucional"),
      "VEICULO 05",
    );
    await user.click(screen.getByRole("button", { name: "Cadastrar veículo" }));

    const pendingButton = await screen.findByRole("button", {
      name: "Salvando…",
    });
    expect(pendingButton).toBeDisabled();
    expect(screen.getByRole("button", { name: "Novo veículo" })).toBeDisabled();
    const editButton = screen.getByRole("button", { name: "Editar" });
    expect(editButton).toBeDisabled();

    await user.click(editButton);

    expect(
      screen.getByRole("heading", { name: "Cadastrar veículo" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Editar veículo" }),
    ).not.toBeInTheDocument();
    expect(createInstitutionalVehicle).toHaveBeenCalledTimes(1);
    expect(updateInstitutionalVehicle).not.toHaveBeenCalled();

    resolveCreation?.({ ...vehicle, id: 5, identification: "VEICULO 05" });
    expect(
      await screen.findByText("Veículo institucional cadastrado com sucesso."),
    ).toBeInTheDocument();
  });

  it("removes an earlier success message before a later operation fails", async () => {
    const created = { ...vehicle, id: 5, identification: "VEICULO 05" };
    vi.mocked(createInstitutionalVehicle)
      .mockResolvedValueOnce(created)
      .mockRejectedValueOnce(new Error("network"));
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("DEM1A23");

    await user.click(screen.getByRole("button", { name: "Novo veículo" }));
    await user.type(
      screen.getByLabelText("Identificação institucional"),
      "VEICULO 05",
    );
    await user.click(screen.getByRole("button", { name: "Cadastrar veículo" }));
    expect(
      await screen.findByText("Veículo institucional cadastrado com sucesso."),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Novo veículo" }));
    expect(
      screen.queryByText("Veículo institucional cadastrado com sucesso."),
    ).not.toBeInTheDocument();
    await user.type(
      screen.getByLabelText("Identificação institucional"),
      "VEICULO 06",
    );
    await user.click(screen.getByRole("button", { name: "Cadastrar veículo" }));

    expect(
      await screen.findByText(
        "O veículo VEICULO 06 não consta entre os ativos. Confira os dados e cadastre de novo.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Veículo institucional cadastrado com sucesso."),
    ).not.toBeInTheDocument();
  });

  it("edits and deactivates vehicles with explicit confirmation", async () => {
    vi.mocked(updateInstitutionalVehicle).mockResolvedValue({
      ...vehicle,
      color: "Prata",
    });
    vi.mocked(deactivateInstitutionalVehicle).mockResolvedValue();
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("DEM1A23");

    await user.click(screen.getByRole("button", { name: "Editar" }));
    await user.clear(screen.getByLabelText("Cor (opcional)"));
    await user.type(screen.getByLabelText("Cor (opcional)"), "Prata");
    await user.click(screen.getByRole("button", { name: "Salvar alterações" }));

    expect(await screen.findByText("Prata · 2024")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Desativar" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("DEM1A23");
    await user.click(
      within(dialog).getByRole("button", { name: "Desativar veículo" }),
    );
    await waitFor(() =>
      expect(deactivateInstitutionalVehicle).toHaveBeenCalledWith(4),
    );
    expect(
      await screen.findByText("Nenhum veículo ativo cadastrado"),
    ).toBeInTheDocument();
  });

  it("does not present a failed query as an empty catalog and retries", async () => {
    vi.mocked(listInstitutionalVehicles)
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce([]);
    const user = userEvent.setup();
    renderPage();

    expect(
      await screen.findByText("Não foi possível consultar a frota."),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Nenhum veículo ativo cadastrado"),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("0 veículo(s) ativo(s)")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Tentar novamente" }));

    expect(
      await screen.findByText("Nenhum veículo ativo cadastrado"),
    ).toBeInTheDocument();
    expect(screen.getByText("0 veículo(s) ativo(s)")).toBeInTheDocument();
  });

  it("shows API field validation and keeps the form available", async () => {
    vi.mocked(createInstitutionalVehicle).mockRejectedValue(
      new Error("invalid"),
    );
    vi.mocked(getApiValidationErrors).mockReturnValue({
      identification: "A identificação informada já está em uso.",
    });
    vi.mocked(describeApiError).mockReturnValue({
      kind: "validation",
      message: "Revise os dados.",
      status: 400,
    });
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("DEM1A23");

    await user.click(screen.getByRole("button", { name: "Novo veículo" }));
    await user.type(
      screen.getByLabelText("Identificação institucional"),
      "VEICULO 04",
    );
    await user.click(screen.getByRole("button", { name: "Cadastrar veículo" }));

    const identificationError = await screen.findByText(
      "A identificação informada já está em uso.",
    );
    expect(identificationError).toHaveAttribute(
      "id",
      "fleet-identification-error",
    );
    expect(
      screen.getByLabelText("Identificação institucional"),
    ).toHaveAttribute("aria-describedby", identificationError.id);
    expect(
      screen.getByText("Revise os campos destacados e tente novamente."),
    ).toBeInTheDocument();
  });

  it("associates local validation errors with their fields", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("DEM1A23");

    await user.click(screen.getByRole("button", { name: "Novo veículo" }));
    await user.click(screen.getByRole("button", { name: "Cadastrar veículo" }));

    const identificationField = screen.getByLabelText(
      "Identificação institucional",
    );
    const identificationError = await screen.findByText(
      "Informe a placa ou a identificação do veículo.",
    );
    expect(identificationField).toHaveAttribute("aria-invalid", "true");
    expect(identificationField).toHaveAttribute(
      "aria-describedby",
      identificationError.id,
    );
    expect(identificationError).toHaveAttribute(
      "id",
      "fleet-identification-error",
    );
  });

  it("shows an explicit access-denied barrier", async () => {
    vi.mocked(listInstitutionalVehicles).mockRejectedValue(new Error("denied"));
    vi.mocked(describeApiError).mockReturnValue({
      kind: "access-denied",
      message: "Seu perfil não possui acesso ao catálogo.",
      status: 403,
    });
    renderPage();

    expect(await screen.findByText("Acesso negado")).toBeInTheDocument();
    expect(
      screen.getByText("Seu perfil não possui acesso ao catálogo."),
    ).toBeInTheDocument();
  });

  it("has no serious accessibility violations in the catalog", async () => {
    const { container } = renderPage();
    await screen.findByText("DEM1A23");

    await expectNoSeriousAccessibilityViolations(container);
  });

  it.each(["success", "failure"] as const)(
    "ignores an obsolete initial catalog %s after unmount",
    async (outcome) => {
      let resolveList!: (items: InstitutionalVehicle[]) => void;
      let rejectList!: (error: unknown) => void;
      vi.mocked(listInstitutionalVehicles).mockReturnValueOnce(
        new Promise((resolve, reject) => {
          resolveList = resolve;
          rejectList = reject;
        }),
      );
      const page = renderPage();
      page.unmount();
      await act(async () => {
        if (outcome === "success") resolveList([vehicle]);
        else rejectList(new Error("obsolete query"));
      });

      expect(screen.queryByText(vehicle.plate!)).not.toBeInTheDocument();
      expect(describeApiError).not.toHaveBeenCalled();
    },
  );

  it("reports a denied retry without showing old results or a misleading empty catalog", async () => {
    vi.mocked(listInstitutionalVehicles)
      .mockRejectedValueOnce(new Error("initial network failure"))
      .mockRejectedValueOnce(new Error("denied retry"));
    vi.mocked(describeApiError)
      .mockReturnValueOnce({
        kind: "network",
        message: "Catálogo indisponível.",
      })
      .mockReturnValueOnce({
        kind: "access-denied",
        message: "Catálogo restrito.",
        status: 403,
      });
    const user = userEvent.setup();
    renderPage();

    await user.click(
      await screen.findByRole("button", { name: "Tentar novamente" }),
    );
    expect(await screen.findByText("Catálogo restrito.")).toBeVisible();
    expect(
      screen.queryByText("Nenhum veículo ativo cadastrado"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Novo veículo" }),
    ).not.toBeInTheDocument();
  });

  it("shows an edit conflict on the form and keeps the original vehicle data", async () => {
    vi.mocked(updateInstitutionalVehicle).mockRejectedValueOnce(
      new Error("controlled conflict"),
    );
    vi.mocked(describeApiError).mockReturnValue({
      kind: "conflict",
      message: "Conflito.",
      status: 409,
    });
    vi.mocked(getApiValidationErrors).mockReturnValue({
      vehicle: " O veículo está em utilização. ",
    });
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: "Editar" }));
    await user.click(screen.getByRole("button", { name: "Salvar alterações" }));

    expect(
      await screen.findByText("O veículo está em utilização."),
    ).toBeVisible();
    expect(screen.getByLabelText("Identificação institucional")).toHaveValue(
      vehicle.identification,
    );
    expect(
      screen.queryByText("Dados do veículo atualizados com sucesso."),
    ).not.toBeInTheDocument();
    expect(updateInstitutionalVehicle).toHaveBeenCalledOnce();
  });

  it("closes protected maintenance after a denied edit", async () => {
    vi.mocked(updateInstitutionalVehicle).mockRejectedValueOnce(
      new Error("denied edit"),
    );
    vi.mocked(describeApiError).mockReturnValue({
      kind: "access-denied",
      message: "Edição restrita.",
      status: 403,
    });
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: "Editar" }));
    await user.click(screen.getByRole("button", { name: "Salvar alterações" }));

    expect(await screen.findByText("Edição restrita.")).toBeVisible();
    expect(screen.queryByText(vehicle.plate!)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Salvar alterações" }),
    ).not.toBeInTheDocument();
  });

  it("uses institutional identification when asking to deactivate a vehicle without a plate", async () => {
    vi.mocked(listInstitutionalVehicles).mockResolvedValue([
      { ...vehicle, plate: null },
    ]);
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: "Desativar" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("VEICULO 04");
    await user.click(
      within(dialog).getByRole("button", { name: "Manter como está" }),
    );

    expect(deactivateInstitutionalVehicle).not.toHaveBeenCalled();
    expect(screen.getByText("VEICULO 04")).toBeVisible();
  });

  it.each([
    ["access-denied", 403, "Veículo restrito."],
    ["unexpected", 503, "O veículo DEM1A23 continua ativo. Tente de novo."],
  ] as const)(
    "does not repeat deactivation after a %s response",
    async (kind, status, message) => {
      vi.mocked(deactivateInstitutionalVehicle).mockRejectedValueOnce(
        new Error("controlled deactivation failure"),
      );
      vi.mocked(describeApiError).mockReturnValue({ kind, message, status });
      const user = userEvent.setup();
      renderPage();

      await user.click(
        await screen.findByRole("button", { name: "Desativar" }),
      );
      const dialog = await screen.findByRole("alertdialog");
      await user.click(
        within(dialog).getByRole("button", { name: "Desativar veículo" }),
      );

      expect(await screen.findByText(message)).toBeVisible();
      expect(deactivateInstitutionalVehicle).toHaveBeenCalledExactlyOnceWith(
        vehicle.id,
      );
      expect(
        screen.queryByText("Veículo DEM1A23 desativado com sucesso."),
      ).not.toBeInTheDocument();
      if (kind === "access-denied")
        expect(screen.queryByText(vehicle.plate!)).not.toBeInTheDocument();
      else expect(screen.getByText(vehicle.plate!)).toBeVisible();
    },
  );

  it("searches case-insensitively without treating nullable vehicle fields as text", async () => {
    vi.mocked(listInstitutionalVehicles).mockResolvedValue([
      vehicle,
      {
        ...vehicle,
        id: 10,
        brand: null,
        color: null,
        identification: "FROTA NORTE",
        model: null,
        plate: null,
        year: null,
      },
    ]);
    const user = userEvent.setup();
    renderPage("Porteiro");
    const search = await screen.findByRole("searchbox", {
      name: "Buscar na frota",
    });

    await user.type(search, "  froTa norte  ");
    expect(screen.getByText("FROTA NORTE")).toBeVisible();
    expect(screen.queryByText("DEM1A23")).not.toBeInTheDocument();
    await user.clear(search);
    await user.type(search, "dem-1a23");
    expect(screen.getByText("DEM1A23")).toBeVisible();
    expect(screen.queryByText("FROTA NORTE")).not.toBeInTheDocument();
    await user.clear(search);
    await user.type(search, "sem correspondência");
    expect(
      screen.getByText("Nenhum veículo corresponde à busca"),
    ).toBeVisible();
    expect(
      screen.queryByText("Nenhum veículo ativo cadastrado"),
    ).not.toBeInTheDocument();
    expect(listInstitutionalVehicles).toHaveBeenCalledOnce();
  });

  it("explains an empty catalogue to an operator without offering management", async () => {
    vi.mocked(listInstitutionalVehicles).mockResolvedValue([]);
    renderPage("Porteiro");
    expect(
      await screen.findByText("Nenhum veículo ativo cadastrado"),
    ).toBeVisible();
    expect(
      screen.getByText(
        "O setor responsável ainda não disponibilizou veículos ativos.",
      ),
    ).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Novo veículo" }),
    ).not.toBeInTheDocument();
  });

  it("lets Administrador consult active and deactivated vehicles without changing them", async () => {
    vi.mocked(listInactiveInstitutionalVehicles).mockResolvedValue([
      { ...vehicle, id: 9, plate: "INA1C23" },
    ]);
    const user = userEvent.setup();
    renderPage("Administrador");
    await screen.findByText("DEM1A23");
    expect(
      screen.getByText(
        "Consulta. As alterações são feitas pelo Setor de Transporte.",
      ),
    ).toBeVisible();
    for (const name of ["Novo veículo", "Editar", "Desativar"])
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Ver desativados" }));
    expect(await screen.findByText("INA1C23")).toBeVisible();
    expect(
      screen.queryByRole("button", { name: /Reativar/ }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Voltar aos ativos" }));
    expect(screen.getByText("DEM1A23")).toBeVisible();
  });
});
