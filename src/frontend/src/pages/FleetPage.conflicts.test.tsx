import { AxiosError, AxiosHeaders } from "axios";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ConfirmationProvider } from "../components/ui/ConfirmationProvider";
import { useAuthenticatedSession } from "../features/authentication";
import { api } from "../services/api";
import { checkTimeoutMs } from "../services/writeOutcome";
import { clickAndWaitInVain } from "../test/silentClick";
import { FleetPage } from "./FleetPage";

vi.mock("../features/authentication", () => ({
  useAuthenticatedSession: vi.fn(),
}));
vi.mock("../services/api", () => ({
  api: { get: vi.fn(), put: vi.fn(), post: vi.fn(), delete: vi.fn() },
}));

const vehicle = {
  brand: "Marca fictícia",
  color: "Branca",
  createdAtUtc: "2030-06-10T11:00:00Z",
  id: 4,
  identification: "VEICULO 04",
  model: "Modelo fictício",
  plate: "DEM1A23",
  vehicleType: "Automóvel",
  year: 2024,
};
const genericMessage = "Não foi possível atualizar o veículo institucional.";
const guidance =
  "A placa e a identificação não podem ser alteradas porque o veículo possui registros vinculados. Os demais dados podem ser atualizados.";

function responseError(
  status = 409,
  data: unknown = { message: genericMessage, errors: { vehicle: [guidance] } },
) {
  return new AxiosError(
    "Simulated response",
    "ERR_BAD_REQUEST",
    undefined,
    undefined,
    {
      status,
      statusText: "Simulated",
      data,
      headers: {},
      config: { headers: new AxiosHeaders() },
    },
  );
}

function Destination() {
  const { pathname, state } = useLocation();
  return <p>{`${pathname} ${JSON.stringify(state)}`}</p>;
}

const inactiveVehicle = {
  ...vehicle,
  id: 9,
  identification: "VEICULO 09",
  plate: "INA1C23",
};

function answerGets(responses: Record<string, unknown> = {}) {
  vi.mocked(api.get).mockImplementation(async (url) => {
    const answer = {
      "/institutional-vehicles": [vehicle],
      "/institutional-vehicles/inactive": [inactiveVehicle],
      "/institutional-vehicle-usages/open": [],
      ...responses,
    }[url];
    if (answer instanceof Error) throw answer;
    if (answer === undefined) throw new Error(`Unexpected GET ${url}`);
    return { data: answer };
  });
}

function show() {
  return render(
    <ConfirmationProvider>
      <MemoryRouter>
        <Routes>
          <Route element={<FleetPage />} path="/" />
          <Route element={<Destination />} path="*" />
        </Routes>
      </MemoryRouter>
    </ConfirmationProvider>,
  );
}

async function edit(field: "plate" | "identification" = "identification") {
  const user = userEvent.setup();
  show();
  await screen.findByText("DEM1A23");
  await user.click(screen.getByRole("button", { name: "Editar" }));
  const target = screen.getByLabelText(
    field === "plate" ? "Placa" : "Identificação institucional",
  );
  const value = field === "plate" ? "ABC1D23" : "VEICULO FICTICIO 99";
  await user.clear(target);
  await user.type(target, value);
  const color = screen.getByLabelText("Cor (opcional)");
  await user.clear(color);
  await user.type(color, "Prata fictícia");
  return {
    user,
    target,
    value,
    color,
    save: screen.getByRole("button", { name: "Salvar alterações" }),
  };
}

describe("FleetPage real conflict contract", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(api.get).mockResolvedValue({ data: [vehicle] });
    vi.mocked(useAuthenticatedSession).mockReturnValue({
      completePasswordChange: vi.fn(),
      expiresAtUtc: "2030-06-10T22:00:00Z",
      login: vi.fn(),
      logout: vi.fn(),
      restoreExternalSession: vi.fn(),
      sessionEndReason: null,
      status: "authenticated",
      user: {
        email: "admin.ficticio@example.test",
        id: 1,
        profileName: "SetorTransporte",
        requiresPasswordChange: false,
      },
    });
  });

  it.each(["plate", "identification"] as const)(
    "presents errors.vehicle and preserves %s without resubmitting",
    async (field) => {
      vi.mocked(api.put).mockRejectedValueOnce(responseError());
      const { user, target, value, color, save } = await edit(field);
      await user.click(save);
      expect(await screen.findByText(guidance)).toBeVisible();
      const alert = screen.getByRole("alert");
      expect(alert).toHaveAttribute("aria-live", "assertive");
      expect(alert).toHaveAttribute("aria-atomic", "true");
      expect(target).toHaveValue(value);
      expect(color).toHaveValue("Prata fictícia");
      expect(screen.getByLabelText("Marca (opcional)")).toHaveValue(
        vehicle.brand,
      );
      expect(
        screen.getByRole("heading", { name: "Editar veículo" }),
      ).toBeVisible();
      expect(
        screen.queryByText("Dados do veículo atualizados com sucesso."),
      ).not.toBeInTheDocument();
      await user.click(color);
      await user.tab();
      expect(api.put).toHaveBeenCalledExactlyOnceWith(
        "/institutional-vehicles/4",
        expect.objectContaining({ [field]: value, color: "Prata fictícia" }),
      );
      expect(save).toBeEnabled();
    },
  );

  describe("when two people edit the same vehicle", () => {
    const refusalText =
      "Outra pessoa alterou este veículo. Carregue os dados atuais antes de salvar.";
    const version = "2030-06-10T12:00:00.654321Z";
    const stale = { ...vehicle, updatedAtUtc: null };
    const versionRefusal = () =>
      responseError(409, {
        message: refusalText,
        errors: { version: [refusalText] },
      });
    const reload = () =>
      screen.getByRole("button", { name: "Carregar dados atuais" });

    beforeEach(() => answerGets({ "/institutional-vehicles": [stale] }));

    it("keeps the typed data until the current data is requested", async () => {
      vi.mocked(api.put).mockRejectedValueOnce(versionRefusal());
      const { user, target, value, color, save } = await edit();
      await user.click(save);

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent(refusalText);
      expect(alert).toHaveTextContent(/o que você digitou.*será descartado/);
      expect(alert).toHaveFocus();
      expect(target).toHaveValue(value);
      expect(color).toHaveValue("Prata fictícia");
      // Never edited: the creation date is the version.
      expect(api.put).toHaveBeenCalledExactlyOnceWith(
        "/institutional-vehicles/4",
        expect.objectContaining({ expectedVersionUtc: vehicle.createdAtUtc }),
      );

      answerGets({
        "/institutional-vehicles": [
          { ...vehicle, color: "Azul fictícia", updatedAtUtc: version },
        ],
      });
      vi.mocked(api.put).mockResolvedValueOnce({ data: vehicle });
      await user.click(reload());
      await waitFor(() =>
        expect(screen.getByLabelText("Cor (opcional)")).toHaveValue(
          "Azul fictícia",
        ),
      );
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(
        screen.getByRole("heading", { name: "Editar veículo" }),
      ).toHaveFocus();

      await user.click(
        screen.getByRole("button", { name: "Salvar alterações" }),
      );
      expect(api.put).toHaveBeenLastCalledWith(
        "/institutional-vehicles/4",
        expect.objectContaining({ expectedVersionUtc: version }),
      );
    });

    it("keeps the typed data and the offer when the current data fails to load", async () => {
      vi.mocked(api.put).mockRejectedValueOnce(versionRefusal());
      const { user, target, value, save } = await edit();
      await user.click(save);
      await screen.findByText(refusalText);

      answerGets({
        "/institutional-vehicles": new AxiosError("offline", "ERR_NETWORK"),
      });
      await user.click(reload());
      expect(
        await screen.findByText(/Não foi possível conectar ao sistema/),
      ).toBeVisible();
      expect(target).toHaveValue(value);
      expect(reload()).toBeEnabled();
    });

    it("gives the form back when the current data never arrives", async () => {
      vi.mocked(api.put).mockRejectedValueOnce(versionRefusal());
      const { user, target, value, save } = await edit();
      await user.click(save);
      await screen.findByText(refusalText);

      vi.mocked(api.get).mockReturnValue(new Promise(() => {}));
      await clickAndWaitInVain(reload(), checkTimeoutMs);
      expect(
        screen.getByText(/Não foi possível conectar ao sistema/),
      ).toBeVisible();
      expect(target).toHaveValue(value);
      expect(reload()).toBeEnabled();
    });

    it("finishes a reactivation when the new version never arrives", async () => {
      const user = userEvent.setup();
      show();
      await screen.findByText("DEM1A23");
      await user.click(screen.getByRole("button", { name: "Ver desativados" }));
      await screen.findByText("INA1C23");
      vi.mocked(api.post).mockResolvedValueOnce({ data: undefined });
      vi.mocked(api.get).mockReturnValue(new Promise(() => {}));
      await clickAndWaitInVain(
        screen.getByRole("button", { name: /Reativar/ }),
        checkTimeoutMs,
      );
      expect(screen.getByText(/reativado/)).toBeVisible();
    });

    it("explains when the vehicle was deactivated meanwhile", async () => {
      vi.mocked(api.put).mockRejectedValueOnce(versionRefusal());
      const { user, save } = await edit();
      await user.click(save);
      await screen.findByText(refusalText);

      answerGets({ "/institutional-vehicles": [] });
      await user.click(reload());
      expect(
        await screen.findByText(/não está mais entre os ativos/),
      ).toBeVisible();
      expect(
        screen.queryByRole("button", { name: "Carregar dados atuais" }),
      ).not.toBeInTheDocument();
    });

    it("does not offer the current data for a repeated plate", async () => {
      vi.mocked(api.put).mockRejectedValueOnce(responseError());
      const { user, save } = await edit("plate");
      await user.click(save);
      expect(await screen.findByText(guidance)).toBeVisible();
      expect(
        screen.queryByRole("button", { name: "Carregar dados atuais" }),
      ).not.toBeInTheDocument();
    });

    it("sends no version to an API that does not return it", async () => {
      answerGets();
      vi.mocked(api.put).mockResolvedValueOnce({ data: vehicle });
      const { user, save } = await edit();
      await user.click(save);
      expect(vi.mocked(api.put).mock.lastCall?.[1]).not.toHaveProperty(
        "expectedVersionUtc",
      );
    });

    it("edits a reactivated vehicle from its new version", async () => {
      const user = userEvent.setup();
      show();
      await screen.findByText("DEM1A23");
      await user.click(screen.getByRole("button", { name: "Ver desativados" }));
      await screen.findByText("INA1C23");
      answerGets({
        "/institutional-vehicles": [
          stale,
          { ...inactiveVehicle, updatedAtUtc: version },
        ],
      });
      vi.mocked(api.post).mockResolvedValueOnce({ data: undefined });
      vi.mocked(api.put).mockResolvedValueOnce({ data: inactiveVehicle });
      await user.click(screen.getByRole("button", { name: /Reativar/ }));
      await screen.findByText(/reativado/);
      await user.click(
        screen.getByRole("button", { name: "Voltar aos ativos" }),
      );
      await user.click(screen.getAllByRole("button", { name: "Editar" })[0]);
      await user.click(
        screen.getByRole("button", { name: "Salvar alterações" }),
      );
      expect(api.put).toHaveBeenCalledExactlyOnceWith(
        "/institutional-vehicles/9",
        expect.objectContaining({ expectedVersionUtc: version }),
      );
    });
  });

  it("blocks double submission while the update is pending", async () => {
    let reject!: (reason: unknown) => void;
    vi.mocked(api.put).mockReturnValueOnce(
      new Promise((_, rejectPromise) => {
        reject = rejectPromise;
      }),
    );
    const { user, target, value, save } = await edit();
    await user.dblClick(save);
    expect(api.put).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Salvando…" })).toBeDisabled();
    reject(responseError());
    expect(await screen.findByText(guidance)).toBeVisible();
    expect(target).toHaveValue(value);
    expect(api.put).toHaveBeenCalledTimes(1);
  });

  it("permits a later explicit descriptive update without locally locking the vehicle", async () => {
    vi.mocked(api.put)
      .mockRejectedValueOnce(responseError())
      .mockResolvedValueOnce({ data: { ...vehicle, color: "Prata fictícia" } });
    const { user, target, save } = await edit();
    await user.click(save);
    await screen.findByText(guidance);
    expect(api.put).toHaveBeenCalledTimes(1);
    await user.clear(target);
    await user.type(target, vehicle.identification);
    await user.click(save);
    expect(
      await screen.findByText("Dados do veículo atualizados com sucesso."),
    ).toBeVisible();
    expect(api.put).toHaveBeenCalledTimes(2);
    expect(api.put).toHaveBeenLastCalledWith(
      "/institutional-vehicles/4",
      expect.objectContaining({
        identification: vehicle.identification,
        plate: vehicle.plate,
        color: "Prata fictícia",
      }),
    );
    expect(
      screen.queryByRole("heading", { name: "Editar veículo" }),
    ).not.toBeInTheDocument();
  });

  it.each([
    undefined,
    {},
    { vehicle: "invalid shape" },
    { vehicle: [false, 9] },
    { vehicle: ["  "] },
  ])(
    "uses the generic 409 fallback for invalid guidance %j",
    async (errors) => {
      vi.mocked(api.put).mockRejectedValueOnce(
        responseError(409, { message: genericMessage, errors }),
      );
      const { user, target, value, save } = await edit();
      await user.click(save);
      expect(await screen.findByText(genericMessage)).toBeVisible();
      expect(target).toHaveValue(value);
      expect(screen.queryByText(guidance)).not.toBeInTheDocument();
      expect(api.put).toHaveBeenCalledTimes(1);
    },
  );

  it("renders server guidance as text without interpreting HTML", async () => {
    const text = '<img src=x onerror="alert(1)"> orientação fictícia';
    vi.mocked(api.put).mockRejectedValueOnce(
      responseError(409, {
        message: genericMessage,
        errors: { vehicle: [text] },
      }),
    );
    const { user, save } = await edit();
    await user.click(save);
    expect(await screen.findByText(text)).toBeVisible();
    expect(document.querySelector("img[src='x']")).toBeNull();
  });

  it.each([
    [401, "Sua sessão não é mais válida. Entre novamente."],
    [403, "Seu perfil não possui permissão para realizar esta ação."],
    [429, "Muitas tentativas em pouco tempo. Aguarde e tente novamente."],
    [500, "A alteração não foi salva. Confira os dados e salve de novo."],
  ])(
    "preserves status %s instead of applying conflict guidance",
    async (status, message) => {
      vi.mocked(api.put).mockRejectedValueOnce(responseError(status));
      const { user, save } = await edit();
      await user.click(save);
      expect(await screen.findByText(message)).toBeVisible();
      expect(screen.queryByText(guidance)).not.toBeInTheDocument();
      expect(api.put).toHaveBeenCalledTimes(1);
    },
  );

  it("preserves field validation and network classification", async () => {
    const validation = "Identificação fictícia já utilizada.";
    vi.mocked(api.put)
      .mockRejectedValueOnce(
        responseError(400, { errors: { identification: [validation] } }),
      )
      .mockRejectedValueOnce(
        new AxiosError("Simulated network failure", "ERR_NETWORK"),
      );
    const { user, target, value, save } = await edit();
    await user.click(save);
    expect(await screen.findByText(validation)).toBeVisible();
    expect(target).toHaveAttribute("aria-invalid", "true");
    await user.type(target, "A");
    await user.click(save);
    expect(
      await screen.findByText(
        "A alteração não foi salva. Confira os dados e salve de novo.",
      ),
    ).toBeVisible();
    expect(target).toHaveValue(value + "A");
    expect(api.put).toHaveBeenCalledTimes(2);
  });

  async function submitNew(plate: string, ...responses: unknown[]) {
    answerGets();
    for (const response of responses)
      if (response instanceof Error)
        vi.mocked(api.post).mockRejectedValueOnce(response);
      else vi.mocked(api.post).mockResolvedValueOnce({ data: response });
    const user = userEvent.setup();
    show();
    await screen.findByText("DEM1A23");
    await user.click(screen.getByRole("button", { name: "Novo veículo" }));
    await user.type(screen.getByLabelText("Placa"), plate);
    await user.click(screen.getByRole("button", { name: "Cadastrar veículo" }));
    return user;
  }
  const refusal = (errors: object) =>
    responseError(409, { message: genericMessage, errors });
  const transferRefusal = refusal({
    fleetTransfer: ["A placa já é conhecida pela portaria."],
  });
  const newVehicleBody = {
    brand: null,
    color: null,
    identification: null,
    model: null,
    plate: "VIS1T23",
    vehicleType: null,
    year: null,
  };

  it("moves a known plate to the fleet only after the explicit confirmation", async () => {
    const user = await submitNew("VIS1T23", transferRefusal, {
      ...vehicle,
      id: 12,
      plate: "VIS1T23",
    });
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent(
      "A placa VIS1T23 já é conhecida pela portaria. Se você confirmar, o veículo passa a ser da frota e mantém o histórico de acessos.",
    );
    expect(api.post).toHaveBeenCalledExactlyOnceWith(
      "/institutional-vehicles",
      newVehicleBody,
    );
    await user.dblClick(
      within(dialog).getByRole("button", { name: "Passar para a frota" }),
    );
    expect(
      await screen.findByText(
        "Veículo VIS1T23 passou para a frota. O histórico de acessos foi mantido.",
      ),
    ).toBeVisible();
    expect(api.post).toHaveBeenCalledTimes(2);
    expect(api.post).toHaveBeenLastCalledWith("/institutional-vehicles", {
      ...newVehicleBody,
      confirmFleetTransfer: true,
    });
    expect(screen.getByText("VIS1T23")).toBeVisible();
  });

  it("returns to the filled form when the transfer is not confirmed", async () => {
    const user = await submitNew("VIS1T23", transferRefusal);
    await user.click(
      await screen.findByRole("button", { name: "Voltar ao formulário" }),
    );
    const plate = screen.getByLabelText("Placa");
    await waitFor(() => expect(plate).toHaveFocus());
    expect(plate).toHaveValue("VIS1T23");
    expect(api.post).toHaveBeenCalledOnce();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows an obstacle found after the transfer was confirmed", async () => {
    const text =
      "O veículo tem um acesso aberto no campus. Registre a saída antes de passar o veículo para a frota.";
    const user = await submitNew(
      "VIS1T23",
      transferRefusal,
      refusal({ vehicle: [text] }),
    );
    await user.click(
      await screen.findByRole("button", { name: "Passar para a frota" }),
    );
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(text);
    expect(alert).toHaveFocus();
    await user.click(screen.getByRole("link", { name: "Ver acesso aberto" }));
    expect(
      screen.getByText('/acessos/abertos {"plate":"VIS1T23"}'),
    ).toBeVisible();
  });

  it("points to the campus driver registration that keeps the vehicle", async () => {
    const user = await submitNew(
      "VIS1T23",
      refusal({
        vehicle: [
          "O veículo está em um pré-cadastro ativo de condutor. Desative o pré-cadastro antes de passar o veículo para a frota.",
        ],
      }),
    );
    await user.click(
      await screen.findByRole("link", { name: "Ver pré-cadastros" }),
    );
    expect(screen.getByText("/condutores-vinculados null")).toBeVisible();
  });

  it("shows a repeated vehicle without inventing a next step", async () => {
    await submitNew(
      "VIS1T23",
      refusal({ vehicle: ["Já existe um veículo com a placa informada."] }),
    );
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Já existe um veículo");
    expect(within(alert).queryByRole("button")).not.toBeInTheDocument();
    expect(within(alert).queryByRole("link")).not.toBeInTheDocument();
    expect(api.post).toHaveBeenCalledOnce();
  });

  it("takes the person from the refused plate to the deactivated vehicle and reactivates it", async () => {
    const user = await submitNew(
      "INA1C23",
      refusal({
        vehicle: [
          "O veículo já está na frota, mas foi desativado. Reative o cadastro existente.",
        ],
      }),
      "",
    );
    await user.click(
      await screen.findByRole("button", { name: "Ver veículo desativado" }),
    );
    expect(
      screen.getByRole("heading", { name: "Veículos desativados" }),
    ).toHaveFocus();
    expect(
      screen.queryByRole("heading", { name: "Cadastrar veículo" }),
    ).not.toBeInTheDocument();
    expect(await screen.findByRole("searchbox")).toHaveValue("INA1C23");
    await user.click(screen.getByRole("button", { name: "Reativar INA1C23" }));

    expect(
      await screen.findByText(
        "Veículo INA1C23 reativado. Ele já pode sair em viagem.",
      ),
    ).toBeVisible();
    expect(api.post).toHaveBeenLastCalledWith(
      "/institutional-vehicles/9/reactivation",
    );
    expect(screen.getByText("Nenhum veículo desativado")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Voltar aos ativos" }));
    expect(screen.getByText("INA1C23")).toBeVisible();
    expect(screen.getByText("2 veículo(s) ativo(s)")).toBeVisible();
  });

  it("returns to the active list when a vehicle is created from the deactivated one", async () => {
    const user = userEvent.setup();
    answerGets();
    vi.mocked(api.post).mockResolvedValueOnce({
      data: { ...vehicle, id: 12, plate: "NEW1A23" },
    });
    show();
    await user.click(
      await screen.findByRole("button", { name: "Ver desativados" }),
    );
    expect(await screen.findByText("INA1C23")).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Desativar" }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Novo veículo" }));
    await user.type(screen.getByLabelText("Placa"), "NEW1A23");
    await user.click(screen.getByRole("button", { name: "Cadastrar veículo" }));
    expect(await screen.findByText("NEW1A23")).toBeVisible();
    expect(
      screen.getByText("Veículo institucional cadastrado com sucesso."),
    ).toBeVisible();
    expect(screen.queryByText("INA1C23")).not.toBeInTheDocument();
  });

  it("retries the deactivated list without hiding the active one", async () => {
    const user = userEvent.setup();
    answerGets({ "/institutional-vehicles/inactive": responseError(500) });
    show();
    await user.click(
      await screen.findByRole("button", { name: "Ver desativados" }),
    );
    expect(
      await screen.findByText(
        "Não foi possível carregar os veículos desativados",
      ),
    ).toBeVisible();
    answerGets();
    await user.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(await screen.findByText("INA1C23")).toBeVisible();
  });

  it("ignores a late answer of an earlier visit to the deactivated list", async () => {
    const user = userEvent.setup();
    const settle: Array<(outcome: unknown) => void> = [];
    answerGets();
    const answer = vi.mocked(api.get).getMockImplementation()!;
    vi.mocked(api.get).mockImplementation((url, ...rest) =>
      url.endsWith("/inactive")
        ? new Promise((resolve, reject) =>
            settle.push((outcome) =>
              outcome instanceof Error
                ? reject(outcome)
                : resolve({ data: outcome }),
            ),
          )
        : answer(url, ...rest),
    );
    show();
    const open = async () =>
      user.click(
        await screen.findByRole("button", { name: "Ver desativados" }),
      );
    const leave = () =>
      user.click(screen.getByRole("button", { name: "Voltar aos ativos" }));
    await open();
    await leave();
    await open();
    await leave();
    await open();
    settle[2]([inactiveVehicle]);
    expect(await screen.findByText("INA1C23")).toBeVisible();
    settle[0]([]);
    settle[1](responseError(403));
    await waitFor(() => expect(screen.getByText("INA1C23")).toBeVisible());
    expect(screen.queryByText("Acesso negado")).not.toBeInTheDocument();
  });

  it("closes the screen when the server denies the deactivated list", async () => {
    const user = userEvent.setup();
    answerGets({ "/institutional-vehicles/inactive": responseError(403) });
    show();
    await user.click(
      await screen.findByRole("button", { name: "Ver desativados" }),
    );
    expect(await screen.findByText("Acesso negado")).toBeVisible();
  });

  it.each([
    [409, "O veículo já está ativo.", "O veículo já está ativo."],
    [500, undefined, "O veículo INA1C23 continua desativado. Tente de novo."],
    [403, undefined, "Acesso negado"],
  ])("explains a refused reactivation (%s)", async (status, text, shown) => {
    const user = userEvent.setup();
    answerGets();
    vi.mocked(api.post).mockRejectedValueOnce(
      responseError(status, text ? { errors: { vehicle: [text] } } : {}),
    );
    show();
    await user.click(
      await screen.findByRole("button", { name: "Ver desativados" }),
    );
    await user.click(
      await screen.findByRole("button", { name: "Reativar INA1C23" }),
    );
    expect(await screen.findByText(shown)).toBeVisible();
    expect(api.post).toHaveBeenCalledOnce();
  });

  it("sends a reactivation once while the server has not answered", async () => {
    const user = userEvent.setup();
    answerGets();
    vi.mocked(api.post).mockReturnValueOnce(new Promise(() => {}));
    show();
    await user.click(
      await screen.findByRole("button", { name: "Ver desativados" }),
    );
    const reactivate = await screen.findByRole("button", {
      name: "Reativar INA1C23",
    });
    await user.dblClick(reactivate);
    expect(reactivate).toBeDisabled();
    expect(reactivate).toHaveTextContent("Reativando…");
    expect(api.post).toHaveBeenCalledOnce();
  });

  it("does not offer deactivated vehicles to who only consults the fleet", async () => {
    answerGets();
    const session = vi.mocked(useAuthenticatedSession)();
    vi.mocked(useAuthenticatedSession).mockReturnValue({
      ...session,
      user: { ...session.user!, profileName: "Porteiro" },
    } as ReturnType<typeof useAuthenticatedSession>);
    show();
    await screen.findByText("DEM1A23");
    expect(
      screen.queryByRole("button", { name: "Ver desativados" }),
    ).not.toBeInTheDocument();
    expect(api.get).toHaveBeenCalledExactlyOnceWith("/institutional-vehicles");
  });

  it.each([
    [vehicle.id, true],
    [99, false],
  ])(
    "warns before deactivating a vehicle when the trip of vehicle %s is open",
    async (vehicleId, warns) => {
      const user = userEvent.setup();
      answerGets({
        "/institutional-vehicle-usages/open": [
          {
            createdById: 1,
            departureAtUtc: "2030-06-10T11:00:00Z",
            departureMileage: 100,
            driverId: 4,
            driverName: "Motorista Fictício",
            id: 70,
            itinerary: "Trajeto fictício",
            plate: vehicle.plate,
            returnAtUtc: null,
            returnMileage: null,
            status: "EmUso",
            updatedById: null,
            vehicleId,
            vehicleIdentification: null,
          },
        ],
      });
      show();
      const deactivate = await screen.findByRole("button", {
        name: "Desativar",
      });
      await user.click(deactivate);
      const dialog = await screen.findByRole("alertdialog");
      const notice =
        "Este veículo está em viagem com Motorista Fictício. O retorno ainda poderá ser registrado em Utilizações da frota.";
      if (warns) expect(dialog).toHaveTextContent(notice);
      else expect(dialog).not.toHaveTextContent("em viagem");
      await user.keyboard("{Escape}");
      await waitFor(() => expect(deactivate).toHaveFocus());
      expect(api.delete).not.toHaveBeenCalled();
    },
  );

  describe("after a write without an answer", () => {
    const noAnswer = new AxiosError("timeout", "ECONNABORTED");
    const version = "2030-06-10T12:00:00.654321Z";

    it.each([
      [
        "saved",
        { identification: "Veiculo Ficticio 99", color: "PRATA FICTÍCIA" },
        "Os dados do veículo DEM1A23 estão salvos.",
      ],
      ["changed by others", { color: "Azul" }, /mudou depois que você abriu/],
    ])("tells an edition %s", async (_case, found, message) => {
      answerGets({
        "/institutional-vehicles": [{ ...vehicle, updatedAtUtc: null }],
      });
      vi.mocked(api.put).mockRejectedValueOnce(noAnswer);
      const { user, save } = await edit();
      answerGets({
        "/institutional-vehicles": [
          { ...vehicle, ...found, updatedAtUtc: version },
        ],
      });
      await user.click(save);
      expect(await screen.findByText(message)).toBeVisible();
      expect(
        screen.queryAllByRole("button", { name: "Carregar dados atuais" }),
      ).toHaveLength(_case === "saved" ? 0 : 1);
      expect(api.put).toHaveBeenCalledOnce();
    });

    it("keeps what was typed when nobody can tell", async () => {
      answerGets();
      vi.mocked(api.put).mockRejectedValueOnce(noAnswer);
      const { user, target, value, save } = await edit();
      answerGets({ "/institutional-vehicles": noAnswer });
      await user.click(save);
      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent(
        "A alteração pode ter sido salva, mas não foi possível conferir.",
      );
      expect(alert).toHaveFocus();
      expect(target).toHaveValue(value);
      expect(save).toBeEnabled();
      expect(api.put).toHaveBeenCalledOnce();
    });

    const typed = {
      ...vehicle,
      brand: null,
      color: null,
      id: 12,
      identification: null,
      model: null,
      plate: "NOV1A23",
      vehicleType: null,
      year: null,
    };
    it.each([
      ["the new one", [vehicle], typed, /já está cadastrado na frota/, false],
      [
        "there before",
        [{ ...typed, id: 13 }],
        { ...typed, id: 13 },
        /Já existe um veículo NOV1A23 na frota/,
        true,
      ],
      [
        "with other data",
        [vehicle],
        { ...typed, color: "Azul" },
        /Já existe um veículo NOV1A23 na frota/,
        true,
      ],
    ])(
      "tells a registered vehicle (%s)",
      async (_case, before, found, message, formOpen) => {
        answerGets({ "/institutional-vehicles": before });
        const user = userEvent.setup();
        show();
        await screen.findByText(before[0].plate);
        await user.click(screen.getByRole("button", { name: "Novo veículo" }));
        await user.type(screen.getByLabelText("Placa"), "NOV1A23");
        vi.mocked(api.post).mockRejectedValueOnce(noAnswer);
        answerGets({ "/institutional-vehicles": [vehicle, found] });
        await user.click(
          screen.getByRole("button", { name: "Cadastrar veículo" }),
        );
        expect(await screen.findByText(message)).toBeVisible();
        expect(screen.queryAllByLabelText("Placa")).toHaveLength(
          formOpen ? 1 : 0,
        );
        expect(api.post).toHaveBeenCalledOnce();
      },
    );

    it.each([
      ["gone", [], /já está desativado, por você ou por outra pessoa/],
      ["still there", [vehicle], /continua ativo/],
      ["unknown", noAnswer, /pode ter sido desativado/],
    ])("tells a deactivation (%s)", async (_case, found, message) => {
      answerGets();
      const user = userEvent.setup();
      show();
      await user.click(
        await screen.findByRole("button", { name: "Desativar" }),
      );
      vi.mocked(api.delete).mockRejectedValueOnce(noAnswer);
      answerGets({ "/institutional-vehicles": found });
      await user.click(
        await screen.findByRole("button", { name: "Desativar veículo" }),
      );
      expect(await screen.findByText(message)).toBeVisible();
      if (_case !== "gone") {
        // In view even when the vehicle is at the end of a long list.
        expect(screen.getByRole("alert")).toHaveClass("fixed");
        expect(screen.getByRole("button", { name: "Desativar" })).toHaveFocus();
      }
      expect(api.delete).toHaveBeenCalledOnce();
    });
  });
});
