import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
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
  registerCampusDriver,
  searchCampusDrivers,
} from "../features/person-preregistration/services/campusDriversService";
import { correctVehicleType } from "../features/access-records/services/vehicleTypesService";
import { CampusDriversPage } from "./CampusDriversPage";
import { MemoryRouter } from "react-router-dom";
import { selectFieldOption } from "../test/selectField";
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
      registerCampusDriver: vi.fn(),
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

  async function fillRegistration(
    operator: ReturnType<typeof userEvent.setup>,
    name: string,
  ) {
    await operator.click(
      screen.getByRole("button", { name: "Novo pré-cadastro" }),
    );
    const form = screen.getByRole("region", { name: "Novo pré-cadastro" });
    await operator.type(within(form).getByLabelText("Nome completo"), name);
    await selectFieldOption(
      operator,
      within(form).getByRole("combobox", { name: "Vínculo" }),
      "Aluno",
    );
    fireEvent.change(within(form).getByLabelText("Data de nascimento"), {
      target: { value: "2000-01-01" },
    });
    await operator.click(within(form).getByRole("checkbox"));
    await operator.type(
      within(form).getByLabelText("Placa do veículo"),
      "QAZ8R13",
    );
    await selectFieldOption(
      operator,
      within(form).getByRole("combobox", { name: "Tipo do veículo" }),
      "Automóvel",
    );
    return form;
  }

  /** Sends a registration that gets no answer. */
  async function loseRegistration() {
    const operator = userEvent.setup();
    renderRegistry();
    await screen.findByText(person.name);
    const form = await fillRegistration(operator, "Pessoa Fictícia");
    vi.mocked(registerCampusDriver).mockRejectedValueOnce({
      code: "ERR_NETWORK",
      isAxiosError: true,
    });
    await operator.click(
      within(form).getByRole("button", { name: "Pré-cadastrar" }),
    );
    const alert = await within(form).findByRole("alert");
    expect(alert).toHaveTextContent("nada será gravado duas vezes");
    return { alert, form, operator };
  }

  it("sends an unanswered registration again from the message, with the keyboard", async () => {
    const { alert, form, operator } = await loseRegistration();
    expect(alert).toHaveFocus();
    expect(
      screen.queryByText(/O resultado continua incerto/),
    ).not.toBeInTheDocument();
    vi.mocked(registerCampusDriver).mockResolvedValueOnce(person);
    await operator.tab();
    await operator.keyboard("{Enter}");
    expect(await screen.findByText(/^Condutor pré-cadastrado\./)).toBeVisible();
    expect(form).not.toBeInTheDocument();
    const [[first], [second]] = vi.mocked(registerCampusDriver).mock.calls;
    expect(second).toEqual(first);
  });

  it("still offers the new attempt after the form is closed", async () => {
    const { operator } = await loseRegistration();
    await operator.click(screen.getByRole("button", { name: "Cancelar" }));
    let answer!: (value: typeof person) => void;
    vi.mocked(registerCampusDriver).mockReturnValueOnce(
      new Promise((resolve) => (answer = resolve)),
    );
    await operator.click(
      screen.getByRole("button", { name: "Tentar de novo" }),
    );
    expect(screen.getByText("Enviando de novo…")).toBeVisible();
    answer(person);
    expect(await screen.findByText(/^Condutor pré-cadastrado\./)).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Novo pré-cadastro" }),
    ).toBeEnabled();
  });

  it.each(["vehicle", "possibleDuplicate"])(
    "tells why the new attempt was refused with the form closed (%s)",
    async (field) => {
      const { operator } = await loseRegistration();
      await operator.click(screen.getByRole("button", { name: "Cancelar" }));
      vi.mocked(registerCampusDriver).mockRejectedValueOnce({
        isAxiosError: true,
        response: {
          data: { errors: { [field]: ["Motivo fictício da recusa."] } },
          status: 409,
        },
      });
      await operator.click(
        screen.getByRole("button", { name: "Tentar de novo" }),
      );
      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent(
        "Motivo fictício da recusa. O pré-cadastro não foi gravado. Para continuar, abra um novo pré-cadastro e preencha de novo.",
      );
      expect(alert).toHaveFocus();
      await operator.click(
        screen.getByRole("button", { name: "Novo pré-cadastro" }),
      );
      expect(alert).not.toBeInTheDocument();
    },
  );

  it("uses another key for another person after the doubt ends in a refusal", async () => {
    const { form, operator } = await loseRegistration();
    vi.mocked(registerCampusDriver)
      .mockRejectedValueOnce({
        isAxiosError: true,
        response: {
          data: { errors: { possibleDuplicate: ["Homônimo fictício."] } },
          status: 409,
        },
      })
      .mockResolvedValueOnce(person);
    await operator.click(
      within(form).getByRole("button", { name: "Tentar de novo" }),
    );
    await within(form).findByRole("checkbox", { name: /outra pessoa/ });
    await operator.click(
      within(form).getByRole("button", { name: "Cancelar" }),
    );
    const another = await fillRegistration(operator, "Outra Pessoa");
    await operator.click(
      within(another).getByRole("button", { name: "Pré-cadastrar" }),
    );
    await screen.findByText(/^Condutor pré-cadastrado\./);
    const [first, second, third] = vi
      .mocked(registerCampusDriver)
      .mock.calls.map(([body]) => body.requestKey);
    expect(second).toBe(first);
    expect(third).not.toBe(first);
  });

  it("does not take the cursor from who searches when the answer is late", async () => {
    const { form, operator } = await loseRegistration();
    let fail!: (reason: unknown) => void;
    vi.mocked(registerCampusDriver).mockReturnValueOnce(
      new Promise((_resolve, reject) => (fail = reject)),
    );
    await operator.click(
      within(form).getByRole("button", { name: "Tentar de novo" }),
    );
    const search = screen.getByRole("searchbox");
    await operator.type(search, "Pes");
    fail({ code: "ERR_NETWORK", isAxiosError: true });
    expect(await within(form).findByRole("alert")).toBeVisible();
    expect(search).toHaveFocus();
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
