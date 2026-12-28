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

import { ConfirmationProvider } from "../components/ui/ConfirmationProvider";
import {
  type ProfileName,
  useAuthenticatedSession,
} from "../features/authentication";
import {
  cancelEventAuthorization,
  createEventAuthorization,
  searchEventAuthorizations,
  updateEventAuthorization,
  type EventAuthorization,
  type EventAuthorizationPage,
} from "../features/event-authorizations";
import {
  describeApiError,
  getApiValidationErrors,
} from "../services/api-errors";
import { expectNoSeriousAccessibilityViolations } from "../test/accessibility";
import { selectFieldOption } from "../test/selectField";
import { EventsPage } from "./EventsPage";

vi.mock("../features/authentication", () => ({
  useAuthenticatedSession: vi.fn(),
}));
vi.mock(
  "../features/event-authorizations/services/eventAuthorizationsService",
  () => ({
    cancelEventAuthorization: vi.fn(),
    createEventAuthorization: vi.fn(),
    searchEventAuthorizations: vi.fn(),
    updateEventAuthorization: vi.fn(),
  }),
);
vi.mock("../services/api-errors", () => ({
  describeApiError: vi.fn(),
  getApiValidationErrors: vi.fn(),
}));

const authorization: EventAuthorization = {
  active: true,
  area: "Pátio de Teste",
  createdAtUtc: "2030-05-01T12:00:00Z",
  createdById: 1,
  endsAtUtc: "2030-05-10T20:00:00Z",
  id: 7,
  name: "Evento Fictício",
  notes: "Dados exclusivos para teste.",
  overnightAllowed: false,
  parkingLocation: "Externo",
  responsible: "Coordenação Fictícia",
  responsibleContact: "eventos@example.test",
  responsibleEmail: "eventos@example.test",
  responsiblePhone: "+5581999990000",
  startsAtUtc: "2030-05-10T12:00:00Z",
  updatedAtUtc: null,
  updatedById: null,
  vehicleRules: [
    {
      id: 9,
      plate: null,
      presentQuantity: 1,
      quantity: 3,
      remainingQuantity: 2,
      totalEntries: 5,
      vehicleType: "AUTOMÓVEL",
    },
    {
      id: 10,
      plate: "TST1A23",
      presentQuantity: 1,
      quantity: 1,
      remainingQuantity: 0,
      totalEntries: 3,
      vehicleType: "AUTOMÓVEL",
    },
  ],
};

const populatedPage: EventAuthorizationPage = {
  items: [authorization],
  page: 1,
  pageSize: 10,
  totalCount: 1,
  totalPages: 1,
};
const emptyPage: EventAuthorizationPage = {
  items: [],
  page: 1,
  pageSize: 10,
  totalCount: 0,
  totalPages: 0,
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
    expiresAtUtc: "2030-05-01T22:00:00Z",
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
        <EventsPage />
      </MemoryRouter>
    </ConfirmationProvider>,
  );
}

async function fillRequiredForm(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("Nome do evento"), "Encontro de Teste");
  await user.type(screen.getByLabelText("Responsável"), "Setor de Teste");
  await user.type(
    screen.getByLabelText("E-mail do organizador"),
    "eventos@example.test",
  );
  await user.type(screen.getByLabelText("Local ou área"), "Pátio Fictício");
  await user.type(screen.getByLabelText("Início"), "2030-06-10T08:00");
  await user.type(screen.getByLabelText("Fim"), "2030-06-10T18:00");
  await user.type(screen.getByLabelText("Placa"), "TST-1A23");
  await user.type(screen.getByLabelText("Tipo do veículo"), "Automóvel");
}

describe("EventsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(searchEventAuthorizations).mockResolvedValue(populatedPage);
    vi.mocked(describeApiError).mockReturnValue({
      kind: "network",
      message: "Não foi possível consultar as autorizações.",
    });
    vi.mocked(getApiValidationErrors).mockReturnValue({});
  });

  it.each(["Porteiro", "Vigilante"] as const)(
    "lets %s consult events without maintenance actions",
    async (profileName) => {
      renderPage(profileName);
      expect(await screen.findByText(authorization.name)).toBeInTheDocument();
      expect(
        screen.getByRole("heading", {
          name: "Consultar eventos e autorizações",
        }),
      ).toBeInTheDocument();
      expect(screen.getByText("No campus agora").nextSibling).toHaveTextContent(
        "2 de 4",
      );
      expect(screen.getByText("(81) 99999-0000")).toBeInTheDocument();
      expect(screen.getByText("Estacionamento: Externo")).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Nova autorização" }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Editar" }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Cancelar autorização" }),
      ).not.toBeInTheDocument();
      expect(createEventAuthorization).not.toHaveBeenCalled();
      expect(updateEventAuthorization).not.toHaveBeenCalled();
      expect(cancelEventAuthorization).not.toHaveBeenCalled();
    },
  );

  it("presents legacy events safely and requires contact only when editing", async () => {
    const legacyEvent: EventAuthorization = {
      ...authorization,
      parkingLocation: "ADefinir",
      responsibleContact: null,
      responsibleEmail: null,
      responsiblePhone: null,
    };
    vi.mocked(searchEventAuthorizations).mockResolvedValue({
      ...populatedPage,
      items: [legacyEvent],
    });
    vi.mocked(updateEventAuthorization).mockResolvedValue({
      ...legacyEvent,
      parkingLocation: "Interno",
      responsiblePhone: "+5581999990000",
    });
    const user = userEvent.setup();
    renderPage();

    expect(
      await screen.findByText("Contato não informado"),
    ).toBeInTheDocument();
    expect(screen.getByText("Estacionamento: A definir")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Editar" }));
    const contact = screen.getByLabelText("Telefone do organizador");
    expect(contact).toHaveValue("");
    await user.click(screen.getByRole("button", { name: "Salvar alterações" }));
    expect(
      await screen.findByText("Informe o e-mail ou o telefone do organizador."),
    ).toBeInTheDocument();
    expect(contact).toHaveFocus();
    expect(updateEventAuthorization).not.toHaveBeenCalled();
    await user.type(contact, "+55 81 99999-0000");
    const parking = screen.getByLabelText("Estacionamento");
    parking.focus();
    await user.keyboard("{Enter}{ArrowDown}{Enter}");
    expect(parking).toHaveTextContent("Interno");
    await user.click(screen.getByRole("button", { name: "Salvar alterações" }));

    await waitFor(() =>
      expect(updateEventAuthorization).toHaveBeenCalledWith(
        legacyEvent.id,
        expect.objectContaining({
          parkingLocation: "Interno",
          responsibleEmail: null,
          responsiblePhone: "+5581999990000",
        }),
      ),
    );
  });

  it("shows the vehicles present, the free slots and every entry", async () => {
    renderPage();
    await screen.findByText(authorization.name);
    const summary = screen.getByRole("region", {
      name: "Resumo dos eventos e autorizações",
    });
    expect(
      within(summary).getByText("Eventos encontrados").nextSibling,
    ).toHaveTextContent("1");
    expect(
      within(summary).getByText("Veículos no campus agora").nextSibling,
    ).toHaveTextContent("2");
    expect(
      within(summary).getByText("Vagas livres").nextSibling,
    ).toHaveTextContent("2");
    expect(
      within(summary).getByText("Total de entradas").nextSibling,
    ).toHaveTextContent("8");
    expect(within(summary).getByText(/do limite de 4/)).toBeInTheDocument();
    const card = within(
      screen.getByText(authorization.name).closest("article")!,
    );
    expect(card.getByText("No campus agora").nextSibling).toHaveTextContent(
      "2 de 4",
    );
    expect(card.getByText("Vagas livres").nextSibling).toHaveTextContent("2");
    expect(card.getByText("Total de entradas").nextSibling).toHaveTextContent(
      "8",
    );
    expect(
      card.getByText("Placa TST1A23 · Automóvel").nextSibling,
    ).toHaveTextContent("No campus agora · 3 entradas");
    expect(card.getByText("Automóvel").nextSibling).toHaveTextContent(
      "1 de 3 no campus · 5 entradas",
    );
  });

  it("distinguishes query failure from a successful empty result and retries", async () => {
    vi.mocked(searchEventAuthorizations)
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce(emptyPage);
    const user = userEvent.setup();
    renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível consultar as autorizações.",
    );
    expect(
      screen.queryByText("Mostrando 0 de 0 autorização(ões)"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText("Nenhuma autorização encontrada"),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(
      await screen.findByText("Mostrando 0 de 0 autorização(ões)"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Nenhuma autorização encontrada"),
    ).toBeInTheDocument();
  });

  it("associates local validation errors with event fields", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(authorization.name);
    await user.click(screen.getByRole("button", { name: "Nova autorização" }));
    await user.click(screen.getByRole("button", { name: "Criar autorização" }));
    const name = screen.getByLabelText("Nome do evento");
    const error = await screen.findByText("Informe o nome do evento.");
    expect(name).toHaveAttribute("aria-invalid", "true");
    expect(name).toHaveAttribute(
      "aria-describedby",
      "event-name-hint event-name-error",
    );
    expect(error).toHaveAttribute("id", "event-name-error");
    expect(createEventAuthorization).not.toHaveBeenCalled();
  });

  it("rejects an invalid specific plate without losing the event data", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(authorization.name);
    await user.click(screen.getByRole("button", { name: "Nova autorização" }));
    await fillRequiredForm(user);
    expect(
      screen.getByRole("radio", { name: "Placa conhecida" }),
    ).toBeChecked();
    const plate = screen.getByLabelText("Placa");
    await user.clear(plate);
    await user.type(plate, "tst-1234567");
    expect(plate).toHaveValue("TST-1234");
    await user.clear(plate);
    await user.type(plate, "777777");
    await user.click(screen.getByRole("button", { name: "Criar autorização" }));

    expect(
      await screen.findByText(
        "Informe uma placa no formato ABC-1234 ou ABC1D23.",
      ),
    ).toBeInTheDocument();
    expect(plate).toHaveValue("777777");
    expect(plate).toHaveAttribute("aria-invalid", "true");
    expect(plate).toHaveAttribute(
      "aria-describedby",
      expect.stringContaining("event-rule-0-plate-error"),
    );
    expect(screen.getByLabelText("Nome do evento")).toHaveValue(
      "Encontro de Teste",
    );
    expect(createEventAuthorization).not.toHaveBeenCalled();
  });

  it("associates an invalid contact with its hint and preserves event data", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(authorization.name);
    await user.click(screen.getByRole("button", { name: "Nova autorização" }));
    await fillRequiredForm(user);
    const contact = screen.getByLabelText("Telefone do organizador");
    await user.clear(contact);
    await user.type(contact, "777777");
    await user.click(screen.getByRole("button", { name: "Criar autorização" }));

    expect(
      await screen.findByText(
        "Informe um telefone com DDD, por exemplo (81) 99999-0000.",
      ),
    ).toBeInTheDocument();
    expect(contact).toHaveValue("777777");
    expect(contact).toHaveAttribute(
      "aria-describedby",
      "event-responsible-phone-hint event-responsible-phone-error",
    );
    expect(screen.getByLabelText("Nome do evento")).toHaveValue(
      "Encontro de Teste",
    );
    expect(createEventAuthorization).not.toHaveBeenCalled();
  });

  it("associates validation errors returned by the API with their fields", async () => {
    vi.mocked(createEventAuthorization).mockRejectedValue(
      new Error("validation"),
    );
    refuseWith({
      name: "Nome fictício inválido.",
      parkingLocation: "Revise o estacionamento informado.",
      responsibleContact: "Revise o contato informado.",
    });
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(authorization.name);
    await user.click(screen.getByRole("button", { name: "Nova autorização" }));
    await fillRequiredForm(user);
    await user.click(screen.getByRole("button", { name: "Criar autorização" }));

    const name = screen.getByLabelText("Nome do evento");
    const error = await screen.findByText("Nome fictício inválido.");
    expect(name).toHaveAttribute(
      "aria-describedby",
      "event-name-hint event-name-error",
    );
    expect(name).toHaveAttribute("aria-invalid", "true");
    expect(error).toHaveAttribute("id", "event-name-error");
    expect(screen.getByText("Revise o contato informado.")).toHaveAttribute(
      "id",
      "event-responsible-phone-error",
    );
    expect(screen.getByLabelText("Telefone do organizador")).toHaveAttribute(
      "aria-describedby",
      "event-responsible-phone-hint event-responsible-phone-error",
    );
    expect(
      screen.getByText("Revise o estacionamento informado."),
    ).toHaveAttribute("id", "event-parking-location-error");
    expect(screen.getByLabelText("Estacionamento")).toHaveAttribute(
      "aria-describedby",
      "event-parking-hint event-parking-location-error",
    );
  });

  it("associates backend rule errors with the rule and its relevant controls", async () => {
    vi.mocked(createEventAuthorization).mockRejectedValue(
      new Error("validation"),
    );
    refuseWith({
      "vehicleRules[0]":
        "O tipo é obrigatório, deve possuir até 50 caracteres e a quantidade deve estar entre 1 e 1000.",
    });
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(authorization.name);
    await user.click(screen.getByRole("button", { name: "Nova autorização" }));
    await fillRequiredForm(user);
    await user.click(screen.getByRole("button", { name: "Criar autorização" }));

    const rule = await screen.findByRole("group", { name: "Veículo 1" });
    const ruleError = screen.getByText(
      "O tipo é obrigatório, deve possuir até 50 caracteres e a quantidade deve estar entre 1 e 1000.",
    );
    expect(ruleError).toHaveAttribute("id", "event-rule-0-error");
    expect(rule).toHaveAttribute("aria-describedby", "event-rule-0-error");
    expect(screen.getByLabelText("Tipo do veículo")).toHaveAttribute(
      "aria-describedby",
      expect.stringContaining("event-rule-0-error"),
    );
    expect(screen.getByLabelText("Placa")).toHaveAttribute(
      "aria-describedby",
      expect.stringContaining("event-rule-0-error"),
    );
    expect(screen.getAllByText(ruleError.textContent ?? "")).toHaveLength(1);
  });

  it.each(["SetorTransporte"] as const)(
    "lets %s create an authorization through the real feature boundary",
    async (profileName) => {
      vi.mocked(createEventAuthorization).mockResolvedValue({
        ...authorization,
        id: 11,
        name: "Encontro de Teste",
      });
      const user = userEvent.setup();
      renderPage(profileName);
      await screen.findByText(authorization.name);
      await user.click(
        screen.getByRole("button", { name: "Nova autorização" }),
      );
      await fillRequiredForm(user);
      await user.click(
        screen.getByRole("button", { name: "Criar autorização" }),
      );
      await waitFor(() =>
        expect(createEventAuthorization).toHaveBeenCalledTimes(1),
      );
      expect(createEventAuthorization).toHaveBeenCalledWith(
        expect.objectContaining({
          parkingLocation: "ADefinir",
          responsibleEmail: "eventos@example.test",
          responsiblePhone: null,
          vehicleRules: [
            { plate: "TST1A23", quantity: 1, vehicleType: "Automóvel" },
          ],
        }),
      );
      expect(
        vi.mocked(createEventAuthorization).mock.calls[0][0],
      ).not.toHaveProperty("expectedVersionUtc");
      expect(
        await screen.findByText("Autorização criada com sucesso."),
      ).toBeInTheDocument();
    },
  );

  it("edits an active authorization and preserves the API identifier", async () => {
    vi.mocked(updateEventAuthorization).mockResolvedValue({
      ...authorization,
      name: "Evento Atualizado",
    });
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(authorization.name);
    await user.click(screen.getByRole("button", { name: "Editar" }));
    const name = screen.getByLabelText("Nome do evento");
    await user.clear(name);
    await user.type(name, "Evento Atualizado");
    await user.click(screen.getByRole("button", { name: "Salvar alterações" }));

    await waitFor(() =>
      expect(updateEventAuthorization).toHaveBeenCalledWith(
        authorization.id,
        expect.objectContaining({ name: "Evento Atualizado" }),
      ),
    );
    expect(
      await screen.findByText("Autorização atualizada com sucesso."),
    ).toBeInTheDocument();
  });

  it("never presents repeated entries as more vehicles than the limit", async () => {
    vi.mocked(searchEventAuthorizations).mockResolvedValue({
      ...populatedPage,
      items: [
        { ...authorization, vehicleRules: [authorization.vehicleRules[1]] },
      ],
    });
    const { container } = renderPage();
    await screen.findByText(authorization.name);
    expect(
      screen.getByText("Total de entradas", { selector: "dt" }).nextSibling,
    ).toHaveTextContent("3");
    expect(container).not.toHaveTextContent("3 de 1");
    expect(container.querySelector<HTMLElement>(".track > span")).toHaveStyle({
      width: "100%",
    });
  });

  it("offers a call and a message to the organizer without extra recipients", async () => {
    vi.mocked(searchEventAuthorizations).mockResolvedValue({
      ...populatedPage,
      items: [{ ...authorization, responsibleEmail: "a?bcc=x@example.test" }],
    });
    renderPage("Porteiro");
    expect(
      await screen.findByRole("link", { name: "Ligar para (81) 99999-0000" }),
    ).toHaveAttribute("href", "tel:+5581999990000");
    expect(
      screen.getByRole("link", { name: "Escrever para a?bcc=x@example.test" }),
    ).toHaveAttribute("href", "mailto:a%3Fbcc%3Dx@example.test");
  });

  it("shows an old contact as text and asks for a valid one when editing", async () => {
    vi.mocked(searchEventAuthorizations).mockResolvedValue({
      ...populatedPage,
      items: [
        {
          ...authorization,
          responsibleContact: "ramal 123",
          responsibleEmail: null,
          responsiblePhone: null,
        },
      ],
    });
    const user = userEvent.setup();
    renderPage();
    expect(await screen.findByText("ramal 123")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Editar" }));
    expect(screen.getByLabelText("E-mail do organizador")).toHaveValue("");
    expect(
      screen.getByLabelText("E-mail do organizador"),
    ).toHaveAccessibleDescription(/Contato atual: ramal 123/);
  });

  it("formats the phone and accepts it as the only contact", async () => {
    vi.mocked(createEventAuthorization).mockResolvedValue(authorization);
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(authorization.name);
    await user.click(screen.getByRole("button", { name: "Nova autorização" }));
    await fillRequiredForm(user);
    await user.clear(screen.getByLabelText("E-mail do organizador"));
    await user.type(
      screen.getByLabelText("Telefone do organizador"),
      "081 3726.1234",
    );
    await user.tab();
    expect(screen.getByLabelText("Telefone do organizador")).toHaveValue(
      "(81) 3726-1234",
    );
    await user.click(screen.getByRole("button", { name: "Criar autorização" }));
    await waitFor(() =>
      expect(createEventAuthorization).toHaveBeenCalledWith(
        expect.objectContaining({
          responsibleEmail: null,
          responsiblePhone: "+558137261234",
        }),
      ),
    );
  });

  it("marks what is missing only after trying to save", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(authorization.name);
    await user.click(screen.getByRole("button", { name: "Nova autorização" }));
    const name = screen.getByLabelText("Nome do evento");
    await user.click(name);
    await user.tab();
    await user.click(screen.getByLabelText("Responsável"));
    expect(name).toBeValid();

    await user.click(screen.getByRole("button", { name: "Criar autorização" }));
    await waitFor(() => expect(name).toBeInvalid());
    expect(name).toHaveFocus();
    expect(createEventAuthorization).not.toHaveBeenCalled();
  });

  it("clears the missing contact error when the e-mail is typed", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(authorization.name);
    await user.click(screen.getByRole("button", { name: "Nova autorização" }));
    await user.click(screen.getByRole("button", { name: "Criar autorização" }));
    const missing = "Informe o e-mail ou o telefone do organizador.";
    expect(await screen.findByText(missing)).toBeInTheDocument();
    await user.type(screen.getByLabelText("E-mail do organizador"), "a");
    expect(screen.queryByText(missing)).not.toBeInTheDocument();
  });

  it("locks vehicles that already entered and still accepts new ones", async () => {
    vi.mocked(updateEventAuthorization).mockResolvedValue(authorization);
    vi.mocked(searchEventAuthorizations).mockResolvedValue({
      ...populatedPage,
      items: [
        {
          ...authorization,
          updatedAtUtc: "2030-05-02T12:00:00.123456Z",
          vehicleRules: [
            {
              ...authorization.vehicleRules[0],
              presentQuantity: 2,
              remainingQuantity: 1,
            },
            authorization.vehicleRules[1],
          ],
        },
      ],
    });
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(authorization.name);
    await user.click(screen.getByRole("button", { name: "Editar" }));

    const plateRow = screen.getByRole("group", { name: "Veículo 2" });
    expect(plateRow).toHaveTextContent("Placa TST1A23 · Automóvel");
    expect(plateRow).toHaveTextContent(/não pode ser removido nem trocado/);
    expect(within(plateRow).queryByRole("textbox")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Remover veículo/ }),
    ).not.toBeInTheDocument();

    const quantity = screen.getByLabelText("Número de vagas");
    expect(quantity).toHaveAttribute("min", "2");
    await user.clear(quantity);
    await user.type(quantity, "1");
    await user.click(screen.getByRole("button", { name: "Salvar alterações" }));
    expect(
      await screen.findByText(
        "O número de vagas não pode ser menor que os veículos no campus agora (2).",
      ),
    ).toBeInTheDocument();
    expect(quantity).toHaveFocus();
    expect(updateEventAuthorization).not.toHaveBeenCalled();

    await user.clear(quantity);
    await user.type(quantity, "2");
    await user.click(screen.getByRole("button", { name: "Adicionar veículo" }));
    await waitFor(() => expect(screen.getByLabelText("Placa")).toHaveFocus());
    await user.keyboard("new1b23");
    await user.type(screen.getByLabelText("Tipo do veículo"), "Van");
    await user.click(screen.getByRole("button", { name: "Salvar alterações" }));

    await waitFor(() =>
      expect(updateEventAuthorization).toHaveBeenCalledWith(authorization.id, {
        area: authorization.area,
        endsAtUtc: "2030-05-10T20:00:00.000Z",
        expectedVersionUtc: "2030-05-02T12:00:00.123456Z",
        name: authorization.name,
        notes: authorization.notes,
        overnightAllowed: false,
        parkingLocation: "Externo",
        responsible: authorization.responsible,
        responsibleEmail: "eventos@example.test",
        responsiblePhone: "+5581999990000",
        startsAtUtc: "2030-05-10T12:00:00.000Z",
        vehicleRules: [
          { plate: null, quantity: 2, vehicleType: "Automóvel" },
          { plate: "TST1A23", quantity: 1, vehicleType: "Automóvel" },
          { plate: "NEW1B23", quantity: 1, vehicleType: "Van" },
        ],
      }),
    );
  });

  it("explains that a type without plate shares its slots", async () => {
    vi.mocked(createEventAuthorization).mockResolvedValue(authorization);
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(authorization.name);
    await user.click(screen.getByRole("button", { name: "Nova autorização" }));
    await fillRequiredForm(user);
    expect(screen.queryByLabelText("Número de vagas")).not.toBeInTheDocument();
    await user.click(
      screen.getByRole("radio", { name: "Sem placa: reservar vagas" }),
    );
    expect(screen.queryByLabelText("Placa")).not.toBeInTheDocument();
    expect(
      screen.getByText(/outro veículo do mesmo tipo pode usar a vaga/),
    ).toBeInTheDocument();
    await user.clear(screen.getByLabelText("Número de vagas"));
    await user.type(screen.getByLabelText("Número de vagas"), "4");
    await user.click(screen.getByRole("button", { name: "Criar autorização" }));
    await waitFor(() =>
      expect(createEventAuthorization).toHaveBeenCalledWith(
        expect.objectContaining({
          vehicleRules: [
            { plate: null, quantity: 4, vehicleType: "Automóvel" },
          ],
        }),
      ),
    );
  });

  describe("refused edits", () => {
    const unusedRules = authorization.vehicleRules.map((rule) => ({
      ...rule,
      presentQuantity: 0,
      remainingQuantity: rule.quantity,
      totalEntries: 0,
    }));

    async function openEdit(errors: Record<string, string>) {
      vi.mocked(searchEventAuthorizations).mockResolvedValue({
        ...populatedPage,
        items: [{ ...authorization, vehicleRules: unusedRules }],
      });
      vi.mocked(updateEventAuthorization).mockRejectedValueOnce(
        new Error("conflict"),
      );
      refuseWith(errors);
      const user = userEvent.setup();
      renderPage();
      await screen.findByText(authorization.name);
      await user.click(screen.getByRole("button", { name: "Editar" }));
      return user;
    }

    it.each([
      ["responsibleEmail", "E-mail do organizador"],
      ["responsiblePhone", "Telefone do organizador"],
      ["responsibleContact", "Telefone do organizador"],
      ["period", "Início"],
      ["vehicleRules[0]", "Tipo do veículo"],
    ])("focuses the field of %s", async (key, label) => {
      const user = await openEdit({ [key]: "Recusa fictícia." });
      await user.click(
        screen.getByRole("button", { name: "Salvar alterações" }),
      );
      const field = screen.getAllByLabelText(label)[0];
      await waitFor(() => expect(field).toHaveFocus());
      expect(field).toHaveAttribute("aria-invalid", "true");
      expect(field).toHaveAccessibleDescription(/Recusa fictícia\./);
      expect(screen.getAllByText("Recusa fictícia.")).toHaveLength(1);
    });

    it("restores a removed vehicle that entered in the meantime", async () => {
      const refusal = "Veículo com entrada registrada não pode ser removido.";
      const user = await openEdit({ "removedVehicleRules[10]": refusal });
      await user.click(
        screen.getByRole("button", { name: "Remover veículo 2" }),
      );
      expect(
        screen.getByRole("button", { name: "Adicionar veículo" }),
      ).toHaveFocus();
      await user.click(
        screen.getByRole("button", { name: "Salvar alterações" }),
      );
      const notice = await screen.findByRole("group", {
        name: /Placa TST1A23 · Automóvel: Veículo com entrada/,
      });
      await waitFor(() => expect(notice).toHaveFocus());

      await user.click(
        screen.getByRole("button", { name: "Recolocar na lista" }),
      );
      expect(screen.queryByText(refusal)).not.toBeInTheDocument();
      const row = screen.getByRole("group", { name: "Veículo 2" });
      expect(row).toHaveTextContent(/não pode ser removido nem trocado/);
      await waitFor(() => expect(row).toHaveFocus());

      vi.mocked(updateEventAuthorization).mockResolvedValue(authorization);
      await user.click(
        screen.getByRole("button", { name: "Salvar alterações" }),
      );
      await waitFor(() =>
        expect(updateEventAuthorization).toHaveBeenLastCalledWith(
          authorization.id,
          expect.objectContaining({
            vehicleRules: [
              { plate: null, quantity: 3, vehicleType: "Automóvel" },
              { plate: "TST1A23", quantity: 1, vehicleType: "Automóvel" },
            ],
          }),
        ),
      );
    });

    it("returns a changed plate to the one that already entered", async () => {
      const user = await openEdit({
        "removedVehicleRules[10]": "Veículo com entrada registrada.",
      });
      const plate = screen.getByLabelText("Placa");
      await user.clear(plate);
      await user.type(plate, "OUT1B23");
      await user.click(
        screen.getByRole("button", { name: "Salvar alterações" }),
      );
      await waitFor(() => expect(plate).toHaveFocus());
      await user.click(
        screen.getByRole("button", {
          name: "Voltar para Placa TST1A23 · Automóvel",
        }),
      );
      const row = screen.getByRole("group", { name: "Veículo 2" });
      expect(row).toHaveTextContent("Placa TST1A23 · Automóvel");
      expect(
        screen.queryByText("Veículo com entrada registrada."),
      ).not.toBeInTheDocument();
    });

    it("does not move a refusal to another vehicle after a removal", async () => {
      const user = await openEdit({ "vehicleRules[0]": "Recusa fictícia." });
      await user.click(
        screen.getByRole("button", { name: "Salvar alterações" }),
      );
      await screen.findByText("Recusa fictícia.");
      await user.click(
        screen.getByRole("button", { name: "Remover veículo 1" }),
      );
      expect(screen.queryByText("Recusa fictícia.")).not.toBeInTheDocument();
    });

    it("shows a cancelled event in the form alert with the focus", async () => {
      const user = await openEdit({ event: "O evento está cancelado." });
      await user.click(
        screen.getByRole("button", { name: "Salvar alterações" }),
      );
      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent("O evento está cancelado.");
      await waitFor(() => expect(alert).toHaveFocus());
    });

    it("keeps the typed data until the current version is requested", async () => {
      const message = "Outra pessoa alterou este evento.";
      const user = await openEdit({ version: message });
      const name = screen.getByLabelText("Nome do evento");
      await user.clear(name);
      await user.type(name, "Nome digitado");
      await user.click(
        screen.getByRole("button", { name: "Salvar alterações" }),
      );
      expect(updateEventAuthorization).toHaveBeenCalledWith(
        authorization.id,
        // Never edited: the creation date is the version.
        expect.objectContaining({
          expectedVersionUtc: authorization.createdAtUtc,
        }),
      );
      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent(message);
      await waitFor(() => expect(alert).toHaveFocus());
      expect(name).toHaveValue("Nome digitado");
      expect(
        screen.getByText(/o que você digitou neste formulário será descartado/),
      ).toBeInTheDocument();

      const version = "2030-05-03T10:00:00.654321Z";
      vi.mocked(searchEventAuthorizations).mockResolvedValue({
        ...populatedPage,
        items: [
          {
            ...authorization,
            name: "Nome da outra pessoa",
            updatedAtUtc: version,
          },
        ],
      });
      vi.mocked(updateEventAuthorization).mockResolvedValue(authorization);
      await user.click(
        screen.getByRole("button", { name: "Carregar versão atual" }),
      );
      await waitFor(() =>
        expect(screen.getByLabelText("Nome do evento")).toHaveValue(
          "Nome da outra pessoa",
        ),
      );
      expect(screen.queryByText(message)).not.toBeInTheDocument();
      await user.click(
        screen.getByRole("button", { name: "Salvar alterações" }),
      );
      await waitFor(() =>
        expect(updateEventAuthorization).toHaveBeenLastCalledWith(
          authorization.id,
          expect.objectContaining({ expectedVersionUtc: version }),
        ),
      );
    });
  });

  it("shows and saves the campus clock on a device in another time zone", async () => {
    vi.stubEnv("TZ", "Asia/Tokyo");
    vi.mocked(searchEventAuthorizations).mockResolvedValue({
      ...populatedPage,
      items: [{ ...authorization, endsAtUtc: "2030-05-11T02:00:00Z" }],
    });
    vi.mocked(updateEventAuthorization).mockResolvedValue(authorization);
    const user = userEvent.setup();
    renderPage();
    expect(
      await screen.findByText(/10\/05\/2030, 09:00 até 10\/05\/2030, 23:00/),
    ).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Editar" }));
    const start = screen.getByLabelText("Início");
    expect(start).toHaveValue("2030-05-10T09:00");
    expect(screen.getByLabelText("Fim")).toHaveValue("2030-05-10T23:00");
    fireEvent.change(start, { target: { value: "2030-05-10T22:30" } });
    await user.click(screen.getByRole("button", { name: "Salvar alterações" }));

    await waitFor(() =>
      expect(updateEventAuthorization).toHaveBeenCalledWith(
        authorization.id,
        expect.objectContaining({
          endsAtUtc: "2030-05-11T02:00:00.000Z",
          startsAtUtc: "2030-05-11T01:30:00.000Z",
        }),
      ),
    );
    vi.unstubAllEnvs();
  });

  it("does not carry the data of one event into another", async () => {
    vi.mocked(searchEventAuthorizations).mockResolvedValue({
      ...populatedPage,
      items: [authorization, { ...authorization, id: 8, name: "Outro evento" }],
    });
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(authorization.name);
    const [first, second] = screen.getAllByRole("button", { name: "Editar" });
    await user.click(first);
    await user.click(second);
    expect(screen.getByLabelText("Nome do evento")).toHaveValue("Outro evento");
  });

  it("applies server filters and changes page without mixing draft state", async () => {
    vi.mocked(searchEventAuthorizations).mockResolvedValue({
      ...populatedPage,
      totalCount: 12,
      totalPages: 2,
    });
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(authorization.name);
    await user.type(
      screen.getByLabelText("Buscar pelo nome do evento"),
      "Encontro",
    );
    await selectFieldOption(user, screen.getByLabelText("Situação"), "all");
    await user.click(screen.getByRole("button", { name: "Aplicar filtros" }));
    await waitFor(() =>
      expect(searchEventAuthorizations).toHaveBeenLastCalledWith(
        expect.objectContaining({ active: "all", name: "Encontro", page: 1 }),
      ),
    );
    await user.click(screen.getByRole("button", { name: "Próxima" }));
    await waitFor(() =>
      expect(searchEventAuthorizations).toHaveBeenLastCalledWith(
        expect.objectContaining({ active: "all", name: "Encontro", page: 2 }),
      ),
    );
  });

  it("keeps valid results when the draft period is invalid", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(authorization.name);
    const start = screen.getByLabelText("Início do período");
    const end = screen.getByLabelText("Fim do período");
    fireEvent.change(start, { target: { value: "2030-06-11T08:00" } });
    fireEvent.change(end, { target: { value: "2030-06-10T08:00" } });
    await user.click(screen.getByRole("button", { name: "Aplicar filtros" }));

    const error = screen.getByText(/início anterior ao fim/);
    expect(error).toHaveAttribute("id", "event-filter-period-error");
    expect(start).toHaveAttribute("aria-invalid", "true");
    expect(end).toHaveAttribute("aria-invalid", "true");
    expect(start).toHaveAttribute(
      "aria-describedby",
      expect.stringContaining("event-filter-period-error"),
    );
    expect(end).toHaveAttribute(
      "aria-describedby",
      expect.stringContaining("event-filter-period-error"),
    );
    expect(screen.getByText(authorization.name)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Tentar novamente" }),
    ).not.toBeInTheDocument();
    expect(searchEventAuthorizations).toHaveBeenCalledTimes(1);
  });

  it("shows active and cancelled server results in All while retaining applied filters across pages", async () => {
    const cancelled = {
      ...authorization,
      active: false,
      id: 8,
      name: "Evento Cancelado Fictício",
    };
    const secondPage = { ...cancelled, id: 9, name: "Outro Evento Cancelado" };
    const allPage = {
      ...populatedPage,
      items: [authorization, cancelled],
      totalCount: 11,
      totalPages: 2,
    };
    vi.mocked(searchEventAuthorizations)
      .mockResolvedValueOnce(populatedPage)
      .mockResolvedValueOnce(allPage)
      .mockResolvedValueOnce({ ...allPage, items: [secondPage], page: 2 })
      .mockResolvedValueOnce(allPage);
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(authorization.name);
    const name = screen.getByLabelText("Buscar pelo nome do evento");
    const start = screen.getByLabelText("Início do período");
    const end = screen.getByLabelText("Fim do período");
    await user.type(name, "Evento");
    fireEvent.change(start, { target: { value: "2030-05-01T00:00" } });
    fireEvent.change(end, { target: { value: "2030-06-01T00:00" } });
    await selectFieldOption(user, screen.getByLabelText("Situação"), "all");
    await user.click(screen.getByRole("button", { name: "Aplicar filtros" }));

    expect(await screen.findByText(cancelled.name)).toBeInTheDocument();
    expect(screen.getByText(authorization.name)).toBeInTheDocument();
    expect(
      screen.getByText("Mostrando 2 de 11 autorização(ões)"),
    ).toHaveAttribute("aria-live", "polite");
    const applied = vi.mocked(searchEventAuthorizations).mock.lastCall?.[0];
    expect(applied).toMatchObject({ active: "all", name: "Evento", page: 1 });

    // Editing the draft must not change the filter used by pagination.
    await user.type(name, " não aplicado");
    await user.click(screen.getByRole("button", { name: "Próxima" }));
    expect(await screen.findByText(secondPage.name)).toBeInTheDocument();
    expect(searchEventAuthorizations).toHaveBeenLastCalledWith({
      ...applied,
      page: 2,
    });
    expect(
      screen.getByText("Mostrando 1 de 11 autorização(ões)"),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Anterior" }));
    expect(await screen.findByText(cancelled.name)).toBeInTheDocument();
    expect(searchEventAuthorizations).toHaveBeenLastCalledWith(applied);
    expect(start).toHaveValue("2030-05-01T00:00");
    expect(end).toHaveValue("2030-06-01T00:00");
    expect(name).toHaveValue("Evento não aplicado");
    expect(searchEventAuthorizations).toHaveBeenCalledTimes(4);
  });

  it("blocks other actions while a creation is pending", async () => {
    let resolveCreation: ((value: EventAuthorization) => void) | undefined;
    vi.mocked(createEventAuthorization).mockReturnValue(
      new Promise((resolve) => {
        resolveCreation = resolve;
      }),
    );
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(authorization.name);
    await user.click(screen.getByRole("button", { name: "Nova autorização" }));
    await fillRequiredForm(user);
    await user.click(screen.getByRole("button", { name: "Criar autorização" }));
    expect(
      await screen.findByRole("button", { name: "Salvando…" }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Nova autorização" }),
    ).toBeDisabled();
    expect(screen.getByRole("button", { name: "Editar" })).toBeDisabled();
    expect(createEventAuthorization).toHaveBeenCalledTimes(1);
    resolveCreation?.({ ...authorization, id: 11 });
    expect(
      await screen.findByText("Autorização criada com sucesso."),
    ).toBeInTheDocument();
  });

  it("confirms logical cancellation before calling the API", async () => {
    vi.mocked(cancelEventAuthorization).mockResolvedValue();
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(authorization.name);
    await user.click(
      screen.getByRole("button", { name: "Cancelar autorização" }),
    );
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent(authorization.name);
    expect(dialog).toHaveTextContent("O histórico será preservado");
    await user.click(
      within(dialog).getByRole("button", { name: "Cancelar autorização" }),
    );
    await waitFor(() =>
      expect(cancelEventAuthorization).toHaveBeenCalledWith(authorization.id),
    );
    expect(
      await screen.findByText(/cancelada com sucesso/),
    ).toBeInTheDocument();
  });

  it("reports a saved creation when only the list refresh fails", async () => {
    vi.mocked(searchEventAuthorizations)
      .mockResolvedValueOnce(populatedPage)
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce(populatedPage);
    vi.mocked(createEventAuthorization).mockResolvedValue({
      ...authorization,
      id: 11,
      name: "Encontro de Teste",
    });
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(authorization.name);
    await user.click(screen.getByRole("button", { name: "Nova autorização" }));
    await fillRequiredForm(user);
    await user.click(screen.getByRole("button", { name: "Criar autorização" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "A autorização foi criada, mas não foi possível recarregar a lista.",
    );
    expect(
      screen.queryByText("Autorização criada com sucesso."),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(await screen.findByText(authorization.name)).toBeInTheDocument();
    expect(createEventAuthorization).toHaveBeenCalledTimes(1);
    expect(searchEventAuthorizations).toHaveBeenCalledTimes(3);
  });

  it("reports a saved cancellation and retries only the list refresh", async () => {
    vi.mocked(searchEventAuthorizations)
      .mockResolvedValueOnce(populatedPage)
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce(populatedPage);
    vi.mocked(cancelEventAuthorization).mockResolvedValue();
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(authorization.name);
    await user.click(
      screen.getByRole("button", { name: "Cancelar autorização" }),
    );
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Cancelar autorização",
      }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "foi cancelada, mas não foi possível recarregar a lista.",
    );
    expect(screen.queryByText(/cancelada com sucesso/)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(await screen.findByText(authorization.name)).toBeInTheDocument();
    expect(cancelEventAuthorization).toHaveBeenCalledTimes(1);
    expect(searchEventAuthorizations).toHaveBeenCalledTimes(3);
  });

  it("has no serious accessibility violations with the edit form open", async () => {
    const user = userEvent.setup();
    const { container } = renderPage();
    await screen.findByText(authorization.name);
    await user.click(screen.getByRole("button", { name: "Editar" }));
    await user.click(screen.getByRole("button", { name: "Adicionar veículo" }));
    await expectNoSeriousAccessibilityViolations(container);
  });

  it("has no serious or critical automated accessibility violations", async () => {
    const { container } = renderPage();
    await screen.findByText(authorization.name);
    await expectNoSeriousAccessibilityViolations(container);
  });

  it("lets Administrador consult every event without any action on them", async () => {
    renderPage("Administrador");
    await screen.findByText(authorization.name);
    expect(
      screen.getByRole("heading", { level: 1, name: "Eventos e autorizações" }),
    ).toBeVisible();
    expect(
      screen.getByText(
        "Consulta. As alterações são feitas pelo Setor de Transporte.",
      ),
    ).toBeVisible();
    for (const name of ["Nova autorização", "Editar", "Cancelar autorização"])
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
  });
});
