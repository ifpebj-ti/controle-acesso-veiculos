import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useAuthenticatedSession } from "../features/authentication";
import { forgetPaperIntents } from "../features/paper-reconciliation/usePaperIntent";
import { api } from "../services/api";
import { expectNoSeriousAccessibilityViolations } from "../test/accessibility";
import {
  apiFailure,
  networkFailure,
  nightIncident,
  paperIncident,
  paperSession,
} from "../test/paper";
import { selectFieldOption } from "../test/selectField";
import { PaperTranscriptionPage } from "./PaperTranscriptionPage";

vi.mock("../features/authentication", async (original) => ({
  ...(await original<typeof import("../features/authentication")>()),
  useAuthenticatedSession: vi.fn(),
}));
vi.mock("../services/api", async (original) => ({
  ...(await original<typeof import("../services/api")>()),
  api: { get: vi.fn(), post: vi.fn() },
}));

const candidate = {
  affiliation: "Aluno",
  driverName: "Condutora Fictícia Um",
  expiresAtUtc: null,
  hasOpenAccess: true,
  personId: 22,
  plate: "REC1A23",
  previousObjective: null,
  source: "CampusRegistration",
  vehicleId: 33,
  vehicleType: "Automóvel",
};
const event = {
  active: true,
  area: "Auditório",
  createdAtUtc: "2026-12-01T12:00:00Z",
  createdById: 1,
  endsAtUtc: "2026-12-24T20:00:00Z",
  id: 4,
  name: "Encontro fictício",
  notes: null,
  overnightAllowed: false,
  parkingLocation: "Interno",
  responsible: "Responsável Fictício",
  responsibleContact: null,
  responsibleEmail: null,
  responsiblePhone: null,
  startsAtUtc: "2026-12-24T10:00:00Z",
  updatedAtUtc: null,
  updatedById: null,
  vehicleRules: [
    {
      presentQuantity: 0,
      totalEntries: 0,
      id: 1,
      plate: null,
      quantity: 2,
      remainingQuantity: 2,
      vehicleType: "Ônibus",
    },
  ],
};
const receipt = (accessRecordId = 901, reviewStatus = "Pendente") => ({
  data: {
    accessRecordId,
    importedAtUtc: "2026-12-25T12:00:00Z",
    reviewStatus,
  },
});

let authors: unknown;
let incidents: unknown;
let events: () => Promise<unknown>;

function renderPage(search = "") {
  return render(
    <MemoryRouter initialEntries={[`/contingencia/transcricoes/nova${search}`]}>
      <PaperTranscriptionPage />
    </MemoryRouter>,
  );
}

const field = (name: RegExp | string) => screen.getByLabelText(name);
const entryTime = () => field(/^Entrada/);
const save = () =>
  screen.getByRole("button", { name: "Salvar e ir para a próxima linha" });
const bodyOf = (call: number) =>
  vi.mocked(api.post).mock.calls[call][1] as Record<string, unknown>;

// Pasted: these fields have no typing behavior of their own.
async function paste(user: UserEvent, target: HTMLElement, text: string) {
  await user.click(target);
  await user.paste(text);
}

async function fillSheet(user: UserEvent, line = "3") {
  await paste(user, await screen.findByLabelText(/Quem anotou/), "Plantão B");
  await user.clear(field(/Linha da folha/));
  await user.type(field(/Linha da folha/), line);
}
async function fillVehicle(user: UserEvent, plate = "xyz1a23") {
  await paste(user, field(/Placa do veículo/), plate);
  await paste(user, field(/Nome do condutor/), "Pessoa Fictícia");
  await user.click(screen.getByRole("radio", { name: "Reunião" }));
}
async function fillLine(user: UserEvent, line = "3") {
  await fillSheet(user, line);
  await user.type(entryTime(), "0710");
  await fillVehicle(user);
}

describe("PaperTranscriptionPage", () => {
  beforeEach(() => {
    forgetPaperIntents();
    authors = [];
    incidents = [paperIncident];
    events = async () => ({
      data: {
        items: [event],
        page: 1,
        pageSize: 100,
        totalCount: 1,
        totalPages: 1,
      },
    });
    vi.mocked(useAuthenticatedSession).mockReturnValue(
      paperSession("Porteiro"),
    );
    vi.mocked(api.post).mockReset();
    vi.mocked(api.get)
      .mockReset()
      .mockImplementation(async (url) => {
        if (url === "/paper-reconciliation/incidents") {
          if (incidents instanceof Error) throw incidents;
          return { data: incidents };
        }
        if (url === "/paper-reconciliation/authors") {
          if (authors instanceof Error) throw authors;
          return { data: await authors };
        }
        if (url === "/access-records/entry-suggestions")
          return { data: [candidate] };
        if (url === "/event-authorizations") return events();
        throw new Error(`Unexpected request: ${url}`);
      });
  });

  it("sends the line as written and keeps the sheet for the next one", async () => {
    vi.mocked(api.post)
      .mockResolvedValueOnce(receipt())
      .mockResolvedValueOnce(receipt(902));
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByLabelText(/Quem anotou/)).toHaveFocus();
    expect(field(/Motivo/)).toHaveTextContent("Sistema fora do ar");
    await fillLine(user);
    expect(
      screen.queryByText(/Só vai deixar ou buscar alguém/),
    ).not.toBeInTheDocument();
    await user.click(save());

    expect(
      await screen.findByText(
        "Linha 3 salva, XYZ1A23. Outra pessoa vai conferir. Sem saída na folha: o acesso ficou em aberto.",
      ),
    ).toBeVisible();
    expect(api.post).toHaveBeenCalledWith(
      "/paper-reconciliation/imports",
      {
        entry: {
          categoryName: "Visitante",
          driverName: "Pessoa Fictícia",
          objective: "Reunião",
          plate: "XYZ1A23",
        },
        incidentId: paperIncident.incidentId,
        justification:
          "Sistema fora do ar. Copiado do papel: Folha fictícia 12.",
        lineNumber: 3,
        observedEntryAt: "2026-12-24T07:10:00-03:00",
        observedExitAt: null,
        paperAuthorReference: "Plantão B",
        requestKey: expect.stringMatching(/^[0-9a-f-]{36}$/),
      },
      { skipSessionRetry: true },
    );

    // The second line asks only for what changes.
    expect(entryTime()).toHaveFocus();
    expect(entryTime()).toHaveValue("");
    expect(field(/Linha da folha/)).toHaveValue("4");
    expect(field(/Placa do veículo/)).toHaveValue("");
    expect(screen.getByText(/Anotada por Plantão B/)).toBeVisible();
    await user.keyboard("0720{Tab}0800");
    await fillVehicle(user, "abc1234");
    await user.click(save());

    expect(
      await screen.findByText(
        "Linha 4 salva, ABC-1234. Outra pessoa vai conferir.",
      ),
    ).toBeVisible();
    expect(screen.getByText(/Linhas salvas agora: 3, 4$/)).toBeVisible();
    expect(bodyOf(1)).toMatchObject({
      lineNumber: 4,
      observedExitAt: "2026-12-24T08:00:00-03:00",
      paperAuthorReference: "Plantão B",
    });
    expect(bodyOf(1).requestKey).not.toBe(bodyOf(0).requestKey);
  });

  it("has no serious accessibility violation", async () => {
    const { container } = renderPage();
    await screen.findByLabelText(/Quem anotou/);
    await expectNoSeriousAccessibilityViolations(container);
  });

  it("fills a known driver without confirming who was driving", async () => {
    vi.mocked(api.post).mockResolvedValueOnce(receipt(901, "Conferida"));
    const user = userEvent.setup();
    renderPage();
    await fillSheet(user);
    await user.type(entryTime(), "0710");
    await user.type(
      screen.getByRole("combobox", { name: /Buscar por placa ou nome/ }),
      "rec1",
    );
    await screen.findByRole("option");
    await user.keyboard("{Enter}");
    await waitFor(() => expect(screen.getByRole("checkbox")).toHaveFocus());
    expect(field(/Nome do condutor/)).toHaveValue("Condutora Fictícia Um");
    expect(field(/Categoria do acesso/)).toHaveTextContent("Aluno");
    expect(screen.getByText(/Sugerida pelo pré-cadastro/)).toBeVisible();
    expect(screen.getByText(/já tem um acesso em aberto/)).toBeVisible();
    // The type is saved as written on the sheet, so its origin is shown.
    expect(screen.getByText(/Preenchido pelo cadastro/)).toBeVisible();
    expect(
      screen.getByRole("group", { name: /Tipo do veículo/ }),
    ).toHaveAccessibleDescription(/Mude se a folha mostra outro tipo/);
    expect(screen.getByRole("checkbox")).toHaveAccessibleName(
      /não indica tipo diferente de Automóvel/,
    );

    await user.click(screen.getByRole("radio", { name: "Reunião" }));
    await user.click(save());
    expect(await screen.findByText(/Compare com a folha/)).toBeVisible();
    expect(api.post).not.toHaveBeenCalled();

    await user.click(screen.getByRole("checkbox"));
    await user.click(save());
    expect(await screen.findByText(/Conferência: Conferida/)).toBeVisible();
    expect(bodyOf(0).entry).toEqual({
      categoryName: "Aluno",
      driverName: "Condutora Fictícia Um",
      objective: "Reunião",
      personId: 22,
      plate: "REC1A23",
      vehicleId: 33,
      vehicleType: "Automóvel",
    });
  });

  it("sends the type of the sheet when it is not the registered one", async () => {
    vi.mocked(api.post).mockResolvedValueOnce(receipt());
    const user = userEvent.setup();
    renderPage();
    await fillSheet(user);
    await user.type(entryTime(), "0710");
    await user.type(
      screen.getByRole("combobox", { name: /Buscar por placa ou nome/ }),
      "rec1",
    );
    await user.click(await screen.findByRole("option"));
    await user.click(screen.getByRole("radio", { name: "Van" }));
    expect(
      screen.queryByText(/Preenchido pelo cadastro/),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Reunião" }));
    await user.click(screen.getByRole("checkbox"));
    await user.click(save());
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    expect(bodyOf(0).entry).toMatchObject({
      vehicleId: 33,
      vehicleType: "Van",
    });
    // The next line starts empty, with nothing from the register.
    expect(
      screen.queryByText(/Preenchido pelo cadastro/),
    ).not.toBeInTheDocument();
  });

  it("asks again when the confirmation starts to name a registered type", async () => {
    const user = userEvent.setup();
    renderPage();
    await fillSheet(user);
    await user.type(
      screen.getByRole("combobox", { name: /Buscar por placa ou nome/ }),
      "rec1",
    );
    await user.click(await screen.findByRole("option"));
    await user.click(screen.getByRole("radio", { name: "Van" }));
    await user.click(screen.getByRole("checkbox"));
    expect(screen.getByRole("checkbox")).toBeChecked();

    await user.click(screen.getByRole("radio", { name: "Automóvel" }));
    expect(screen.getByRole("checkbox")).not.toBeChecked();
    await user.click(screen.getByRole("checkbox"));
    expect(screen.getByRole("checkbox")).toBeChecked();
    // The sentence without the type is weaker, so it stays confirmed.
    await user.click(screen.getByRole("radio", { name: "Van" }));
    expect(screen.getByRole("checkbox")).toBeChecked();
  });

  it("keeps the type marked by hand when a registered vehicle is chosen later", async () => {
    vi.mocked(api.post).mockResolvedValueOnce(receipt());
    const user = userEvent.setup();
    renderPage();
    await fillSheet(user);
    await user.type(entryTime(), "0710");
    await user.click(screen.getByRole("radio", { name: "Van" }));
    await user.type(
      screen.getByRole("combobox", { name: /Buscar por placa ou nome/ }),
      "rec1",
    );
    await user.click(await screen.findByRole("option"));
    expect(screen.getByRole("radio", { name: "Van" })).toBeChecked();

    // The wrong vehicle was chosen: clearing it keeps what the sheet says.
    await user.click(screen.getByRole("button", { name: "Limpar seleção" }));
    expect(screen.getByRole("radio", { name: "Van" })).toBeChecked();
    await user.type(
      screen.getByRole("combobox", { name: /Buscar por placa ou nome/ }),
      "rec1",
    );
    await user.click(await screen.findByRole("option"));
    expect(screen.getByRole("radio", { name: "Van" })).toBeChecked();
    expect(
      screen.queryByText(/Preenchido pelo cadastro/),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox")).toHaveAccessibleName(
      /este condutor e esta placa\./,
    );
    await user.click(screen.getByRole("radio", { name: "Reunião" }));
    await user.click(screen.getByRole("checkbox"));
    await user.click(save());
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    expect(bodyOf(0).entry).toMatchObject({
      vehicleId: 33,
      vehicleType: "Van",
    });
  });

  it("drops the register when the driver or the plate changes", async () => {
    vi.mocked(api.post).mockResolvedValue(receipt());
    const user = userEvent.setup();
    renderPage();
    await fillSheet(user);
    await user.type(entryTime(), "0710");
    const search = screen.getByRole("combobox", {
      name: /Buscar por placa ou nome/,
    });
    async function choose() {
      await user.type(search, "rec1");
      await user.click(await screen.findByRole("option"));
    }

    await choose();
    await user.type(field(/Placa do veículo/), "{Backspace}");
    expect(field(/Nome do condutor/)).toHaveValue("");
    expect(field(/Categoria do acesso/)).toHaveTextContent("Visitante");

    await choose();
    await user.click(screen.getByRole("button", { name: "Limpar seleção" }));
    expect(field(/Placa do veículo/)).toHaveValue("");
    // The same type chosen by hand does not come from the register.
    await user.click(screen.getByRole("radio", { name: "Automóvel" }));
    expect(
      screen.queryByText(/Preenchido pelo cadastro/),
    ).not.toBeInTheDocument();

    await choose();
    await selectFieldOption(user, field(/Categoria do acesso/), "Entrega");
    await user.clear(field(/Nome do condutor/));
    await user.type(field(/Nome do condutor/), "Outra Pessoa Fictícia");
    expect(screen.getByText(/a placa foi mantida/)).toBeVisible();
    await user.click(screen.getByRole("radio", { name: "Reunião" }));
    await user.click(save());

    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    expect(bodyOf(0).entry).toMatchObject({
      categoryName: "Entrega",
      driverName: "Outra Pessoa Fictícia",
      plate: "REC1A23",
    });
    expect(bodyOf(0).entry).not.toHaveProperty("personId");
    expect(bodyOf(0).entry).not.toHaveProperty("vehicleId");
  });

  it("uses the searched plate when nobody is found", async () => {
    vi.mocked(api.get).mockImplementation(async (url) => ({
      data: url === "/paper-reconciliation/incidents" ? incidents : [],
    }));
    const user = userEvent.setup();
    renderPage();
    await fillSheet(user);
    const search = screen.getByRole("combobox", {
      name: /Buscar por placa ou nome/,
    });
    await user.type(search, "xyz1a23");
    await user.click(await screen.findByRole("button", { name: /Usar placa/ }));
    expect(field(/Placa do veículo/)).toHaveValue("XYZ1A23");
    expect(field(/Nome do condutor/)).toHaveFocus();
    await user.type(search, "Pessoa Nova");
    await user.click(await screen.findByRole("button", { name: /Usar nome/ }));
    expect(field(/Nome do condutor/)).toHaveValue("Pessoa Nova");
    expect(field(/Categoria do acesso/)).toHaveFocus();
  });

  it("repeats an uncertain line with the same key and values", async () => {
    vi.mocked(api.post)
      .mockRejectedValueOnce(networkFailure())
      .mockRejectedValueOnce(apiFailure(429))
      .mockResolvedValueOnce(receipt());
    const user = userEvent.setup();
    const view = renderPage();
    await fillLine(user);
    await user.click(save());

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /Não deu para confirmar se a linha foi salva.*nada será salvo duas vezes/,
    );
    const retry = screen.getByRole("button", { name: "Tentar de novo" });
    expect(retry).toHaveFocus();
    expect(entryTime()).toBeDisabled();
    expect(entryTime()).toHaveValue("07:10");
    const leaving = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(leaving);
    expect(leaving.defaultPrevented).toBe(true);

    // Too many attempts say nothing about the first one.
    await user.click(retry);
    expect(await screen.findByText(/Espere um minuto/)).toBeVisible();
    expect(entryTime()).toBeDisabled();

    // The same intention is there after leaving the screen.
    view.unmount();
    renderPage();
    await user.click(
      await screen.findByRole("button", { name: "Tentar de novo" }),
    );
    expect(await screen.findByText(/Linha 3 salva/)).toBeVisible();
    expect(api.post).toHaveBeenCalledTimes(3);
    expect(bodyOf(1)).toEqual(bodyOf(0));
    expect(bodyOf(2)).toEqual(bodyOf(0));
  });

  it("sends once when the button is pressed twice", async () => {
    let answer!: (value: unknown) => void;
    vi.mocked(api.post).mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const user = userEvent.setup();
    const view = renderPage();
    await fillLine(user);
    const form = screen.getByRole("form", { name: "Digitar linha" });
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(
      await screen.findByRole("button", { name: "Salvando…" }),
    ).toBeDisabled();
    fireEvent.submit(form);
    expect(api.post).toHaveBeenCalledTimes(1);

    // Leaving while it is being sent keeps the line to be confirmed.
    view.unmount();
    const again = renderPage();
    expect(
      await screen.findByText(/Não deu para confirmar se a linha foi salva/),
    ).toBeVisible();
    again.unmount();
    await act(async () => answer(receipt()));
    renderPage();
    expect(await screen.findByLabelText(/Quem anotou/)).toHaveValue("");
  });

  it("finds the typed line after the session ended, only for the same person", async () => {
    vi.mocked(api.post).mockRejectedValueOnce(apiFailure(401));
    const user = userEvent.setup();
    const view = renderPage();
    await fillLine(user);
    await user.click(save());
    expect(await screen.findByText(/Entre de novo/)).toBeVisible();
    view.unmount();

    vi.mocked(useAuthenticatedSession).mockReturnValue(
      paperSession("Vigilante", 2),
    );
    const other = renderPage();
    expect(await screen.findByLabelText(/Quem anotou/)).toHaveValue("");
    other.unmount();

    vi.mocked(useAuthenticatedSession).mockReturnValue(
      paperSession("Porteiro"),
    );
    renderPage();
    expect(await screen.findByText(/digitou antes está aqui/)).toBeVisible();
    expect(field(/Placa do veículo/)).toHaveValue("XYZ1A23");
    expect(entryTime()).toBeEnabled();
  });

  it.each([
    ["paper_line_already_imported", /Linha da folha/, /já foi digitada/],
    ["paper_outside_incident", /^Entrada/, /dentro do período/],
  ])("goes to the field of the conflict %s", async (code, label, message) => {
    vi.mocked(api.post)
      .mockRejectedValueOnce(apiFailure(409, { code }))
      .mockResolvedValueOnce(receipt());
    const user = userEvent.setup();
    renderPage();
    await fillLine(user);
    await user.click(save());
    expect((await screen.findAllByText(message)).length).toBeGreaterThan(0);
    await waitFor(() => expect(field(label)).toHaveFocus());
    expect(field(/Nome do condutor/)).toHaveValue("Pessoa Fictícia");

    // A refusal saved nothing, so the corrected line is the same intention.
    await user.clear(field(/Linha da folha/));
    await user.type(field(/Linha da folha/), "5");
    await user.click(save());
    expect(await screen.findByText(/Linha 5 salva/)).toBeVisible();
    expect(bodyOf(1).requestKey).toBe(bodyOf(0).requestKey);
  });

  it("takes a new key only when the server says the old one is spent", async () => {
    vi.mocked(api.post)
      .mockRejectedValueOnce(apiFailure(409, { code: "paper_request_changed" }))
      .mockResolvedValueOnce(receipt());
    const user = userEvent.setup();
    renderPage();
    await fillLine(user);
    await user.click(save());
    expect(await screen.findByText(/Confira a lista antes/)).toBeVisible();
    await user.click(save());
    await screen.findByText(/Linha 3 salva/);
    expect(bodyOf(1).requestKey).not.toBe(bodyOf(0).requestKey);
  });

  it("saves without the exit only after the person confirms it", async () => {
    vi.mocked(api.post)
      .mockRejectedValueOnce(
        apiFailure(409, { code: "paper_exit_not_recorded" }),
      )
      .mockRejectedValueOnce(networkFailure())
      .mockResolvedValueOnce(receipt());
    const user = userEvent.setup();
    const { container } = renderPage();
    await fillLine(user);
    expect(
      screen.queryByRole("button", { name: "Salvar sem hora de saída" }),
    ).not.toBeInTheDocument();
    await user.click(save());

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /tem outro registro depois desta entrada\. Ninguém anotou a saída/,
    );
    expect(field(/Nome do condutor/)).toHaveValue("Pessoa Fictícia");
    expect(entryTime()).toHaveValue("07:10");
    await expectNoSeriousAccessibilityViolations(container);
    const confirm = screen.getByRole("button", {
      name: "Salvar sem hora de saída",
    });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await user.click(
      await screen.findByRole("button", { name: "Tentar de novo" }),
    );

    expect(
      await screen.findByText(/Saída não anotada: o acesso foi encerrado/),
    ).toBeVisible();
    expect(api.post).toHaveBeenCalledTimes(3);
    const { requestKey: asked, ...line } = bodyOf(0);
    const { requestKey: confirmed, ...sent } = bodyOf(1);
    expect(line).not.toHaveProperty("exitNotRecorded");
    expect(sent).toEqual({ ...line, exitNotRecorded: true });
    expect(confirmed).not.toBe(asked);
    expect(bodyOf(2)).toEqual(bodyOf(1));
  });

  it("does not carry the confirmation to a line changed after the question", async () => {
    vi.mocked(api.post)
      .mockRejectedValueOnce(
        apiFailure(409, { code: "paper_exit_not_recorded" }),
      )
      .mockResolvedValueOnce(receipt());
    const user = userEvent.setup();
    renderPage();
    await fillLine(user);
    await user.click(save());
    const confirm = await screen.findByRole("button", {
      name: "Salvar sem hora de saída",
    });
    await user.type(field(/^Saída/), "0730");
    await user.click(confirm);

    expect(await screen.findByText(/Linha 3 salva/)).toBeVisible();
    expect(bodyOf(1)).toMatchObject({
      observedExitAt: "2026-12-24T07:30:00-03:00",
    });
    expect(bodyOf(1)).not.toHaveProperty("exitNotRecorded");
  });

  it("marks the fields refused by the server and opens the hidden ones", async () => {
    vi.mocked(api.post)
      .mockResolvedValueOnce(receipt())
      .mockRejectedValueOnce(
        apiFailure(400, {
          errors: {
            eventAuthorizationId: ["Evento recusado."],
            objective: ["Objetivo recusado."],
            observation: ["Observação recusada."],
            paperAuthorReference: ["Autor recusado."],
            requestKey: ["Chave recusada."],
            vehicleType: ["Tipo recusado."],
          },
        }),
      );
    const user = userEvent.setup();
    renderPage();
    await fillLine(user);
    await user.click(save());
    await screen.findByText(/Linha 3 salva/);
    expect(screen.queryByLabelText(/Quem anotou/)).not.toBeInTheDocument();

    await user.type(entryTime(), "0720");
    await fillVehicle(user);
    await user.click(screen.getAllByRole("radio", { name: "Outro" })[0]);
    await user.type(field(/Outro objetivo/), "Visita fictícia");
    await user.click(screen.getAllByRole("radio", { name: "Outro" })[1]);
    await user.type(field(/Outro tipo/), "Trator");
    await user.click(save());

    for (const message of [
      "Autor recusado.",
      "Evento recusado.",
      "Objetivo recusado.",
      "Observação recusada.",
      "Tipo recusado.",
    ])
      expect((await screen.findAllByText(message)).length).toBeGreaterThan(0);
    expect(field(/Outro tipo/)).toHaveValue("Trator");
  });

  it("asks for the day only when the sheet has more than one", async () => {
    incidents = [paperIncident, nightIncident];
    vi.mocked(api.post).mockResolvedValue(receipt());
    const user = userEvent.setup();
    renderPage();
    await waitFor(() => expect(field(/^Folha/)).toHaveFocus());
    await user.click(save());
    expect(await screen.findByText("Escolha a folha.")).toBeVisible();
    await waitFor(() => expect(field(/^Folha/)).toHaveFocus());

    await selectFieldOption(user, field(/^Folha/), nightIncident.incidentId);
    await fillLine(user);
    await user.click(save());
    expect(await screen.findByText("Informe o dia da entrada.")).toBeVisible();

    fireEvent.change(field(/Dia da entrada/), {
      target: { value: "2026-12-20" },
    });
    await user.clear(entryTime());
    await user.type(entryTime(), "2230");
    expect(screen.queryByLabelText(/Dia da saída/)).not.toBeInTheDocument();
    await user.type(field(/^Saída/), "0100");
    await user.click(save());
    expect(await screen.findByText(/saída ficou antes/)).toBeVisible();
    fireEvent.change(field(/Dia da saída/), {
      target: { value: "2026-12-21" },
    });
    await user.click(save());
    await screen.findByText(/Linha 3 salva/);
    expect(bodyOf(0)).toMatchObject({
      observedEntryAt: "2026-12-20T22:30:00-03:00",
      observedExitAt: "2026-12-21T01:00:00-03:00",
    });

    // Another sheet asks who wrote it. The reason stays.
    await user.click(screen.getByRole("button", { name: /^Alterar folha/ }));
    await waitFor(() => expect(field(/^Folha/)).toHaveFocus());
    expect(field(/Quem anotou/)).toHaveValue("Plantão B");
    await selectFieldOption(user, field(/^Folha/), paperIncident.incidentId);
    expect(field(/Linha da folha/)).toHaveValue("3");
    expect(field(/Quem anotou/)).toHaveValue("");
    expect(field(/Motivo/)).toHaveTextContent("Sistema fora do ar");
  });

  it("sends another reason with the reference of the sheet", async () => {
    incidents = [nightIncident, paperIncident];
    vi.mocked(api.post).mockResolvedValueOnce(receipt());
    const user = userEvent.setup();
    renderPage(`?folha=${paperIncident.incidentId}`);
    await fillLine(user);
    expect(field(/^Folha/)).toHaveTextContent("Folha fictícia 12");
    await selectFieldOption(user, field(/Motivo \*/), "Outro");
    await user.click(save());
    expect(await screen.findByText(/pelo menos 3 letras/)).toBeVisible();
    await waitFor(() => expect(field(/Qual motivo/)).toHaveFocus());
    expect(api.post).not.toHaveBeenCalled();

    await paste(user, field(/Qual motivo/), "Internet cortada na portaria.");
    await user.click(save());
    await screen.findByText(/Linha 3 salva/);
    expect(bodyOf(0)).toMatchObject({
      justification:
        "Internet cortada na portaria. Copiado do papel: Folha fictícia 12.",
    });
    expect(
      screen.getByText(/Anotada por Plantão B · Internet cortada na portaria/),
    ).toBeVisible();
  });

  describe("with the people of the gatehouse", () => {
    const author = () => field(/Quem anotou/);
    beforeEach(() => {
      authors = [
        { name: "Álvaro Fictício", profile: "Vigilante" },
        { name: "Bruna Fictícia", profile: "Porteiro" },
      ];
    });
    async function openPage() {
      const view = renderPage();
      await screen.findByRole("combobox", { name: /Quem anotou/ });
      return view;
    }

    it("filters by name and saves who was chosen with the keyboard", async () => {
      vi.mocked(api.post)
        .mockResolvedValueOnce(receipt())
        .mockResolvedValueOnce(receipt(902));
      const user = userEvent.setup();
      const { container } = await openPage();
      await waitFor(() => expect(author()).toHaveFocus());
      expect(screen.queryByRole("option")).not.toBeInTheDocument();
      await user.click(author());
      expect(screen.getAllByRole("option")).toHaveLength(3);
      await expectNoSeriousAccessibilityViolations(container);

      await user.type(author(), "alvaro");
      expect(
        screen.getAllByRole("option").map(({ textContent }) => textContent),
      ).toEqual([
        "Álvaro Fictício · Vigilante",
        "Outra pessoa: escrever o nome",
      ]);
      await user.keyboard("{Enter}");
      expect(author()).toHaveValue("Álvaro Fictício");
      expect(screen.queryByRole("option")).not.toBeInTheDocument();
      expect(api.post).not.toHaveBeenCalled();

      await user.type(entryTime(), "0710");
      await fillVehicle(user);
      await user.click(save());
      await screen.findByText(/Linha 3 salva/);
      expect(bodyOf(0)).toMatchObject({
        paperAuthorReference: "Álvaro Fictício",
      });

      // The next line starts at the times, with the same person.
      await waitFor(() => expect(entryTime()).toHaveFocus());
      await user.keyboard("0720");
      await fillVehicle(user, "abc1234");
      await user.click(save());
      await screen.findByText(/Linha 4 salva/);
      expect(bodyOf(1)).toMatchObject({
        paperAuthorReference: "Álvaro Fictício",
      });
    });

    it("keeps the focus and the text when the list arrives late", async () => {
      const list = authors;
      let arrive = () => {};
      authors = new Promise((resolve) => {
        arrive = () => resolve(list);
      });
      const user = userEvent.setup();
      renderPage();
      await screen.findByLabelText(/Quem anotou/);
      expect(author()).toHaveFocus();
      await user.keyboard("bru");
      arrive();
      await screen.findByRole("combobox", { name: /Quem anotou/ });
      expect(author()).toHaveFocus();
      await user.keyboard("n");
      expect(author()).toHaveValue("brun");
      await user.keyboard("{Enter}");
      expect(author()).toHaveValue("Bruna Fictícia");
    });

    it("does not save a name that is neither chosen nor confirmed", async () => {
      vi.mocked(api.post).mockResolvedValueOnce(receipt());
      const user = userEvent.setup();
      await openPage();
      await user.type(author(), "Carla");
      await user.type(entryTime(), "0710");
      await fillVehicle(user);
      await user.click(save());
      expect(await screen.findByText(/Escolha um nome da lista/)).toBeVisible();
      await waitFor(() => expect(author()).toHaveFocus());
      expect(api.post).not.toHaveBeenCalled();

      await user.click(author());
      await user.click(screen.getByRole("option", { name: /Outra pessoa/ }));
      await waitFor(() => expect(author()).toHaveFocus());
      expect(author()).toHaveValue("Carla");
      expect(author()).not.toHaveAttribute("role", "combobox");
      await user.type(author(), " Fictícia");
      await user.click(save());
      await screen.findByText(/Linha 3 salva/);
      expect(bodyOf(0)).toMatchObject({
        paperAuthorReference: "Carla Fictícia",
      });
    });

    it("goes back to the list and accepts a whole name typed by hand", async () => {
      const user = userEvent.setup();
      await openPage();
      await user.click(author());
      await user.keyboard("{ArrowUp}{Enter}");
      await user.click(
        await screen.findByRole("button", { name: "Escolher da lista" }),
      );
      await waitFor(() => expect(author()).toHaveFocus());
      await user.type(author(), "bruna fictícia");
      await user.keyboard("{Escape}{Tab}");
      expect(author()).toHaveValue("Bruna Fictícia");
    });

    it("asks for the list again and keeps what was typed meanwhile", async () => {
      const opened = authors;
      authors = networkFailure();
      const user = userEvent.setup();
      renderPage();
      const again = await screen.findByRole("button", {
        name: "Tentar de novo",
      });
      await user.type(author(), "Bru");
      authors = opened;
      await user.click(again);
      await waitFor(() => expect(author()).toHaveRole("combobox"));
      expect(author()).toHaveFocus();
      expect(author()).toHaveValue("Bru");
      expect(
        screen.queryByRole("button", { name: "Tentar de novo" }),
      ).not.toBeInTheDocument();
    });

    it("keeps the text field when the list does not open", async () => {
      authors = networkFailure();
      vi.mocked(api.post).mockResolvedValueOnce(receipt());
      const user = userEvent.setup();
      renderPage();
      expect(
        await screen.findByText(/A lista de nomes não abriu/),
      ).toBeVisible();
      await fillLine(user);
      await user.click(save());
      await screen.findByText(/Linha 3 salva/);
      expect(bodyOf(0)).toMatchObject({ paperAuthorReference: "Plantão B" });
    });
  });

  it("continues each sheet after its last typed line", async () => {
    incidents = [nightIncident, paperIncident];
    vi.mocked(api.post).mockResolvedValue(receipt());
    const user = userEvent.setup();
    renderPage(`?folha=${paperIncident.incidentId}`);
    await paste(user, await screen.findByLabelText(/Quem anotou/), "Plantão B");
    expect(field(/Linha da folha/)).toHaveValue("3");
    expect(screen.getByText("Última digitada: 2.")).toBeVisible();
    await user.type(entryTime(), "0710");
    await fillVehicle(user);
    await user.click(save());
    await screen.findByText(/Linha 3 salva/);
    expect(bodyOf(0)).toMatchObject({ lineNumber: 3 });
    expect(screen.getByText("Última digitada: 3.")).toBeVisible();

    await user.click(screen.getByRole("button", { name: /^Alterar folha/ }));
    await selectFieldOption(user, field(/Motivo \*/), "Outro");
    await paste(user, field(/Qual motivo/), "Troca do computador");
    await selectFieldOption(user, field(/^Folha/), nightIncident.incidentId);
    // The reason belongs to the sheet before, as who wrote it.
    expect(field(/Motivo \*/)).toHaveTextContent("Sistema fora do ar");
    await selectFieldOption(user, field(/Motivo \*/), "Outro");
    expect(field(/Qual motivo/)).toHaveValue("");
    expect(field(/Linha da folha/)).toHaveValue("1");
    expect(screen.getByText("Nenhuma digitada ainda.")).toBeVisible();
    await selectFieldOption(user, field(/^Folha/), paperIncident.incidentId);
    expect(field(/Linha da folha/)).toHaveValue("4");
  });

  it("offers the events in force at the time written on paper", async () => {
    vi.mocked(api.post).mockResolvedValue(receipt());
    const user = userEvent.setup();
    renderPage();
    await fillSheet(user);
    const link = screen.getByRole("button", { name: /Vincular/ });
    await user.click(link);
    expect(screen.getByText(/Preencha antes a folha/)).toBeVisible();
    await user.type(entryTime(), "0710");
    await user.click(await screen.findByRole("radio", { name: /Encontro/ }));
    expect(api.get).toHaveBeenLastCalledWith("/event-authorizations", {
      params: expect.objectContaining({
        fromUtc: "2026-12-24T10:10:00.000Z",
      }),
    });
    // Another time needs another choice.
    await user.type(entryTime(), "{Backspace}5");
    expect(
      await screen.findByRole("radio", { name: /Encontro/ }),
    ).not.toBeChecked();
    await user.click(screen.getByRole("radio", { name: /Encontro/ }));
    await fillVehicle(user);
    await user.click(save());
    await screen.findByText(/Linha 3 salva/);
    expect(bodyOf(0).entry).toMatchObject({ eventAuthorizationId: 4 });
  });

  it("keeps the line usable when the events cannot be read", async () => {
    events = async () => ({ data: { items: "?" } });
    const user = userEvent.setup();
    renderPage();
    await fillSheet(user);
    await user.type(entryTime(), "0710");
    await user.click(screen.getByRole("button", { name: /Vincular/ }));
    expect(await screen.findByRole("alert")).toBeVisible();
    events = async () => ({
      data: { items: [], page: 1, pageSize: 100, totalCount: 0, totalPages: 0 },
    });
    await user.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(
      await screen.findByText(/Nenhuma autorização vigente/),
    ).toBeVisible();
    expect(entryTime()).toHaveValue("07:10");
  });

  it("does not run through the steps with a key held down", async () => {
    renderPage();
    const form = await screen.findByRole("form", { name: "Digitar linha" });
    expect(fireEvent.keyDown(form, { key: "Enter", repeat: true })).toBe(false);
    expect(fireEvent.keyDown(form, { key: "Enter" })).toBe(true);
  });

  it("explains what to do without a registered sheet", async () => {
    incidents = [];
    const user = userEvent.setup();
    const view = renderPage();
    expect(
      await screen.findByText(/precisa cadastrar a folha antes/),
    ).toBeVisible();
    incidents = apiFailure(404);
    await user.click(screen.getByRole("button", { name: "Buscar de novo" }));
    expect(
      await screen.findByText(/não estão disponíveis nesta versão/),
    ).toBeVisible();
    incidents = networkFailure();
    await user.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText(/Verifique a rede/)).toBeVisible();
    view.unmount();

    incidents = [];
    vi.mocked(useAuthenticatedSession).mockReturnValue(
      paperSession("SetorTransporte"),
    );
    renderPage();
    expect(
      await screen.findByRole("link", { name: "Cadastrar folha" }),
    ).toBeVisible();
  });
});
