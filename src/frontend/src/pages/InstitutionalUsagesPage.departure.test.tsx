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
import { api } from "../services/api";
import { expectNoSeriousAccessibilityViolations } from "../test/accessibility";
import { selectFieldOption } from "../test/selectField";
import { InstitutionalUsagesPage } from "./InstitutionalUsagesPage";

vi.mock("../features/authentication", () => ({
  useAuthenticatedSession: vi.fn(),
}));
// Only the transport is replaced: services, contracts and errors are real.
vi.mock("../services/api", () => ({ api: { get: vi.fn(), post: vi.fn() } }));

const departures = "/institutional-vehicle-usages/departures";
const history = "/institutional-vehicle-usages/history";
const open = "/institutional-vehicle-usages/open";

const vehicles = ["TST1A23", "TST4B56"].map((plate, index) => ({
  brand: null,
  color: null,
  createdAtUtc: "2030-05-01T10:00:00Z",
  id: index + 4,
  identification: null,
  model: null,
  plate,
  vehicleType: "Van",
  year: null,
}));
// The authorization id of one driver is the person id of the other, so a
// match by the wrong identifier would block the wrong person.
const drivers = [
  { id: 9, name: "Motorista Fictício Um", personId: 8 },
  { id: 8, name: "Motorista Fictícia Dois", personId: 9 },
].map((driver) => ({
  ...driver,
  authorizedAtUtc: "2030-05-01T10:00:00Z",
  authorizedById: 1,
  updatedAtUtc: null,
  updatedById: null,
}));
const usage = {
  createdById: 3,
  departureAtUtc: "2030-06-10T11:00:00Z",
  departureMileage: 12_500,
  driverId: 8,
  driverName: "Motorista Fictício Um",
  id: 12,
  itinerary: "Rota de alunos",
  plate: "TST1A23",
  returnAtUtc: null,
  returnMileage: null,
  status: "EmUso",
  updatedById: null,
  vehicleId: 4,
  vehicleIdentification: null,
};

let openUsages: unknown[] | Error;

function httpFailure(status: number, data: unknown) {
  return new AxiosError("fixture", "ERR_BAD_REQUEST", undefined, undefined, {
    config: { headers: new AxiosHeaders() },
    data,
    headers: {},
    status,
    statusText: "",
  });
}

async function openForm(profileName: ProfileName = "Porteiro") {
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
  const openButton = await screen.findByRole("button", {
    name: "Registrar saída",
  });
  await waitFor(() => expect(openButton).toBeEnabled());
  await waitFor(() =>
    expect(
      screen.queryByText("Carregando veículos em uso…"),
    ).not.toBeInTheDocument(),
  );
  await user.click(openButton);
  const form = within(
    screen.getByRole("region", { name: "Registrar saída institucional" }),
  );
  return { form, user, view };
}

type Form = Awaited<ReturnType<typeof openForm>>;

async function chooseVehicleAndDriver({ form, user }: Form) {
  await selectFieldOption(
    user,
    form.getByRole("combobox", { name: /Veículo institucional/ }),
    "5",
  );
  await selectFieldOption(
    user,
    form.getByRole("combobox", { name: /Motorista autorizado/ }),
    "9",
  );
}

const typeMileage = ({ form, user }: Form, value = "12600") =>
  user.type(form.getByLabelText(/Quilometragem de saída/), value);

const submit = ({ form, user }: Form) =>
  user.click(form.getByRole("button", { name: "Registrar saída" }));

describe("fleet departure form", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    openUsages = [usage];
    vi.mocked(api.get).mockImplementation(async (url: string) => {
      if (url === "/institutional-vehicles") return { data: vehicles };
      if (url === "/institutional-drivers") return { data: drivers };
      if (url === open) {
        if (openUsages instanceof Error) throw openUsages;
        return { data: openUsages };
      }
      if (url === history || url === "/mileage-correction-requests")
        return {
          data: {
            items: [],
            page: 1,
            pageSize: 25,
            totalCount: 0,
            totalPages: 0,
          },
        };
      throw new Error(`Unexpected request in this test: ${url}`);
    });
    vi.mocked(api.post).mockResolvedValue({ data: { ...usage, id: 13 } });
  });

  it("registers a usual departure without typing the itinerary", async () => {
    const context = await openForm();
    const { form, user } = context;
    expect(
      form.getByRole("combobox", { name: /Veículo institucional/ }),
    ).toHaveFocus();
    await chooseVehicleAndDriver(context);
    await typeMileage(context);
    await user.click(form.getByRole("radio", { name: "Rota de alunos" }));
    await submit(context);

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledExactlyOnceWith(
        departures,
        {
          departureMileage: 12_600,
          driverId: 9,
          itinerary: "Rota de alunos",
          vehicleId: 5,
        },
        { timeout: 30_000 },
      ),
    );
  });

  it("asks what is missing on each field and starts at the first one", async () => {
    const context = await openForm();
    const { form, user } = context;
    await submit(context);
    expect(
      await form.findByText("Selecione um veículo institucional."),
    ).toBeVisible();
    expect(
      form.getByRole("combobox", { name: /Veículo institucional/ }),
    ).toHaveFocus();
    expect(form.getByText("Escolha o itinerário.")).toBeVisible();

    const mileage = form.getByLabelText(/Quilometragem de saída/);
    expect(mileage).toHaveValue(null);
    expect(mileage).toHaveAccessibleDescription(
      "Informe a quilometragem de saída.",
    );

    await chooseVehicleAndDriver(context);
    await submit(context);
    await waitFor(() => expect(mileage).toHaveFocus());
    await typeMileage(context, "0");
    await submit(context);
    const first = form.getByRole("radio", { name: "Rota de alunos" });
    await waitFor(() => expect(first).toHaveFocus());
    expect(first).toHaveAccessibleDescription("Escolha o itinerário.");

    await user.click(form.getByRole("radio", { name: "Outro" }));
    const detail = form.getByLabelText(/O que será feito/);
    await waitFor(() => expect(detail).toHaveFocus());
    await submit(context);
    expect(await form.findByText("Descreva o que será feito.")).toBeVisible();
    expect(detail).toHaveAccessibleDescription("Descreva o que será feito.");
    expect(detail).toHaveFocus();
    expect(api.post).not.toHaveBeenCalled();

    await user.type(detail, "Buscar equipamento");
    await submit(context);
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledExactlyOnceWith(
        departures,
        expect.objectContaining({
          departureMileage: 0,
          itinerary: "Outro: Buscar equipamento",
        }),
        { timeout: 30_000 },
      ),
    );
  });

  it("drops the destination when another itinerary is chosen", async () => {
    const context = await openForm();
    const { form, user } = context;
    await chooseVehicleAndDriver(context);
    await typeMileage(context);
    await user.click(
      form.getByRole("radio", { name: "Viagem para outra cidade" }),
    );
    await user.type(
      form.getByLabelText(/Cidade de destino/),
      "Cidade Fictícia",
    );
    await user.click(form.getByRole("radio", { name: "Serviço na cidade" }));
    expect(form.getByLabelText(/Observação/)).toHaveValue("");
    await submit(context);

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledExactlyOnceWith(
        departures,
        expect.objectContaining({ itinerary: "Serviço na cidade" }),
        { timeout: 30_000 },
      ),
    );
  });

  it("lets the arrow keys pass by an option that asks for a detail", async () => {
    const { form, user } = await openForm();
    form.getByRole("radio", { name: "Rota de alunos" }).focus();
    await user.keyboard("{ArrowRight}{ArrowRight}");
    await new Promise((resolve) => requestAnimationFrame(resolve));

    const chosen = form.getByRole("radio", { name: "Serviço na cidade" });
    expect(chosen).toBeChecked();
    expect(chosen).toHaveFocus();
  });

  it("does not let a vehicle or a driver on a trip be chosen", async () => {
    const { form, user, view } = await openForm();
    for (const [name, away, free] of [
      [/Veículo institucional/, "TST1A23 (em viagem)", "TST4B56"],
      [
        /Motorista autorizado/,
        "Motorista Fictício Um (em viagem)",
        "Motorista Fictícia Dois",
      ],
    ] as const) {
      const field = form.getByRole("combobox", { name });
      expect(field).toHaveAccessibleDescription(/Em viagem agora: 1 de 2/);
      await user.click(field);
      expect(screen.getByRole("option", { name: away })).toHaveAttribute(
        "aria-disabled",
        "true",
      );
      expect(screen.getByRole("option", { name: free })).not.toHaveAttribute(
        "aria-disabled",
      );
      await user.keyboard("{Escape}");
    }
    await expectNoSeriousAccessibilityViolations(view.container);
  });

  it.each([
    [[usage, { ...usage, driverId: 9, id: 13 }], /Todos os motoristas estão/],
    [[usage, { ...usage, id: 13, vehicleId: 5 }], /Todos os veículos estão/],
    [
      [usage, { ...usage, driverId: 9, id: 13, vehicleId: 5 }],
      /Todos os veículos e motoristas estão/,
    ],
  ])("explains why no departure is possible (%#)", async (usages, reason) => {
    openUsages = usages;
    const { form } = await openForm();
    expect(form.getByText(reason)).toHaveTextContent("Registre um retorno");
    expect(
      form.getByRole("button", { name: "Registrar saída" }),
    ).toBeDisabled();
    expect(
      form.getByRole("heading", { name: "Registrar saída institucional" }),
    ).toHaveFocus();
  });

  it("frees a driver whose return was registered at another gatehouse", async () => {
    vi.mocked(api.get).mockClear();
    const { form, user } = await openForm();
    const requests = vi
      .mocked(api.get)
      .mock.calls.filter(([url]) => url === open);
    expect(requests).toHaveLength(2);

    openUsages = [];
    await user.click(form.getByRole("button", { name: "Fechar formulário" }));
    await user.click(screen.getByRole("button", { name: "Registrar saída" }));
    const driver = await screen.findByRole("combobox", {
      name: /Motorista autorizado/,
    });
    await waitFor(() => expect(driver).toHaveAccessibleDescription(""));
    await selectFieldOption(user, driver, "8");
    expect(driver).toHaveTextContent("Motorista Fictício Um");
  });

  it("leaves the decision to the server when the open trips are unknown", async () => {
    openUsages = new AxiosError("fixture", "ERR_NETWORK");
    const { form, user } = await openForm();
    await user.click(
      form.getByRole("combobox", { name: /Motorista autorizado/ }),
    );
    for (const option of screen.getAllByRole("option"))
      expect(option).not.toHaveAttribute("aria-disabled");
    expect(screen.queryByText(/em viagem/i)).not.toBeInTheDocument();
  });

  it("shows a driver conflict of the server on the driver field until another is chosen", async () => {
    openUsages = [];
    vi.mocked(api.post).mockRejectedValueOnce(
      httpFailure(409, {
        errors: { driverId: ["Este motorista já está em viagem."] },
        message: "Não foi possível registrar a saída institucional.",
      }),
    );
    const context = await openForm();
    const { form, user } = context;
    await chooseVehicleAndDriver(context);
    await typeMileage(context);
    await user.click(form.getByRole("radio", { name: "Rota de alunos" }));
    openUsages = [{ ...usage, driverId: 9 }];
    await submit(context);

    const driver = form.getByRole("combobox", { name: /Motorista autorizado/ });
    await waitFor(() =>
      expect(driver).toHaveAccessibleDescription(
        /Este motorista já está em viagem\./,
      ),
    );
    expect(driver).toHaveAttribute("aria-invalid", "true");
    expect(driver).toHaveFocus();
    // The list is read again, so the same person can no longer be chosen.
    await waitFor(() =>
      expect(driver).toHaveTextContent("Motorista Fictícia Dois (em viagem)"),
    );

    await selectFieldOption(user, driver, "8");
    await waitFor(() =>
      expect(driver).toHaveAttribute("aria-invalid", "false"),
    );
    expect(
      form.queryByText("Este motorista já está em viagem."),
    ).not.toBeInTheDocument();
  });

  it("keeps the filled form and moves the focus to a failure without a field", async () => {
    vi.mocked(api.post).mockRejectedValueOnce(
      new AxiosError("fixture", "ERR_NETWORK"),
    );
    const context = await openForm();
    const { form, user } = context;
    await chooseVehicleAndDriver(context);
    await typeMileage(context);
    await user.click(form.getByRole("radio", { name: "Rota de alunos" }));
    await submit(context);

    const failure = await form.findByRole("alert");
    expect(failure).toHaveTextContent("Esta saída não consta em");
    expect(failure).toHaveFocus();
    expect(form.getByRole("radio", { name: "Rota de alunos" })).toBeChecked();
    expect(
      form.getByRole("combobox", { name: /Motorista autorizado/ }),
    ).toHaveTextContent("Motorista Fictícia Dois");
    expect(form.getByLabelText(/Quilometragem de saída/)).toHaveValue(12_600);
  });

  it.each(["not registered", "registered"] as const)(
    "leaves the person typing elsewhere when a late check finds the departure %s",
    async (outcome) => {
      let answer!: () => void;
      const context = await openForm("SetorTransporte");
      const { form, user } = context;
      await chooseVehicleAndDriver(context);
      await typeMileage(context);
      await user.click(form.getByRole("radio", { name: "Rota de alunos" }));
      vi.mocked(api.post).mockRejectedValueOnce(
        new AxiosError("fixture", "ERR_NETWORK"),
      );
      const get = vi.mocked(api.get).getMockImplementation()!;
      vi.mocked(api.get).mockImplementation(async (url, config) => {
        if (url === open)
          await new Promise<void>((resolve) => {
            answer = resolve;
          });
        return get(url, config);
      });
      await submit(context);
      const filter = screen.getByLabelText("Início do período");
      await user.click(filter);
      if (outcome === "registered")
        openUsages = [
          {
            ...usage,
            departureMileage: 12_600,
            driverId: 9,
            driverName: "Motorista Fictícia Dois",
            plate: "TST4B56",
            vehicleId: 5,
          },
        ];
      answer();

      expect(
        await screen.findByText(
          outcome === "registered"
            ? "A saída de TST4B56 com Motorista Fictícia Dois está registrada, em 10/06/2030, 08:00."
            : /Esta saída não consta em/,
        ),
      ).toBeVisible();
      expect(filter).toHaveFocus();
      expect(api.post).toHaveBeenCalledOnce();
    },
  );

  it("does not take the focus from another field after a late check of a return", async () => {
    let answer!: () => void;
    const { user } = await openForm("SetorTransporte");
    await user.click(screen.getByRole("button", { name: "Registrar retorno" }));
    const mileage = screen.getByLabelText(/Quilometragem no retorno/);
    await user.clear(mileage);
    await user.type(mileage, "12540");
    vi.mocked(api.post).mockRejectedValueOnce(
      new AxiosError("fixture", "ERR_NETWORK"),
    );
    const get = vi.mocked(api.get).getMockImplementation()!;
    vi.mocked(api.get).mockImplementation(async (url, config) => {
      if (url === open)
        await new Promise<void>((resolve) => {
          answer = resolve;
        });
      return get(url, config);
    });
    await user.click(screen.getByRole("button", { name: "Confirmar retorno" }));
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Confirmar retorno",
      }),
    );
    await waitFor(() => expect(answer).toBeDefined());
    const filter = screen.getByLabelText("Início do período");
    await user.click(filter);
    answer();

    expect(await screen.findByText(/continua em aberto/)).toBeVisible();
    await waitFor(() => expect(mileage).toBeEnabled());
    await new Promise((resolve) => window.requestAnimationFrame(resolve));
    expect(filter).toHaveFocus();
    expect(mileage).toHaveValue("12540");
  });

  it.each([
    ["Porteiro", 0],
    ["SetorTransporte", 2],
  ] as const)(
    "tells %s that the return was saved and refreshes the history they can read",
    async (profileName, historyRequests) => {
      const { user } = await openForm(profileName);
      vi.mocked(api.post).mockResolvedValue({
        data: {
          ...usage,
          returnAtUtc: "2030-06-10T13:00:00Z",
          returnMileage: 12_540,
          status: "Concluido",
          updatedById: 3,
        },
      });
      await user.click(
        screen.getByRole("button", { name: "Registrar retorno" }),
      );
      const mileage = screen.getByLabelText(/Quilometragem no retorno/);
      await user.clear(mileage);
      await user.type(mileage, "12540");
      await user.click(
        screen.getByRole("button", { name: "Confirmar retorno" }),
      );
      openUsages = [];
      await user.click(
        within(await screen.findByRole("alertdialog")).getByRole("button", {
          name: "Confirmar retorno",
        }),
      );

      expect(
        await screen.findByText(
          "Retorno de TST1A23 registrado, com Motorista Fictício Um. A viagem ficou salva no histórico da frota.",
        ),
      ).toBeVisible();
      expect(
        vi
          .mocked(api.get)
          .mock.calls.filter(
            ([url, config]) =>
              url === history &&
              !(config?.params as { mileageUnderReview?: true })
                .mileageUnderReview,
          ),
      ).toHaveLength(historyRequests);
    },
  );
});
