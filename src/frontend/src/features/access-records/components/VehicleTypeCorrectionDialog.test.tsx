import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AxiosError, AxiosHeaders } from "axios";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { api } from "../../../services/api";
import { checkTimeoutMs } from "../../../services/writeOutcome";
import { expectNoSeriousAccessibilityViolations } from "../../../test/accessibility";
import { selectFieldOption } from "../../../test/selectField";
import { clickAndWaitInVain } from "../../../test/silentClick";
import { VehicleTypeCorrectionDialog } from "./VehicleTypeCorrectionDialog";

vi.mock("../../../services/api", () => ({ api: { put: vi.fn() } }));

const reason = "Tipo fictício errado na entrada";

function refusal(status: number, errors?: Record<string, string[]>) {
  const headers = new AxiosHeaders();
  return new AxiosError("refused", "ERR_BAD_REQUEST", undefined, undefined, {
    config: { headers },
    data: errors ? { errors, message: "Conflito fictício." } : {},
    headers: {},
    status,
    statusText: "",
  });
}

const networkFailure = () => new AxiosError("offline", "ERR_NETWORK");

function renderDialog(vehicleType: string | null = "Van") {
  const actions = {
    onClose: vi.fn(),
    onCorrected: vi.fn(),
    onReload: vi.fn<() => Promise<{ vehicleType: string | null } | null>>(),
  };
  const view = render(
    <MemoryRouter>
      <VehicleTypeCorrectionDialog
        {...actions}
        returnFocusTo={null}
        vehicle={{ plate: "REC1A23", vehicleId: 33, vehicleType }}
      />
    </MemoryRouter>,
  );
  return { ...actions, ...view, user: userEvent.setup() };
}

const typeField = () => screen.getByRole("combobox", { name: "Tipo correto" });
const reasonField = () => screen.getByLabelText("Motivo da correção");
const submitButton = () =>
  screen.getByRole("button", { name: "Corrigir tipo" });

async function fillAndSend(user: ReturnType<typeof userEvent.setup>) {
  await selectFieldOption(user, typeField(), "Automóvel");
  await user.type(reasonField(), `  ${reason} `);
  await user.click(submitButton());
}

function expectKeptValues() {
  expect(typeField()).toHaveTextContent("Automóvel");
  expect(reasonField()).toHaveValue(`  ${reason} `);
  expect(submitButton()).toBeEnabled();
}

describe("VehicleTypeCorrectionDialog", () => {
  beforeEach(() => {
    vi.mocked(api.put).mockReset();
  });

  it("explains the reach of the correction and asks for no personal data", async () => {
    const { container } = renderDialog(null);
    expect(screen.getByText("não informado")).toBeVisible();
    expect(screen.getByText(/Os acessos anteriores/)).toHaveTextContent(
      "Os acessos anteriores e os relatórios também passam a mostrar o novo tipo.",
    );
    expect(reasonField()).toHaveAccessibleDescription(
      /Não escreva nome, documento ou outro dado pessoal/,
    );
    await expectNoSeriousAccessibilityViolations(container);
  });

  it("sends the type on screen and the trimmed values only once", async () => {
    let answer: ((value: unknown) => void) | undefined;
    vi.mocked(api.put).mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const { onClose, onCorrected, user } = renderDialog();
    await selectFieldOption(user, typeField(), "Automóvel");
    await user.type(reasonField(), `  ${reason} `);
    await user.dblClick(submitButton());

    expect(vi.mocked(api.put).mock.calls).toEqual([
      [
        "/vehicles/33/type",
        { currentVehicleType: "Van", reason, vehicleType: "Automóvel" },
      ],
    ]);
    expect(screen.getByRole("button", { name: "Corrigindo…" })).toBeDisabled();
    await user.keyboard("{Escape}");
    expect(onClose).not.toHaveBeenCalled();

    answer?.({ data: { vehicleId: 33, vehicleType: "Automóvel" } });
    await waitFor(() => expect(onCorrected).toHaveBeenCalledWith("Automóvel"));
  });

  it("sends null for an empty type and the typed name of another type", async () => {
    vi.mocked(api.put).mockResolvedValue({
      data: { vehicleId: 33, vehicleType: "Retroescavadeira" },
    });
    const { onCorrected, user } = renderDialog("  ");
    await selectFieldOption(user, typeField(), "Outro");
    await user.type(reasonField(), reason);
    await user.click(submitButton());
    const custom = screen.getByLabelText("Outro tipo de veículo");
    expect(custom).toHaveFocus();
    expect(custom).toHaveAccessibleDescription(
      "Informe o tipo correto do veículo.",
    );
    await user.type(custom, " Retroescavadeira ");
    await user.click(submitButton());

    await waitFor(() => expect(onCorrected).toHaveBeenCalled());
    expect(vi.mocked(api.put).mock.calls).toEqual([
      [
        "/vehicles/33/type",
        { currentVehicleType: null, reason, vehicleType: "Retroescavadeira" },
      ],
    ]);
  });

  it("takes the person to the first field that is missing", async () => {
    const { user } = renderDialog();
    await user.click(submitButton());
    expect(typeField()).toHaveFocus();
    expect(typeField()).toHaveAccessibleDescription(
      "Informe o tipo correto do veículo.",
    );

    await selectFieldOption(user, typeField(), "Van");
    await user.type(reasonField(), "curto");
    await user.click(submitButton());
    expect(
      screen.getByText("Escolha um tipo diferente do que já está gravado."),
    ).toBeVisible();
    await selectFieldOption(user, typeField(), "Automóvel");
    await user.click(submitButton());
    expect(reasonField()).toHaveFocus();
    expect(reasonField()).toHaveAccessibleDescription(/10 a 500 caracteres\.$/);
    expect(api.put).not.toHaveBeenCalled();
  });

  it.each([
    ["vehicleType", "Tipo fictício recusado.", typeField],
    ["reason", "Motivo fictício recusado.", reasonField],
  ])("shows the server refusal at %s", async (key, message, field) => {
    vi.mocked(api.put).mockRejectedValue(refusal(400, { [key]: [message] }));
    const { user } = renderDialog();
    await fillAndSend(user);
    expect(await screen.findByText(message)).toBeVisible();
    await waitFor(() => expect(field()).toHaveFocus());
    expectKeptValues();
    expect(api.put).toHaveBeenCalledOnce();
  });

  it.each([
    [400, "Revise os dados informados"],
    [401, "Sua sessão não é mais válida"],
    [403, "não possui permissão"],
    [404, "Este veículo não foi encontrado"],
    [429, "Muitas tentativas"],
  ])(
    "keeps the values on a %i without another request",
    async (status, text) => {
      vi.mocked(api.put).mockRejectedValue(refusal(status));
      const { onCorrected, user } = renderDialog();
      await fillAndSend(user);
      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent(text);
      expect(alert).toHaveFocus();
      expect(
        screen.queryByRole("button", { name: "Conferir tipo gravado" }),
      ).not.toBeInTheDocument();
      expectKeptValues();
      expect(onCorrected).not.toHaveBeenCalled();
      expect(api.put).toHaveBeenCalledOnce();
    },
  );

  it.each([
    [
      "O veículo é da frota. Corrija o tipo no cadastro da frota.",
      "Abrir cadastro da frota",
      "/frota",
    ],
    [
      "O veículo está em um acesso aberto que ocupa uma vaga de evento por tipo. Registre a saída antes de corrigir o tipo.",
      "Ver acesso aberto",
      "/acessos/abertos",
    ],
  ])("points to the screen that solves: %s", async (text, link, path) => {
    vi.mocked(api.put).mockRejectedValue(refusal(409, { vehicle: [text] }));
    const { user } = renderDialog();
    await fillAndSend(user);
    expect(await screen.findByRole("alert")).toHaveTextContent(text);
    expect(screen.getByRole("link", { name: link })).toHaveAttribute(
      "href",
      path,
    );
    expectKeptValues();
  });

  it("shows an unknown vehicle refusal without a shortcut", async () => {
    vi.mocked(api.put).mockRejectedValue(
      refusal(409, { vehicle: ["Recusa fictícia nova."] }),
    );
    const { user } = renderDialog();
    await fillAndSend(user);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Recusa fictícia nova.",
    );
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("gives up on a reload that never answers and keeps what was typed", async () => {
    vi.mocked(api.put).mockRejectedValueOnce(networkFailure());
    const { onReload, user } = renderDialog();
    onReload.mockReturnValue(new Promise(() => {}));
    await fillAndSend(user);
    const reload = await screen.findByRole("button", {
      name: "Conferir tipo gravado",
    });
    await clickAndWaitInVain(reload, checkTimeoutMs);
    expectKeptValues();
    expect(api.put).toHaveBeenCalledOnce();
  });

  it("compares the stored type after a stale correction and sends only when asked", async () => {
    vi.mocked(api.put).mockRejectedValueOnce(
      refusal(409, {
        currentVehicleType: ["O tipo do veículo mudou depois da consulta."],
      }),
    );
    const { onCorrected, onReload, user } = renderDialog();
    onReload.mockResolvedValue({ vehicleType: "Caminhonete" });
    await fillAndSend(user);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "mudou depois da consulta",
    );
    await user.dblClick(
      screen.getByRole("button", { name: "Conferir tipo gravado" }),
    );

    const comparison = await screen.findByRole("status");
    expect(comparison).toHaveTextContent(
      "O tipo gravado agora é Caminhonete. A tela mostrava Van.",
    );
    expect(comparison).toHaveFocus();
    expect(onReload).toHaveBeenCalledOnce();
    expect(api.put).toHaveBeenCalledOnce();
    expectKeptValues();

    vi.mocked(api.put).mockResolvedValueOnce({
      data: { vehicleId: 33, vehicleType: "Automóvel" },
    });
    await user.click(submitButton());
    await waitFor(() => expect(onCorrected).toHaveBeenCalledWith("Automóvel"));
    expect(api.put).toHaveBeenLastCalledWith("/vehicles/33/type", {
      currentVehicleType: "Caminhonete",
      reason,
      vehicleType: "Automóvel",
    });
  });

  it.each([
    ["network", networkFailure()],
    ["server", refusal(500)],
    ["contract", new Error("contract")],
  ])("does not claim a result after a %s failure", async (_, failure) => {
    vi.mocked(api.put).mockRejectedValue(failure);
    const { onReload, user } = renderDialog();
    onReload.mockResolvedValue({ vehicleType: "Automóvel" });
    await fillAndSend(user);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível confirmar se o tipo foi corrigido.",
    );
    expectKeptValues();
    await user.click(
      screen.getByRole("button", { name: "Conferir tipo gravado" }),
    );
    expect(await screen.findByRole("status")).toHaveTextContent(
      "O tipo gravado já é Automóvel. Não é preciso enviar de novo.",
    );
    expect(api.put).toHaveBeenCalledOnce();
  });

  it.each([
    [{ vehicleType: "Van" }, "O tipo gravado continua Van."],
    [{ vehicleType: null }, "O tipo gravado agora é não informado."],
    [null, "O veículo não aparece mais nesta lista."],
  ])("describes the consulted vehicle %j", async (found, text) => {
    vi.mocked(api.put).mockRejectedValue(refusal(409));
    const { onReload, user } = renderDialog();
    onReload.mockResolvedValue(found);
    await fillAndSend(user);
    await user.click(
      await screen.findByRole("button", { name: "Conferir tipo gravado" }),
    );
    expect(await screen.findByText(text, { exact: false })).toBeVisible();
  });

  it("allows another consultation when the first one fails", async () => {
    vi.mocked(api.put).mockRejectedValue(networkFailure());
    const { onReload, user } = renderDialog(null);
    onReload.mockRejectedValueOnce(networkFailure());
    onReload.mockResolvedValueOnce({ vehicleType: "Moto" });
    await fillAndSend(user);
    await user.click(
      await screen.findByRole("button", { name: "Conferir tipo gravado" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível conectar ao sistema.",
    );
    await user.click(
      screen.getByRole("button", { name: "Conferir tipo gravado" }),
    );
    expect(await screen.findByRole("status")).toHaveTextContent(
      "agora é Moto. A tela mostrava não informado.",
    );
  });

  it("closes the open list with Escape before it closes the dialog", async () => {
    const { onClose, user } = renderDialog();
    await user.type(reasonField(), reason);
    await user.click(typeField());
    await screen.findAllByRole("option");
    await user.keyboard("{Escape}");
    await waitFor(() =>
      expect(screen.queryByRole("option")).not.toBeInTheDocument(),
    );
    expect(onClose).not.toHaveBeenCalled();
    expect(reasonField()).toHaveValue(reason);
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledOnce();
  });
});
