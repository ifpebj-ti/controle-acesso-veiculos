import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  useAuthenticatedSession,
  type ProfileName,
} from "../features/authentication";
import {
  addCampusDriverVehicle,
  deactivateCampusDriver,
  searchCampusDrivers,
} from "../features/person-preregistration/services/campusDriversService";
import { CampusDriversPage } from "./CampusDriversPage";
import { MemoryRouter } from "react-router-dom";
vi.mock("../features/authentication", () => ({
  useAuthenticatedSession: vi.fn(),
}));
const { confirm } = vi.hoisted(() => ({ confirm: vi.fn() }));
vi.mock("../components/ui/confirmationContext", () => ({
  useConfirmation: () => confirm,
}));
vi.mock(
  "../features/person-preregistration/services/campusDriversService",
  async () => {
    const actual = await vi.importActual<
      typeof import("../features/person-preregistration/services/campusDriversService")
    >("../features/person-preregistration/services/campusDriversService");
    return {
      ...actual,
      addCampusDriverVehicle: vi.fn(),
      deactivateCampusDriver: vi.fn(),
      searchCampusDrivers: vi.fn(),
    };
  },
);
const person = {
  personId: 31,
  vehicleId: 41,
  name: "Condutor Fictício",
  affiliation: "Aluno" as const,
  plate: "QAZ8R12",
  vehicleType: "Automóvel",
  active: true,
  verifiedAtUtc: "2026-11-12T12:00:00Z",
};

function renderRegistry() {
  vi.mocked(useAuthenticatedSession).mockReturnValue({
    user: { id: 31, profileName: "SetorTransporte" },
  } as ReturnType<typeof useAuthenticatedSession>);
  vi.mocked(searchCampusDrivers).mockResolvedValue({
    items: [person],
    totalCount: 1,
    page: 1,
    pageSize: 25,
  });
  render(
    <MemoryRouter>
      <CampusDriversPage />
    </MemoryRouter>,
  );
}

describe("CampusDriversPage route scope", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(searchCampusDrivers).mockResolvedValue({
      items: [],
      totalCount: 0,
      page: 1,
      pageSize: 25,
    });
  });
  it.each<ProfileName>(["Administrador", "SetorTransporte"])(
    "allows %s to consult the real registry service",
    async (profileName) => {
      vi.mocked(useAuthenticatedSession).mockReturnValue({
        user: { id: 1, profileName },
      } as ReturnType<typeof useAuthenticatedSession>);
      render(
        <MemoryRouter>
          <CampusDriversPage />
        </MemoryRouter>,
      );
      expect(
        await screen.findByText("Nenhuma pessoa encontrada"),
      ).toBeInTheDocument();
      expect(searchCampusDrivers).toHaveBeenCalledOnce();
    },
  );
  it.each<ProfileName>(["Porteiro", "Vigilante"])(
    "does not query the registry for %s",
    (profileName) => {
      vi.mocked(useAuthenticatedSession).mockReturnValue({
        user: { id: 1, profileName },
      } as ReturnType<typeof useAuthenticatedSession>);
      render(
        <MemoryRouter>
          <CampusDriversPage />
        </MemoryRouter>,
      );
      expect(
        screen.getByRole("heading", { name: "Acesso negado" }),
      ).toBeInTheDocument();
      expect(searchCampusDrivers).not.toHaveBeenCalled();
    },
  );

  it("links a validated vehicle to the selected person", async () => {
    const operator = userEvent.setup();
    vi.mocked(addCampusDriverVehicle).mockResolvedValue({
      ...person,
      vehicleId: 42,
      plate: "QAZ8R13",
    });
    renderRegistry();
    await operator.click(
      await screen.findByRole("button", { name: /vincular outro veículo a/i }),
    );
    const panel = screen.getByRole("region", {
      name: "Vincular outro veículo",
    });
    const plate = within(panel).getByRole("textbox", {
      name: "Placa do veículo",
    });
    const submit = within(panel).getByRole("button", {
      name: "Vincular veículo",
    });

    expect(plate).toHaveFocus();
    await operator.click(submit);
    expect(plate).toHaveAttribute("aria-invalid", "true");
    expect(addCampusDriverVehicle).not.toHaveBeenCalled();

    await operator.click(plate);
    await operator.paste(" qaz - 8r13 ");
    await operator.type(plate, "999");
    expect(plate).toHaveValue("QAZ8R13");
    await operator.click(
      within(panel).getByRole("combobox", { name: "Tipo do veículo" }),
    );
    await operator.click(
      await screen.findByRole("option", { name: "Automóvel" }),
    );
    await operator.click(submit);

    expect(addCampusDriverVehicle).toHaveBeenCalledExactlyOnceWith(
      person.personId,
      {
        plate: "QAZ8R13",
        vehicleType: "Automóvel",
      },
    );
    await waitFor(() => expect(panel).not.toBeInTheDocument());
  });

  it.each([false, true])(
    "respects the deactivation confirmation (%s)",
    async (confirmed) => {
      const operator = userEvent.setup();
      confirm.mockResolvedValue(confirmed);
      vi.mocked(deactivateCampusDriver).mockResolvedValue();
      renderRegistry();
      await operator.click(
        await screen.findByRole("button", {
          name: /desativar pré-cadastro de/i,
        }),
      );

      expect(confirm).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          title: "Desativar pré-cadastro?",
          description: expect.stringContaining(person.name),
        }),
      );
      if (confirmed) {
        expect(deactivateCampusDriver).toHaveBeenCalledExactlyOnceWith(
          person.personId,
        );
      } else {
        expect(deactivateCampusDriver).not.toHaveBeenCalled();
      }
    },
  );

  it("names the stored type at the field that has to be reviewed", async () => {
    const operator = userEvent.setup();
    const text =
      "A placa já está cadastrada com o tipo Van. Confira o tipo antes de tentar novamente.";
    vi.mocked(addCampusDriverVehicle).mockRejectedValue({
      isAxiosError: true,
      response: { status: 409, data: { errors: { vehicle: [text] } } },
    });
    renderRegistry();
    await operator.click(
      await screen.findByRole("button", { name: /vincular outro veículo a/i }),
    );
    const panel = screen.getByRole("region", {
      name: "Vincular outro veículo",
    });
    await operator.type(
      within(panel).getByRole("textbox", { name: "Placa do veículo" }),
      "QAZ8R13",
    );
    const type = within(panel).getByRole("combobox", {
      name: "Tipo do veículo",
    });
    await operator.click(type);
    await operator.click(
      await screen.findByRole("option", { name: "Motocicleta" }),
    );
    await operator.click(
      within(panel).getByRole("button", { name: "Vincular veículo" }),
    );
    expect(await within(panel).findByText(text)).toBeVisible();
    await waitFor(() => expect(type).toHaveFocus());
    expect(type).toHaveAccessibleDescription(text);
    expect(addCampusDriverVehicle).toHaveBeenCalledOnce();
  });
});
