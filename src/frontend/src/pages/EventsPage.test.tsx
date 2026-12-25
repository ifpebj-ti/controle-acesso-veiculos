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
  responsibleContact: "+55 81 99999-0000",
  startsAtUtc: "2030-05-10T12:00:00Z",
  updatedAtUtc: null,
  updatedById: null,
  vehicleRules: [
    {
      consumedQuantity: 1,
      id: 9,
      plate: null,
      quantity: 3,
      remainingQuantity: 2,
      vehicleType: "AUTOMÓVEL",
    },
    {
      consumedQuantity: 1,
      id: 10,
      plate: "TST1A23",
      quantity: 1,
      remainingQuantity: 0,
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

function renderPage(profileName: ProfileName = "Administrador") {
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
    screen.getByLabelText("Contato do responsável"),
    "eventos@example.test",
  );
  await user.type(screen.getByLabelText("Local ou área"), "Pátio Fictício");
  await user.type(screen.getByLabelText("Início"), "2030-06-10T08:00");
  await user.type(screen.getByLabelText("Fim"), "2030-06-10T18:00");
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
      expect(screen.getByText("Previstos").nextSibling).toHaveTextContent("4");
      expect(screen.getByText("+55 81 99999-0000")).toBeInTheDocument();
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
    };
    vi.mocked(searchEventAuthorizations).mockResolvedValue({
      ...populatedPage,
      items: [legacyEvent],
    });
    vi.mocked(updateEventAuthorization).mockResolvedValue({
      ...legacyEvent,
      parkingLocation: "Interno",
      responsibleContact: "+55 81 99999-0000",
    });
    const user = userEvent.setup();
    renderPage();

    expect(
      await screen.findByText("Contato não informado"),
    ).toBeInTheDocument();
    expect(screen.getByText("Estacionamento: A definir")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Editar" }));
    const contact = screen.getByLabelText("Contato do responsável");
    expect(contact).toHaveValue("");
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
          responsibleContact: "+55 81 99999-0000",
        }),
      ),
    );
  });

  it("separates planned capacity, recorded entries and remaining capacity", async () => {
    renderPage();
    await screen.findByText(authorization.name);
    const summary = screen.getByRole("region", {
      name: "Resumo dos eventos e autorizações",
    });
    expect(
      within(summary).getByText("Eventos encontrados").nextSibling,
    ).toHaveTextContent("1");
    expect(
      within(summary).getByText("Capacidade prevista").nextSibling,
    ).toHaveTextContent("4");
    expect(
      within(summary).getByText("Entradas utilizadas").nextSibling,
    ).toHaveTextContent("2");
    expect(
      within(summary).getByText("Autorizações restantes").nextSibling,
    ).toHaveTextContent("2");
    expect(screen.getByText("Previstos").nextSibling).toHaveTextContent("4");
    expect(
      screen.getByText("Entradas registradas").nextSibling,
    ).toHaveTextContent("2");
    expect(screen.getByText("Restantes").nextSibling).toHaveTextContent("2");
    expect(screen.getByText("Placa TST1A23")).toBeInTheDocument();
    expect(screen.getByText("1 de 3 entrada(s)")).toBeInTheDocument();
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
    await user.click(screen.getByRole("radio", { name: /Placa específica/ }));
    const plate = screen.getByLabelText("Placa");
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
    const contact = screen.getByLabelText("Contato do responsável");
    await user.clear(contact);
    await user.type(contact, "777777");
    await user.click(screen.getByRole("button", { name: "Criar autorização" }));

    expect(
      await screen.findByText(
        "Informe um e-mail válido ou telefone com 8 a 15 dígitos.",
      ),
    ).toBeInTheDocument();
    expect(contact).toHaveValue("777777");
    expect(contact).toHaveAttribute(
      "aria-describedby",
      "event-responsible-contact-hint event-responsible-contact-error",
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
    vi.mocked(getApiValidationErrors).mockReturnValue({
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
      "event-responsible-contact-error",
    );
    expect(screen.getByLabelText("Contato do responsável")).toHaveAttribute(
      "aria-describedby",
      "event-responsible-contact-hint event-responsible-contact-error",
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
    vi.mocked(getApiValidationErrors).mockReturnValue({
      "vehicleRules[0]":
        "O tipo é obrigatório, deve possuir até 50 caracteres e a quantidade deve estar entre 1 e 1000.",
    });
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(authorization.name);
    await user.click(screen.getByRole("button", { name: "Nova autorização" }));
    await fillRequiredForm(user);
    await user.click(screen.getByRole("button", { name: "Criar autorização" }));

    const rule = await screen.findByRole("group", { name: "Regra 1" });
    const ruleError = screen.getByText(
      "O tipo é obrigatório, deve possuir até 50 caracteres e a quantidade deve estar entre 1 e 1000.",
    );
    expect(ruleError).toHaveAttribute("id", "event-rule-0-error");
    expect(rule).toHaveAttribute("aria-describedby", "event-rule-0-error");
    expect(screen.getByLabelText("Tipo do veículo")).toHaveAttribute(
      "aria-describedby",
      expect.stringContaining("event-rule-0-error"),
    );
    expect(screen.getByLabelText("Quantidade")).toHaveAttribute(
      "aria-describedby",
      expect.stringContaining("event-rule-0-error"),
    );
    expect(screen.getAllByText(ruleError.textContent ?? "")).toHaveLength(1);
  });

  it.each(["Administrador", "SetorTransporte"] as const)(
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
          responsibleContact: "eventos@example.test",
        }),
      );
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

  it("has no serious or critical automated accessibility violations", async () => {
    const { container } = renderPage();
    await screen.findByText(authorization.name);
    await expectNoSeriousAccessibilityViolations(container);
  });
});
