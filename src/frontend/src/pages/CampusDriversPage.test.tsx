import { render, screen, waitFor, within } from "@testing-library/react";
import { runFramesBeforeRender } from "../test/animationFrame";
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
import { correctVehicleType } from "../features/access-records/services/vehicleTypesService";
import { CampusDriversPage } from "./CampusDriversPage";
import { MemoryRouter } from "react-router-dom";
vi.mock("../features/access-records/services/vehicleTypesService", () => ({
  correctVehicleType: vi.fn(),
}));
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

  it("moves the focus to the type even when the frame comes before the render", async () => {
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
    runFramesBeforeRender();
    await operator.click(
      within(panel).getByRole("button", { name: "Vincular veículo" }),
    );
    expect(await within(panel).findByText(text)).toBeVisible();
    await waitFor(() => expect(type).toHaveFocus());
    expect(type).toHaveAccessibleDescription(text);
    expect(addCampusDriverVehicle).toHaveBeenCalledOnce();
  });

  async function sendType(vehicleType: string | null) {
    const operator = userEvent.setup();
    renderRegistry();
    vi.mocked(searchCampusDrivers).mockResolvedValue({
      items: [
        { ...person, vehicleType },
        { ...person, name: "Condutora Fictícia", personId: 32, vehicleType },
        { ...person, plate: "QAZ8R14", vehicleId: 43 },
      ],
      totalCount: 3,
      page: 1,
      pageSize: 25,
    });
    await screen.findByText(person.name);
    await operator.click(
      screen.getByRole("button", { name: "Aplicar filtros" }),
    );
    await screen.findByText("Condutora Fictícia");
    const trigger = screen.getByRole("button", {
      name: `${vehicleType ? "Corrigir" : "Informar"} tipo do veículo QAZ8R12, de ${person.name}`,
    });
    await operator.click(trigger);
    const dialog = screen.getByRole("dialog", {
      name: "Corrigir tipo do veículo",
    });
    await operator.click(
      within(dialog).getByRole("combobox", { name: "Tipo correto" }),
    );
    await operator.click(
      await screen.findByRole("option", { name: "Motocicleta" }),
    );
    await operator.type(
      within(dialog).getByLabelText("Motivo da correção"),
      "Tipo fictício errado",
    );
    await operator.click(
      within(dialog).getByRole("button", { name: "Corrigir tipo" }),
    );
    return { dialog, operator, trigger };
  }

  it.each(["Van", null])(
    "corrects the type %s for everyone linked to the vehicle",
    async (vehicleType) => {
      vi.mocked(correctVehicleType).mockResolvedValue("Motocicleta");
      const { dialog, operator, trigger } = await sendType(vehicleType);
      const notice = await screen.findByText(
        "Tipo do veículo QAZ8R12 corrigido para Motocicleta.",
      );
      expect(dialog).not.toBeInTheDocument();
      expect(correctVehicleType).toHaveBeenCalledExactlyOnceWith(41, {
        currentVehicleType: vehicleType,
        reason: "Tipo fictício errado",
        vehicleType: "Motocicleta",
      });
      expect(screen.getAllByText("Motocicleta")).toHaveLength(2);
      expect(screen.getAllByText("Automóvel")).toHaveLength(1);
      await waitFor(() => expect(trigger).toHaveFocus());
      await operator.click(
        screen.getByRole("button", { name: "Fechar mensagem" }),
      );
      expect(notice).not.toBeInTheDocument();
    },
  );

  it.each([true, false])(
    "consults the registry after a stale type (still listed: %s)",
    async (listed) => {
      vi.mocked(correctVehicleType).mockRejectedValue({
        isAxiosError: true,
        response: {
          status: 409,
          data: { errors: { currentVehicleType: ["O tipo mudou."] } },
        },
      });
      const { dialog, operator, trigger } = await sendType("Van");
      expect(await within(dialog).findByRole("alert")).toHaveTextContent(
        "O tipo mudou.",
      );
      vi.mocked(searchCampusDrivers).mockResolvedValue({
        items: listed ? [{ ...person, vehicleType: "Caminhonete" }] : [],
        totalCount: listed ? 1 : 0,
        page: 1,
        pageSize: 25,
      });
      await operator.click(
        within(dialog).getByRole("button", { name: "Conferir tipo gravado" }),
      );
      expect(
        await within(dialog).findByText(
          listed ? /agora é Caminhonete/ : /não aparece mais nesta lista/,
        ),
      ).toBeVisible();
      expect(correctVehicleType).toHaveBeenCalledOnce();
      await operator.click(
        within(dialog).getByRole("button", { name: "Cancelar" }),
      );
      if (listed) await waitFor(() => expect(trigger).toHaveFocus());
    },
  );

  it("lets Administrador search the registry without any action on it", async () => {
    vi.mocked(searchCampusDrivers).mockResolvedValue({
      items: [person],
      totalCount: 1,
      page: 1,
      pageSize: 25,
    });
    vi.mocked(useAuthenticatedSession).mockReturnValue({
      user: { id: 1, profileName: "Administrador" },
    } as ReturnType<typeof useAuthenticatedSession>);
    render(
      <MemoryRouter>
        <CampusDriversPage />
      </MemoryRouter>,
    );
    expect(await screen.findByText(person.name)).toBeVisible();
    expect(
      screen.getByText(
        "Consulta. As alterações são feitas pelo Setor de Transporte.",
      ),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Aplicar filtros" }),
    ).toBeEnabled();
    expect(
      screen.queryByRole("button", {
        name: /Novo pré-cadastro|Vincular|Desativar|tipo do veículo/,
      }),
    ).not.toBeInTheDocument();
  });
});
