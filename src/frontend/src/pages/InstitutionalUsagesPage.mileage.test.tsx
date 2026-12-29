import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AxiosError, AxiosHeaders } from "axios";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ConfirmationProvider } from "../components/ui/ConfirmationProvider";
import {
  type ProfileName,
  useAuthenticatedSession,
} from "../features/authentication";
import type { MileageCorrection } from "../features/institutional-usages/mileage-corrections/schemas";
import { api } from "../services/api";
import { checkTimeoutMs } from "../services/writeOutcome";
import { expectNoSeriousAccessibilityViolations } from "../test/accessibility";
import { selectFieldOption } from "../test/selectField";
import { clickAndWaitInVain } from "../test/silentClick";
import { InstitutionalUsagesPage } from "./InstitutionalUsagesPage";

vi.mock("../features/authentication", () => ({
  useAuthenticatedSession: vi.fn(),
}));
// Only the transport is replaced: services, contracts and errors are real.
vi.mock("../services/api", () => ({ api: { get: vi.fn(), post: vi.fn() } }));

const requests = "/mileage-correction-requests";
const tripRequests =
  "/institutional-vehicle-usages/12/mileage-correction-requests";
const returns = "/institutional-vehicle-usages/12/returns";
const reason = "Dígito trocado ao registrar a saída fictícia.";

const vehicle = {
  brand: null,
  color: null,
  createdAtUtc: "2030-05-01T10:00:00Z",
  id: 4,
  identification: null,
  lastReturnMileage: 12_400 as number | null,
  model: null,
  plate: "TST1A23",
  vehicleType: "Van",
  year: null,
};
const openTrip = {
  createdById: 3,
  departureAtUtc: "2030-06-10T11:00:00Z",
  departureMileage: 12_500,
  driverId: 8,
  driverName: "Motorista Fictício",
  id: 12,
  itinerary: "Rota de alunos",
  plate: "TST1A23",
  returnAtUtc: null as string | null,
  returnMileage: null as number | null,
  status: "EmUso",
  updatedById: null,
  vehicleId: 4,
  vehicleIdentification: null,
};
const completedTrip = {
  ...openTrip,
  returnAtUtc: "2030-06-10T13:00:00Z",
  returnMileage: 12_540,
  status: "Concluido",
};
const pendingRequest: MileageCorrection = {
  current: { departureMileage: 12_500, returnMileage: null },
  decidedAtUtc: null,
  decidedByUserId: null,
  decisionReason: null,
  driverName: "Motorista Fictício",
  id: 31,
  justification: reason,
  original: { departureMileage: 12_500, returnMileage: null },
  plate: "TST1A23",
  proposed: { departureMileage: 12_300, returnMileage: null },
  requestKey: "c90b7d33-46fd-40bf-9cab-3230b650849f",
  requestedAtUtc: "2030-06-10T12:00:00Z",
  requestedByUserId: 2,
  status: "Pendente",
  usageId: 12,
  vehicleIdentification: null,
};

let openTrips: unknown[];
let historyTrips: (typeof completedTrip & { mileageUnderReview?: boolean })[];
let stored: MileageCorrection[];
let received: MileageCorrection | null;

const pageOf = (items: unknown[]) => ({
  items,
  page: 1,
  pageSize: 25,
  totalCount: items.length,
  totalPages: items.length ? 1 : 0,
});

function httpFailure(status: number, data: unknown = {}) {
  return new AxiosError("fixture", "ERR_BAD_REQUEST", undefined, undefined, {
    config: { headers: new AxiosHeaders() },
    data,
    headers: {},
    status,
    statusText: "",
  });
}

const conflict = (code: string) =>
  httpFailure(409, { code, message: "Mensagem do servidor." });
const networkFailure = () => new AxiosError("fixture", "ERR_NETWORK");

/** The server keeps the request it was sent. */
function accept(_url: string, body: unknown) {
  const request = { ...pendingRequest, ...(body as object) };
  request.requestedByUserId = 1;
  request.current = request.original;
  stored = [request];
  return Promise.resolve({ data: request });
}

async function openPage(profileName: ProfileName = "Porteiro") {
  vi.mocked(useAuthenticatedSession).mockReturnValue({
    completePasswordChange: vi.fn(),
    expiresAtUtc: "2030-06-10T22:00:00Z",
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
  const user = userEvent.setup();
  const view = render(
    <ConfirmationProvider>
      <MemoryRouter>
        <InstitutionalUsagesPage />
      </MemoryRouter>
    </ConfirmationProvider>,
  );
  await waitFor(() => {
    expect(screen.queryByText("Carregando veículos em uso…")).toBeNull();
    expect(screen.queryByText("Consultando pedidos…")).toBeNull();
    if (profileName !== "Administrador")
      expect(
        screen.getByRole("button", { name: "Registrar saída" }),
      ).toBeEnabled();
  });
  return { user, view };
}

type User = ReturnType<typeof userEvent.setup>;

const dialog = () => within(screen.getByRole("dialog"));
const trips = () =>
  within(screen.getByRole("region", { name: "Veículos em uso" }));
const queue = () =>
  within(screen.getByRole("region", { name: "Correções de quilometragem" }));

async function openRequest(user: User) {
  await user.click(
    trips().getByRole("button", {
      name: "Corrigir quilometragem de TST1A23",
    }),
  );
}

async function fill(user: User, label: RegExp, value: string) {
  const field = dialog().getByLabelText(label);
  await user.clear(field);
  await user.type(field, value);
}

async function fillRequest(user: User) {
  await fill(user, /correta de saída/, "12300");
  await fill(user, /Motivo/, reason);
}

const send = (user: User, name = "Enviar pedido") =>
  user.click(dialog().getByRole("button", { name }));

async function typeReturn(user: User, value: string) {
  await user.click(screen.getByRole("button", { name: "Registrar retorno" }));
  const field = screen.getByLabelText(/Quilometragem no retorno/);
  await user.clear(field);
  await user.type(field, value);
  await user.click(screen.getByRole("button", { name: "Confirmar retorno" }));
}

const bodies = (url: string) =>
  vi
    .mocked(api.post)
    .mock.calls.filter(([called]) => called === url)
    .map(([, body]) => body);

beforeEach(() => {
  vi.resetAllMocks();
  openTrips = [openTrip];
  historyTrips = [];
  stored = [];
  received = null;
  vi.mocked(api.get).mockImplementation(async (url: string, config) => {
    if (url === "/institutional-vehicles") return { data: [vehicle] };
    if (url === "/institutional-drivers") return { data: [] };
    if (url === "/institutional-vehicle-usages/open")
      return { data: openTrips };
    if (url === "/institutional-vehicle-usages/history") {
      const { mileageUnderReview } = config?.params as {
        mileageUnderReview?: true;
      };
      return {
        data: pageOf(
          historyTrips.filter(
            (trip) => !mileageUnderReview || trip.mileageUnderReview,
          ),
        ),
      };
    }
    if (url === requests) {
      const status = (config?.params as { status?: string } | undefined)
        ?.status;
      return {
        data: pageOf(
          stored.filter((item) => !status || item.status === status),
        ),
      };
    }
    if (url.startsWith(`${requests}/by-key/`)) {
      if (received) return { data: received };
      throw httpFailure(404);
    }
    const single = stored.find((item) => url === `${requests}/${item.id}`);
    if (single) return { data: single };
    throw new Error(`Unexpected request in this test: ${url}`);
  });
  vi.mocked(api.post).mockImplementation(accept);
});

describe("asking for a mileage correction", () => {
  it("sends the current and the right departure and leaves the trip as it is", async () => {
    const { user, view } = await openPage();
    await openRequest(user);

    expect(dialog().getByText("Nada muda agora.")).toBeVisible();
    expect(dialog().getByLabelText(/correta de saída/)).toHaveValue(12_500);
    expect(dialog().queryByLabelText(/correta de retorno/)).toBeNull();
    await expectNoSeriousAccessibilityViolations(view.container);
    await fillRequest(user);
    await send(user);

    expect(
      await screen.findByText(/^Pedido de correção enviado\./),
    ).toBeVisible();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(vi.mocked(api.post).mock.calls).toEqual([
      [
        tripRequests,
        {
          justification: reason,
          original: { departureMileage: 12_500, returnMileage: null },
          proposed: { departureMileage: 12_300, returnMileage: null },
          requestKey: expect.stringMatching(/^[\da-f-]{36}$/),
        },
      ],
    ]);
    expect(
      await trips().findByText("Correção de quilometragem em análise"),
    ).toBeVisible();
    expect(trips().getByText(/12\.500 km/)).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Registrar retorno" }),
    ).toBeEnabled();
  });

  it("asks for a change and a reason, starting at the first field", async () => {
    const { user } = await openPage();
    await openRequest(user);
    await send(user);

    const departure = dialog().getByLabelText(/correta de saída/);
    expect(departure).toHaveFocus();
    expect(departure).toHaveAccessibleDescription(/já está registrado/);
    expect(dialog().getByLabelText(/Motivo/)).toBeInvalid();

    await user.clear(departure);
    await user.keyboard("{Enter}");
    expect(departure).toHaveFocus();
    expect(departure).toHaveAccessibleDescription(
      /Informe a quilometragem de saída/,
    );
    expect(api.post).not.toHaveBeenCalled();
  });

  it("offers the correction in the return notice, where the gatehouse has no history", async () => {
    const { user } = await openPage();
    vi.mocked(api.post).mockImplementation((url, body) => {
      if (url !== returns) return accept(url, body);
      openTrips = [];
      return Promise.resolve({ data: completedTrip });
    });
    await typeReturn(user, "12540");
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Confirmar retorno",
      }),
    );
    await user.click(
      await screen.findByRole("button", {
        name: "Corrigir quilometragem de TST1A23",
      }),
    );

    await fill(user, /correta de retorno/, "12499");
    await fill(user, /Motivo/, reason);
    await send(user);
    expect(dialog().getByLabelText(/correta de retorno/)).toBeInvalid();
    await fill(user, /correta de retorno/, "12450");
    await fill(user, /correta de saída/, "12400");
    await send(user);

    await screen.findByText(/^Pedido de correção enviado\./);
    expect(bodies(tripRequests)).toEqual([
      expect.objectContaining({
        original: { departureMileage: 12_500, returnMileage: 12_540 },
        proposed: { departureMileage: 12_400, returnMileage: 12_450 },
      }),
    ]);
  });

  it("offers it on a completed trip of the history", async () => {
    openTrips = [];
    historyTrips = [completedTrip];
    const { user } = await openPage("SetorTransporte");
    // The card and the table row are alternatives chosen by the screen width.
    await user.click(
      (
        await screen.findAllByRole("button", {
          name: "Corrigir quilometragem de TST1A23",
        })
      )[0],
    );
    expect(dialog().getByLabelText(/correta de retorno/)).toHaveValue(12_540);
  });
});

describe("sending again", () => {
  it("repeats the same request after a failure and keeps it when closed", async () => {
    const { user } = await openPage();
    vi.mocked(api.post).mockRejectedValueOnce(networkFailure());
    await openRequest(user);
    await fillRequest(user);
    await send(user);

    expect(
      await dialog().findByText(/não cria um segundo pedido/),
    ).toBeVisible();
    expect(dialog().getByLabelText(/correta de saída/)).toBeDisabled();
    await user.keyboard("{Escape}");
    await user.click(queue().getByRole("button", { name: "Conferir envio" }));
    await send(user, "Tentar de novo");

    await screen.findByText(/^Pedido de correção enviado\./);
    const [first, second, ...others] = bodies(tripRequests);
    expect(second).toEqual(first);
    expect(others).toEqual([]);
  });

  it("finds the request that had arrived instead of sending it again", async () => {
    const { user } = await openPage();
    vi.mocked(api.post).mockImplementationOnce(async (url, body) => {
      received = (await accept(url, body)).data;
      throw networkFailure();
    });
    await openRequest(user);
    await fillRequest(user);
    await send(user);
    await dialog().findByText(/não cria um segundo pedido/);
    await send(user, "Tentar de novo");

    await screen.findByText(/^Pedido de correção enviado\./);
    expect(bodies(tripRequests)).toHaveLength(1);
  });

  it("gives up on a lookup that never answers and keeps the request", async () => {
    const { user } = await openPage();
    vi.mocked(api.post).mockRejectedValueOnce(networkFailure());
    await openRequest(user);
    await fillRequest(user);
    await send(user);
    await dialog().findByText(/não cria um segundo pedido/);
    vi.mocked(api.get).mockReturnValueOnce(new Promise(() => {}));
    const retry = dialog().getByRole("button", { name: "Tentar de novo" });
    await clickAndWaitInVain(retry, checkTimeoutMs);
    expect(
      dialog().getByRole("button", { name: "Tentar de novo" }),
    ).toBeEnabled();
    expect(api.post).toHaveBeenCalledOnce();
  });

  it("does not take a refused lookup as a refused request", async () => {
    const { user } = await openPage();
    vi.mocked(api.post).mockRejectedValueOnce(httpFailure(503));
    await openRequest(user);
    await fillRequest(user);
    await send(user);
    await dialog().findByText(/não cria um segundo pedido/);
    vi.mocked(api.get).mockRejectedValueOnce(httpFailure(429));
    await send(user, "Tentar de novo");

    expect(
      await dialog().findByRole("button", { name: "Tentar de novo" }),
    ).toBeEnabled();
    expect(bodies(tripRequests)).toHaveLength(1);
  });

  it("shows each refused value on its field", async () => {
    const { user } = await openPage();
    vi.mocked(api.post).mockRejectedValueOnce(
      httpFailure(400, {
        errors: {
          justification: ["Motivo recusado."],
          "proposed.departureMileage": ["Saída recusada."],
        },
      }),
    );
    await openRequest(user);
    await fillRequest(user);
    await send(user);

    await waitFor(() =>
      expect(
        dialog().getByLabelText(/correta de saída/),
      ).toHaveAccessibleDescription(/Saída recusada/),
    );
    expect(dialog().getByLabelText(/Motivo/)).toHaveAccessibleDescription(
      /Motivo recusado/,
    );
  });

  it("uses another key when the server does not accept the first one", async () => {
    const { user } = await openPage();
    vi.mocked(api.post).mockRejectedValueOnce(
      conflict("MileageCorrectionRequestKeyReused"),
    );
    await openRequest(user);
    await fillRequest(user);
    await send(user);
    await dialog().findByText(/envie de novo/);
    await send(user);

    await screen.findByText(/^Pedido de correção enviado\./);
    const [first, second] = bodies(tripRequests) as { requestKey: string }[];
    expect(second.requestKey).not.toBe(first.requestKey);
    expect({ ...second, requestKey: "" }).toEqual({ ...first, requestKey: "" });
  });

  it("shows a refused return value on the return of a completed trip", async () => {
    openTrips = [];
    historyTrips = [completedTrip];
    const { user } = await openPage("SetorTransporte");
    vi.mocked(api.post).mockRejectedValueOnce(
      httpFailure(400, {
        errors: { "proposed.returnMileage": ["Retorno recusado."] },
      }),
    );
    await user.click(
      (
        await screen.findAllByRole("button", {
          name: "Corrigir quilometragem de TST1A23",
        })
      )[0],
    );
    await user.clear(dialog().getByLabelText(/correta de retorno/));
    await send(user);
    expect(
      dialog().getByLabelText(/correta de retorno/),
    ).toHaveAccessibleDescription(/Informe a quilometragem de retorno/);
    await fill(user, /correta de retorno/, "12600");
    await fill(user, /Motivo/, reason);
    await send(user);
    await waitFor(() =>
      expect(
        dialog().getByLabelText(/correta de retorno/),
      ).toHaveAccessibleDescription(/Retorno recusado/),
    );
  });

  it.each([
    [httpFailure(404), /Registro não encontrado/],
    [conflict("CodigoNovo"), /Mensagem do servidor/],
  ])(
    "keeps what was typed after an answer without a field",
    async (failure, text) => {
      const { user } = await openPage();
      vi.mocked(api.post).mockRejectedValueOnce(failure);
      await openRequest(user);
      await fillRequest(user);
      await send(user);
      expect(await dialog().findByText(text)).toBeVisible();
      expect(dialog().getByLabelText(/correta de saída/)).toHaveValue(12_300);
      expect(
        dialog().getByRole("button", { name: "Enviar pedido" }),
      ).toBeEnabled();
    },
  );

  it("does not accept an answer about another trip", async () => {
    const { user } = await openPage();
    vi.mocked(api.post).mockImplementationOnce((_url, body) =>
      Promise.resolve({
        data: { ...pendingRequest, ...(body as object), usageId: 99 },
      }),
    );
    await openRequest(user);
    await fillRequest(user);
    await send(user);
    expect(
      await dialog().findByRole("button", { name: "Tentar de novo" }),
    ).toBeEnabled();
    expect(screen.queryByText(/^Pedido de correção enviado/)).toBeNull();
  });

  it("explains that the trip already has a request and shows it", async () => {
    const { user } = await openPage("SetorTransporte");
    vi.mocked(api.post).mockImplementationOnce(() => {
      stored = [pendingRequest];
      return Promise.reject(conflict("MileageCorrectionAlreadyPending"));
    });
    await openRequest(user);
    await fillRequest(user);
    await send(user);

    expect(
      await dialog().findByText(/já tem um pedido de correção em análise/),
    ).toBeVisible();
    await user.keyboard("{Escape}");
    expect(
      await trips().findByRole("button", {
        name: "Ver pedido de correção de TST1A23",
      }),
    ).toBeVisible();
  });

  it("starts over with the present values when the trip changed", async () => {
    const { user } = await openPage();
    vi.mocked(api.post).mockImplementationOnce(() => {
      openTrips = [{ ...openTrip, departureMileage: 12_200 }];
      return Promise.reject(conflict("MileageCorrectionBaseChanged"));
    });
    await openRequest(user);
    await fillRequest(user);
    await send(user);
    expect(
      await dialog().findByText(/mudou enquanto esta janela/),
    ).toBeVisible();
    expect(
      dialog().queryByRole("button", { name: "Enviar pedido" }),
    ).toBeNull();
    await user.click(dialog().getByRole("button", { name: "Fechar" }));

    expect(await trips().findByText(/12\.200 km/)).toBeVisible();
    await openRequest(user);
    expect(dialog().getByLabelText(/correta de saída/)).toHaveValue(12_200);
    expect(dialog().getByLabelText(/Motivo/)).toHaveValue("");
  });
});

describe("deciding on a mileage correction", () => {
  async function openReview(user: User) {
    await user.click(
      trips().getByRole("button", {
        name: "Ver pedido de correção de TST1A23",
      }),
    );
  }

  function decided(status: MileageCorrection["status"]) {
    return {
      ...pendingRequest,
      decidedAtUtc: "2030-06-10T14:00:00Z",
      decidedByName: "Pessoa Fictícia",
      decidedByUserId: 1,
      decisionReason: "Conferido na planilha fictícia.",
      status,
    };
  }

  async function decide(user: User, name: string) {
    await user.click(dialog().getByRole("button", { name }));
    await waitFor(() =>
      expect(dialog().getByLabelText(/Motivo para/)).toHaveFocus(),
    );
    await user.keyboard("Conferido na planilha fictícia.");
    await user.click(dialog().getByRole("button", { name }));
  }

  it("lets Transporte approve after comparing, and shows the corrected trip", async () => {
    stored = [pendingRequest];
    const { user, view } = await openPage("SetorTransporte");
    expect(queue().getByText("1 pedido aguarda sua decisão.")).toBeVisible();
    await user.click(queue().getByRole("button", { name: "Ver pedidos" }));
    expect(
      await queue().findByText("Saída: 12.500 km → 12.300 km"),
    ).toBeVisible();
    await user.click(queue().getByRole("button", { name: "Ver pedido #31" }));

    expect(
      dialog().getByRole("row", { name: "Saída 12.500 km 12.300 km" }),
    ).toBeVisible();
    await expectNoSeriousAccessibilityViolations(view.container);
    vi.mocked(api.post).mockImplementationOnce(() => {
      stored = [decided("Aprovada")];
      openTrips = [{ ...openTrip, departureMileage: 12_300 }];
      return Promise.resolve({ data: stored[0] });
    });
    await decide(user, "Aprovar correção");

    expect(await screen.findByText(/^Correção aprovada\./)).toBeVisible();
    expect(await trips().findByText(/12\.300 km/)).toBeVisible();
    expect(vi.mocked(api.post).mock.calls).toEqual([
      [
        `${requests}/31/decision`,
        {
          decision: "Approve",
          justification: "Conferido na planilha fictícia.",
        },
      ],
    ]);
    expect(
      await queue().findByText("Nenhum pedido aguarda sua decisão."),
    ).toBeVisible();
  });

  it("needs a reason to reject", async () => {
    stored = [pendingRequest];
    const { user } = await openPage("SetorTransporte");
    await openReview(user);
    await user.click(dialog().getByRole("button", { name: "Rejeitar pedido" }));
    await user.click(dialog().getByRole("button", { name: "Rejeitar pedido" }));
    expect(dialog().getByLabelText(/Motivo para/)).toBeInvalid();
    expect(api.post).not.toHaveBeenCalled();
  });

  it.each(["Porteiro", "SetorTransporte"] as const)(
    "leaves the own request of %s to another person, with only the cancellation",
    async (profile) => {
      stored = [{ ...pendingRequest, requestedByUserId: 1 }];
      const { user } = await openPage(profile);
      await openReview(user);
      expect(
        dialog().getByText(/Outra pessoa do Setor de Transporte/),
      ).toBeVisible();
      expect(
        dialog().queryByRole("button", { name: "Aprovar correção" }),
      ).toBeNull();
      expect(
        dialog().queryByRole("button", { name: "Rejeitar pedido" }),
      ).toBeNull();

      vi.mocked(api.post).mockResolvedValueOnce({ data: decided("Cancelada") });
      await decide(user, "Cancelar pedido");
      expect(await screen.findByText(/^Pedido cancelado\./)).toBeVisible();
      expect(vi.mocked(api.post).mock.calls).toEqual([
        [
          `${requests}/31/cancellation`,
          { justification: "Conferido na planilha fictícia." },
        ],
      ]);
    },
  );

  it("cannot approve a request made for values that changed", async () => {
    stored = [
      {
        ...pendingRequest,
        current: { departureMileage: 12_500, returnMileage: 12_250 },
      },
    ];
    const { user } = await openPage("SetorTransporte");
    await openReview(user);
    expect(
      dialog().getByText(/Ele não pode mais ser aprovado/),
    ).toHaveTextContent("saída 12.500 km, retorno 12.250 km");
    expect(
      dialog().queryByRole("button", { name: "Aprovar correção" }),
    ).toBeNull();
    expect(
      dialog().getByRole("button", { name: "Rejeitar pedido" }),
    ).toBeEnabled();
  });

  it("shows the present state when the trip changed during the review", async () => {
    stored = [pendingRequest];
    const { user } = await openPage("SetorTransporte");
    await openReview(user);
    vi.mocked(api.post).mockImplementationOnce(() => {
      stored = [
        {
          ...pendingRequest,
          current: { departureMileage: 12_500, returnMileage: 12_250 },
        },
      ];
      return Promise.reject(conflict("MileageCorrectionBaseChanged"));
    });
    await decide(user, "Aprovar correção");

    expect(
      await dialog().findByText(/A aprovação não foi aplicada/),
    ).toBeVisible();
    expect(
      dialog().queryByRole("button", { name: "Aprovar correção" }),
    ).toBeNull();
  });

  it("confirms a decision that had arrived instead of deciding twice", async () => {
    stored = [pendingRequest];
    const { user } = await openPage("SetorTransporte");
    await openReview(user);
    vi.mocked(api.post).mockImplementationOnce(() => {
      stored = [decided("Rejeitada")];
      return Promise.reject(networkFailure());
    });
    await decide(user, "Rejeitar pedido");
    await dialog().findByText(/não decide duas vezes/);
    await send(user, "Tentar de novo");

    expect(await screen.findByText(/^Pedido rejeitado\./)).toBeVisible();
    expect(api.post).toHaveBeenCalledTimes(1);
  });

  it("gives up on a lookup that never answers and keeps the decision", async () => {
    stored = [pendingRequest];
    const { user } = await openPage("SetorTransporte");
    await openReview(user);
    vi.mocked(api.post).mockRejectedValueOnce(networkFailure());
    await decide(user, "Rejeitar pedido");
    await dialog().findByText(/não decide duas vezes/);
    vi.mocked(api.get).mockReturnValueOnce(new Promise(() => {}));
    const retry = dialog().getByRole("button", { name: "Tentar de novo" });
    await clickAndWaitInVain(retry, checkTimeoutMs);
    expect(
      dialog().getByRole("button", { name: "Tentar de novo" }),
    ).toBeEnabled();
    expect(api.post).toHaveBeenCalledOnce();
  });

  it("lists the answers to the requester, by status", async () => {
    stored = [{ ...decided("Rejeitada"), requestedByUserId: 1 }];
    const { user } = await openPage();
    expect(queue().getByText("Você não tem pedidos em análise.")).toBeVisible();
    await user.click(queue().getByRole("button", { name: "Ver pedidos" }));
    await user.click(
      await queue().findByRole("button", { name: "Ver pedido #31" }),
    );
    expect(dialog().getByText(/Conferido na planilha fictícia/)).toBeVisible();
    await user.keyboard("{Escape}");

    await selectFieldOption(
      user,
      queue().getByLabelText("Situação do pedido"),
      "Aprovada",
    );
    expect(
      await queue().findByText("Nenhum pedido nesta situação."),
    ).toBeVisible();
    expect(api.get).toHaveBeenLastCalledWith(requests, {
      params: { page: 1, pageSize: 25, status: "Aprovada" },
    });
  });

  it("reviews a completed trip without a plate, where only the return changes", async () => {
    openTrips = [];
    stored = [
      { ...pendingRequest, id: 30, requestedByUserId: 1 },
      {
        ...pendingRequest,
        current: { departureMileage: 12_500, returnMileage: 12_540 },
        original: { departureMileage: 12_500, returnMileage: 12_540 },
        plate: null,
        proposed: { departureMileage: 12_500, returnMileage: 12_640 },
        vehicleIdentification: "FROTA-TESTE-04",
      },
      { ...pendingRequest, id: 32, plate: null },
    ];
    const { user } = await openPage("SetorTransporte");
    // The own request does not count as something this person can decide.
    expect(queue().getByText("2 pedidos aguardam sua decisão.")).toBeVisible();
    await user.click(queue().getByRole("button", { name: "Ver pedidos" }));
    expect(
      await queue().findByText(/pedido por você, outra pessoa decide/),
    ).toBeVisible();
    expect(queue().getByText(/^Veículo sem identificação/)).toBeVisible();
    expect(queue().getByText("Retorno: 12.540 km → 12.640 km")).toBeVisible();
    await user.click(queue().getByRole("button", { name: "Ver pedido #31" }));
    expect(dialog().getByText(/^FROTA-TESTE-04/)).toBeVisible();
    expect(
      dialog().getByRole("row", { name: "Saída 12.500 km Sem alteração" }),
    ).toBeVisible();
    expect(
      dialog().getByRole("row", { name: "Retorno 12.540 km 12.640 km" }),
    ).toBeVisible();
  });

  it.each([1, 9])(
    "lets Administrador read the request of user %i without deciding or cancelling",
    async (requestedByUserId) => {
      stored = [
        {
          ...pendingRequest,
          current: { departureMileage: 12_500, returnMileage: 12_250 },
          requestedByUserId,
        },
      ];
      const { user } = await openPage("Administrador");
      expect(
        queue().getByText("1 pedido aguarda o Setor de Transporte."),
      ).toBeVisible();
      await openReview(user);
      expect(
        dialog().getByText(/Ele não pode mais ser aprovado\.$/),
      ).toBeVisible();
      expect(
        dialog().queryByRole("button", { name: /Aprovar|Rejeitar|Cancelar/ }),
      ).toBeNull();
    },
  );

  it("tells the requester to cancel a request that got outdated", async () => {
    stored = [
      {
        ...pendingRequest,
        current: { departureMileage: 12_200, returnMileage: null },
        requestedByUserId: 1,
      },
      { ...pendingRequest, id: 32, requestedByUserId: 1, usageId: 13 },
    ];
    const { user } = await openPage();
    expect(queue().getByText("2 pedidos seus estão em análise.")).toBeVisible();
    await openReview(user);
    expect(
      dialog().getByText(/Cancele e peça de novo com os valores atuais/),
    ).toBeVisible();
  });

  it.each([
    ["Pessoa Fictícia do Transporte", /^Pedido por Pessoa Fictícia do Trans/],
    [null, /^Pedido por Usuário #2 em/],
  ])("shows who asked when the name is %s", async (requestedByName, text) => {
    stored = [{ ...pendingRequest, requestedByName }];
    const { user } = await openPage("SetorTransporte");
    await openReview(user);
    expect(dialog().getByText(text)).toBeVisible();
  });

  it("shows the decision that another person took first", async () => {
    stored = [pendingRequest];
    const { user } = await openPage("SetorTransporte");
    await openReview(user);
    vi.mocked(api.post).mockImplementationOnce(() => {
      stored = [decided("Rejeitada")];
      return Promise.reject(conflict("MileageCorrectionAlreadyDecided"));
    });
    await decide(user, "Aprovar correção");
    expect(
      await dialog().findByText(/já foi decidido ou cancelado/),
    ).toBeVisible();
    expect(
      dialog().getByText(/^Rejeitada em .* por Pessoa Fictícia:$/),
    ).toBeVisible();
    expect(
      dialog().queryByRole("button", { name: "Rejeitar pedido" }),
    ).toBeNull();
  });

  it("keeps the reason when the server refuses the decision", async () => {
    stored = [pendingRequest];
    const { user } = await openPage("SetorTransporte");
    await openReview(user);
    vi.mocked(api.post).mockRejectedValueOnce(
      httpFailure(400, { errors: { justification: ["Motivo recusado."] } }),
    );
    await decide(user, "Rejeitar pedido");
    const field = dialog().getByLabelText(/Motivo para/);
    await waitFor(() => expect(field).toBeInvalid());
    expect(field).toHaveAccessibleDescription(/Motivo recusado/);
    expect(field).toHaveValue("Conferido na planilha fictícia.");

    vi.mocked(api.post).mockRejectedValueOnce(httpFailure(403));
    await user.click(dialog().getByRole("button", { name: "Rejeitar pedido" }));
    expect(await dialog().findByRole("alert")).toBeVisible();
    expect(
      dialog().getByRole("button", { name: "Rejeitar pedido" }),
    ).toBeEnabled();
  });

  it("walks the pages and leaves one that became empty", async () => {
    const answer = vi.mocked(api.get).getMockImplementation()!;
    let totalPages = 2;
    vi.mocked(api.get).mockImplementation((url, config) => {
      const params = config?.params as { page: number } | undefined;
      return url === requests
        ? Promise.resolve({
            data: {
              items:
                params!.page <= totalPages
                  ? [{ ...pendingRequest, id: 40 + params!.page }]
                  : [],
              page: params!.page,
              pageSize: 25,
              totalCount: totalPages,
              totalPages,
            },
          })
        : answer(url, config);
    });
    const { user } = await openPage("SetorTransporte");
    await user.click(queue().getByRole("button", { name: "Ver pedidos" }));
    await queue().findByRole("button", { name: "Ver pedido #41" });
    await user.click(queue().getByRole("button", { name: "Próximos pedidos" }));
    await user.click(
      await queue().findByRole("button", { name: "Ver pedido #42" }),
    );
    totalPages = 1;
    await user.keyboard("{Escape}");
    expect(
      await queue().findByRole("button", { name: "Ver pedido #41" }),
    ).toBeVisible();
  });

  it("keeps the trips usable when the requests cannot be read", async () => {
    const answer = vi.mocked(api.get).getMockImplementation()!;
    vi.mocked(api.get).mockImplementation((url, config) =>
      url === requests ? Promise.reject(httpFailure(500)) : answer(url, config),
    );
    const { user } = await openPage();
    expect(
      queue().getByText("Não foi possível verificar os pedidos em análise."),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Registrar retorno" }),
    ).toBeEnabled();
    await user.click(queue().getByRole("button", { name: "Ver pedidos" }));
    expect(await queue().findByRole("alert")).toBeVisible();
    vi.mocked(api.get).mockImplementation(answer);
    await user.click(queue().getByRole("button", { name: "Tentar de novo" }));
    expect(
      await queue().findByText("Nenhum pedido nesta situação."),
    ).toBeVisible();
  });
});

it("asks again for the pending requests without opening the list", async () => {
  const answer = vi.mocked(api.get).getMockImplementation()!;
  vi.mocked(api.get).mockImplementation((url, config) =>
    url === requests ? Promise.reject(httpFailure(500)) : answer(url, config),
  );
  const { user } = await openPage();
  const again = queue().getByRole("button", { name: "Tentar de novo" });
  vi.mocked(api.get).mockImplementation(answer);
  await user.click(again);
  expect(
    await queue().findByText("Você não tem pedidos em análise."),
  ).toHaveAttribute("role", "status");
  expect(again).not.toBeInTheDocument();
  expect(queue().getByRole("button", { name: "Ver pedidos" })).toHaveFocus();
});

describe("last return on the departure form", () => {
  it("warns about a lower value and still registers it", async () => {
    openTrips = [];
    const { user } = await openPage();
    await user.click(screen.getByRole("button", { name: "Registrar saída" }));
    const form = within(
      screen.getByRole("region", { name: "Registrar saída institucional" }),
    );
    expect(form.queryByText(/Último retorno/)).toBeNull();
    await selectFieldOption(
      user,
      form.getByRole("combobox", { name: /Veículo institucional/ }),
      "4",
    );
    const mileage = form.getByLabelText(/Quilometragem de saída/);
    expect(mileage).toHaveAccessibleDescription("Último retorno: 12.400 km");

    await user.type(mileage, "12399");
    expect(mileage).toHaveAccessibleDescription(/Menor que o último retorno/);
    expect(mileage).toBeValid();
    await user.clear(mileage);
    await user.type(mileage, "12400");
    expect(mileage).toHaveAccessibleDescription("Último retorno: 12.400 km");
  });
});

describe("returning with the departure already typed", () => {
  const answerReturn = (trip: object) =>
    vi.mocked(api.post).mockImplementation((url, body) => {
      if (url !== returns) return accept(url, body);
      openTrips = [];
      return Promise.resolve({ data: { ...completedTrip, ...trip } });
    });
  const openReturn = (user: User) =>
    user.click(screen.getByRole("button", { name: "Registrar retorno" }));
  const question = (name: string) => screen.findByRole("alertdialog", { name });

  it("starts at the end of the departure, so that only the last digits change", async () => {
    const { user } = await openPage();
    answerReturn({});
    await openReturn(user);
    const field: HTMLInputElement = screen.getByLabelText(
      /Quilometragem no retorno/,
    );
    expect(field).toHaveFocus();
    expect(field).toHaveValue("12500");
    await waitFor(() => expect(field.selectionStart).toBe(5));
    expect(field.selectionEnd).toBe(5);

    await user.keyboard("{Backspace}{Backspace}40{Enter}");
    await question("Confirmar retorno?");
    await user.keyboard("{Tab}{Enter}");
    await screen.findByText(/A viagem ficou salva no histórico/);
    expect(bodies(returns)).toEqual([{ returnMileage: 12_540 }]);
  });

  it("asks about an unchanged number once, and accepts a trip of 0 km", async () => {
    const { user } = await openPage();
    answerReturn({ returnMileage: 12_500 });
    await openReturn(user);
    await user.keyboard("{Enter}");
    await question("O painel ainda mostra 12.500 km?");
    // A second Enter goes back to the number instead of registering it.
    await user.keyboard("{Enter}");
    await waitFor(() =>
      expect(screen.getByLabelText(/Quilometragem no retorno/)).toHaveFocus(),
    );
    expect(bodies(returns)).toEqual([]);

    await user.keyboard("{Enter}");
    await user.click(
      within(await question("O painel ainda mostra 12.500 km?")).getByRole(
        "button",
        { name: "Sim, não rodou" },
      ),
    );
    await screen.findByText(/^Retorno de TST1A23 registrado/);
    expect(bodies(returns)).toEqual([{ returnMileage: 12_500 }]);
  });

  it("registers a return below the departure and then offers the correction", async () => {
    const { user } = await openPage();
    answerReturn({ mileageUnderReview: true, returnMileage: 12_350 });
    await typeReturn(user, "12350");
    const asked = await question("O painel mostra 12.350 km?");
    expect(asked).toHaveTextContent("registrada com 12.500 km");
    await user.click(
      within(asked).getByRole("button", { name: "Sim, registrar retorno" }),
    );

    expect(
      await screen.findByText(/O veículo e o motorista estão livres/),
    ).toBeVisible();
    expect(bodies(returns)).toEqual([
      { departureMileageDisputed: true, returnMileage: 12_350 },
    ]);
    expect(screen.getByText("Quilometragem em revisão")).toBeVisible();
    expect(
      await screen.findByText("Nenhum veículo institucional em uso"),
    ).toBeVisible();

    await user.click(
      screen.getByRole("button", { name: "Corrigir quilometragem de TST1A23" }),
    );
    // The right departure is not known, so it is never guessed.
    expect(dialog().getByLabelText(/correta de saída/)).toHaveValue(12_500);
    expect(dialog().getByLabelText(/correta de retorno/)).toHaveValue(12_350);
    expect(dialog().getByLabelText(/Motivo/)).toHaveValue(
      "No retorno, o painel mostrava 12350 km, menos que a saída registrada de 12500 km.",
    );
    await send(user);
    expect(
      dialog().getByLabelText(/correta de saída/),
    ).toHaveAccessibleDescription(/ainda está maior que o retorno/);
    await fill(user, /correta de saída/, "12300");
    await send(user);
    await screen.findByText(/^Pedido de correção enviado\./);
    expect(bodies(tripRequests)).toEqual([
      expect.objectContaining({
        original: { departureMileage: 12_500, returnMileage: 12_350 },
        proposed: { departureMileage: 12_300, returnMileage: 12_350 },
      }),
    ]);
  });

  it("compares with the present departure after the server refuses", async () => {
    const { user } = await openPage();
    vi.mocked(api.post).mockImplementationOnce(() => {
      openTrips = [{ ...openTrip, departureMileage: 12_600 }];
      return Promise.reject(
        httpFailure(400, { errors: { returnMileage: ["Retorno recusado."] } }),
      );
    });
    await typeReturn(user, "12540");
    await user.click(
      within(await question("Confirmar retorno?")).getByRole("button", {
        name: "Confirmar retorno",
      }),
    );
    const field = screen.getByLabelText(/Quilometragem no retorno/);
    await waitFor(() =>
      expect(field).toHaveAccessibleDescription(/12\.600 km.*Retorno recusado/),
    );
    expect(field).toHaveValue("12540");
    await user.click(screen.getByRole("button", { name: "Confirmar retorno" }));
    expect(await question("O painel mostra 12.540 km?")).toHaveTextContent(
      "registrada com 12.600 km",
    );
  });

  it("leads Transporte from the count to the trips under review", async () => {
    openTrips = [];
    const disputed = {
      ...completedTrip,
      mileageUnderReview: true,
      returnMileage: 12_350,
    };
    historyTrips = [
      disputed,
      { ...completedTrip, driverName: "Outra Pessoa Fictícia", id: 13 },
    ];
    const { user } = await openPage("SetorTransporte");
    expect(
      await queue().findByText("1 viagem com quilometragem em revisão."),
    ).toBeVisible();
    await user.click(queue().getByRole("button", { name: "Ver viagens" }));

    await waitFor(() =>
      expect(screen.queryAllByText("Outra Pessoa Fictícia")).toHaveLength(0),
    );
    const history = within(
      screen.getByRole("region", { name: "Histórico de utilizações" }),
    );
    expect(
      history.getByRole("group", { name: "Viagens encontradas" }),
    ).toHaveFocus();
    expect(history.getByLabelText("Quilometragem")).toHaveTextContent(
      "Em revisão",
    );
    expect(
      history.getAllByText("Quilometragem em revisão").length,
    ).toBeGreaterThan(0);
    expect(history.queryByText(/-\d+ km/)).toBeNull();

    await selectFieldOption(user, history.getByLabelText("Quilometragem"), "");
    await user.click(history.getByRole("button", { name: "Aplicar filtros" }));
    expect(
      (await history.findAllByText("Outra Pessoa Fictícia")).length,
    ).toBeGreaterThan(0);
  });

  it("still lets Transporte approve the departure after the return", async () => {
    stored = [
      {
        ...pendingRequest,
        current: { departureMileage: 12_500, returnMileage: 12_350 },
      },
    ];
    openTrips = [];
    const { user } = await openPage("SetorTransporte");
    await user.click(queue().getByRole("button", { name: "Ver pedidos" }));
    await user.click(
      await queue().findByRole("button", { name: "Ver pedido #31" }),
    );
    expect(
      dialog().getByRole("row", { name: "Saída 12.500 km 12.300 km" }),
    ).toBeVisible();
    expect(
      dialog().getByRole("row", { name: "Retorno 12.350 km Sem alteração" }),
    ).toBeVisible();
    expect(
      dialog().getByRole("button", { name: "Aprovar correção" }),
    ).toBeEnabled();
  });
});
