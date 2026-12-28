import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { Link, MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { expectNoSeriousAccessibilityViolations } from "../../../test/accessibility";
import {
  closeAccessRecord,
  extendExitDeadline,
  readOpenAccess,
} from "../services/accessRecordsService";
import { announceClosure } from "../model/accessClosure";
import type { AccessRecord } from "../types";
import { ExitDeadlineAlert, ExitDeadlineMonitor } from "./ExitDeadlineAlert";
import { unsentRequest } from "../../../test/unsentRequest";

vi.mock("../services/accessRecordsService", () => ({
  closeAccessRecord: vi.fn(),
  exceptionallyCloseAccessRecord: vi.fn(),
  extendExitDeadline: vi.fn(),
  readOpenAccess: vi.fn(),
}));

const exitDeadlineAtUtc = "2026-12-01T12:10:00.123Z";
const deadline = Date.parse(exitDeadlineAtUtc);
const minute = 60_000;
const record: AccessRecord = {
  id: 1,
  vehicleId: 1,
  personId: 1,
  plate: "ABC1D23",
  driverName: "Condutor Fictício",
  categoryName: "Visitante",
  objective: "Embarque ou desembarque",
  entryAtUtc: "2026-12-01T12:00:00Z",
  exitDeadlineAtUtc,
  exitAtUtc: null,
  status: "Aberto",
  createdById: 1,
  updatedById: null,
  observation: null,
};
const later = (id: number, plate: string, minutes: number): AccessRecord => ({
  ...record,
  exitDeadlineAtUtc: new Date(deadline + minutes * minute).toISOString(),
  id,
  plate,
});

function setScreen(wide: boolean) {
  vi.stubGlobal("matchMedia", () => ({
    addEventListener: vi.fn(),
    matches: wide,
    removeEventListener: vi.fn(),
  }));
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("ExitDeadlineAlert", () => {
  function renderAlert(
    overrides: Partial<ComponentProps<typeof ExitDeadlineAlert>["access"]> = {},
    onOpenAccessPage = false,
  ) {
    const access = {
      closingId: null,
      isRefreshing: false,
      lastUpdatedAt: new Date(0),
      queryError: null,
      records: [record],
      refresh: vi.fn().mockResolvedValue([]),
      serverTime: deadline,
      status: "ready" as const,
      ...overrides,
    };
    const extension = {
      clear: vi.fn(),
      extend: vi.fn(),
      feedback: null,
      pendingId: null,
    };
    const alert = (changes: Partial<typeof access> = {}) => (
      <MemoryRouter>
        <ExitDeadlineAlert
          access={{ ...access, ...changes }}
          extension={extension}
          onExit={vi.fn()}
          onOpenAccessPage={onOpenAccessPage}
        />
      </MemoryRouter>
    );
    const view = render(alert());
    return {
      access,
      update: (changes: Partial<typeof access>) =>
        view.rerender(alert(changes)),
    };
  }

  it.each([
    ["behind", -6 * 60],
    ["ahead", 6 * 60],
  ])(
    "rechecks at the deadline of the server with the device clock %s",
    (_, wrongMinutes) => {
      vi.useFakeTimers();
      vi.setSystemTime(deadline + wrongMinutes * minute);
      const { access, update } = renderAlert({ serverTime: deadline - 1000 });
      const region = screen.getByRole("status");
      expect(region).toBeEmptyDOMElement();
      act(() => vi.advanceTimersByTime(999));
      expect(access.refresh).not.toHaveBeenCalled();
      act(() => vi.advanceTimersByTime(1));
      expect(access.refresh).toHaveBeenCalledOnce();
      expect(region).toBeEmptyDOMElement();
      update({ serverTime: deadline });
      expect(region).toHaveTextContent("1 veículo passou do prazo");
      expect(region).toHaveTextContent("Avise um vigilante em ronda.");
    },
  );

  it("identifies the vehicle and says for how long the deadline has passed", () => {
    renderAlert({ serverTime: deadline + 7 * minute });
    const vehicle = screen.getByRole("listitem");
    expect(vehicle).toHaveTextContent("ABC1D23");
    expect(vehicle).toHaveTextContent("Condutor Fictício");
    expect(vehicle).toHaveTextContent("Entrou às 09:00.");
    expect(vehicle).toHaveTextContent("Prazo passou há 7 min.");
    expect(document.body).not.toHaveTextContent(
      /infração|irregular|multa|não autorizad/i,
    );
  });

  it("ignores accesses without a deadline, still in time or already closed", () => {
    renderAlert({
      records: [
        { ...record, categoryName: "Mototáxi", exitDeadlineAtUtc: null },
        later(2, "DEF1A23", 1),
        { ...record, id: 3, status: "Encerrado", exitAtUtc: exitDeadlineAtUtc },
      ],
    });
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    expect(screen.queryByRole("listitem")).not.toBeInTheDocument();
  });

  describe("with several vehicles", () => {
    const records = [
      later(4, "GHI1A23", 3),
      later(2, "DEF1A23", 1),
      record,
      later(5, "JKL1A23", 4),
    ];
    const serverTime = deadline + 10 * minute;
    const plates = () =>
      screen
        .getAllByRole("listitem")
        .map((item) => item.querySelector(".vehicle-plate")?.textContent);

    it("shows the oldest deadlines first and how many are left", () => {
      setScreen(true);
      renderAlert({ records, serverTime });
      expect(plates()).toEqual(["ABC1D23", "DEF1A23", "GHI1A23"]);
      expect(screen.getByRole("status")).toHaveTextContent(
        "4 veículos passaram do prazo",
      );
      expect(screen.getByText("E mais 1.")).toBeInTheDocument();
      expect(
        screen.getByRole("link", { name: "Resolver em Acessos em aberto" }),
      ).toHaveAttribute("href", "/acessos/abertos");
    });

    it("shows only one on a phone", () => {
      setScreen(false);
      renderAlert({ records, serverTime });
      expect(plates()).toEqual(["ABC1D23"]);
      expect(screen.getByText("E mais 3.")).toBeInTheDocument();
    });

    it("does not link to the page where the person already is", () => {
      setScreen(false);
      renderAlert({ records, serverTime }, true);
      expect(screen.queryByRole("link")).not.toBeInTheDocument();
      expect(
        screen.getByText(/Já saiu e ninguém registrou\? Marque isso na lista/),
      ).toBeInTheDocument();
    });
  });

  it("does not change the announced text while only the minutes pass", () => {
    const { update } = renderAlert();
    const announced = screen.getByRole("status").textContent;
    update({ serverTime: deadline + 5 * minute });
    expect(screen.getByRole("listitem")).toHaveTextContent("há 5 min");
    expect(screen.getByRole("status")).toHaveTextContent(announced ?? "");
    expect(screen.getByRole("status").textContent).toBe(announced);
    update({ records: [{ ...record, id: 2, plate: "DEF1A23" }] });
    expect(screen.getByRole("status")).toHaveTextContent("DEF1A23");
  });

  it("withdraws the vehicles after a failure and recovers with an answer", () => {
    const { update } = renderAlert();
    const region = screen.getByRole("status");
    update({ queryError: "Falha" });
    expect(region).toHaveTextContent("Monitoramento indisponível");
    expect(screen.queryByRole("listitem")).not.toBeInTheDocument();
    update({});
    expect(region).toHaveTextContent("1 veículo passou do prazo");
  });

  it("claims nothing without the server time, unless there is no deadline", () => {
    const { update } = renderAlert({ serverTime: null });
    const region = screen.getByRole("status");
    expect(region).toHaveTextContent("Não foi possível conferir os prazos");
    expect(screen.queryByRole("listitem")).not.toBeInTheDocument();
    update({ records: [{ ...record, exitDeadlineAtUtc: null }] });
    expect(region).toBeEmptyDOMElement();
  });

  it("pauses in a hidden tab, checks on return, and waits for the running request", () => {
    vi.useFakeTimers();
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    const { access, update } = renderAlert();
    act(() => vi.advanceTimersByTime(60_000));
    expect(access.refresh).not.toHaveBeenCalled();
    hidden.mockReturnValue(false);
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    expect(access.refresh).toHaveBeenCalledOnce();
    update({ isRefreshing: true });
    act(() => vi.advanceTimersByTime(60_000));
    expect(access.refresh).toHaveBeenCalledOnce();
  });

  it("keeps the focus in the notice when the focused vehicle is taken away", () => {
    const second = later(2, "DEF1A23", 1);
    const serverTime = deadline + 2 * minute;
    const { update } = renderAlert({ records: [record, second], serverTime });
    screen.getByRole("button", { name: /Registrar saída de ABC1D23/ }).focus();
    update({ records: [second], serverTime });
    expect(document.activeElement).toContainElement(screen.getByRole("status"));
    expect(document.body).not.toHaveFocus();
  });
});

describe("ExitDeadlineMonitor", () => {
  const extended = {
    ...record,
    exitDeadlineAtUtc: "2026-12-01T12:21:00.123Z",
  };
  const answer = (records: AccessRecord[]) =>
    Promise.resolve({ records, serverTime: deadline + minute });
  const apiError = (status: number, data: unknown = {}, headers = {}) => ({
    isAxiosError: true,
    response: { data, headers, status },
  });

  beforeEach(() => {
    vi.mocked(closeAccessRecord).mockReset();
    vi.mocked(extendExitDeadline).mockReset();
    vi.mocked(readOpenAccess)
      .mockReset()
      .mockImplementation(() => answer([record]));
  });

  function renderMonitor() {
    const user = userEvent.setup();
    const view = render(
      <MemoryRouter initialEntries={["/visao-geral"]}>
        <ExitDeadlineMonitor />
        <Link to="/acessos/historico">Histórico</Link>
        <input aria-label="Outro campo" />
      </MemoryRouter>,
    );
    return { ...view, user };
  }

  async function giveMoreTime(user: ReturnType<typeof userEvent.setup>) {
    await user.click(
      await screen.findByRole("button", { name: "Dar mais tempo a ABC1D23" }),
    );
    const options = screen.getByRole("group", {
      name: "Mais tempo para ABC1D23",
    });
    expect(
      within(options)
        .getAllByRole("button")
        .map((option) => option.textContent),
    ).toEqual(["+ 5 min", "+ 10 min", "+ 15 min"]);
    await user.click(within(options).getByRole("button", { name: "+ 10 min" }));
  }

  it("gives more time once, from the deadline on the screen", async () => {
    let finish!: (value: typeof extended) => void;
    vi.mocked(extendExitDeadline).mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const { container, user } = renderMonitor();
    await giveMoreTime(user);
    await expectNoSeriousAccessibilityViolations(container);

    for (const button of screen.getAllByRole("button"))
      expect(button).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "+ 5 min" }));
    expect(extendExitDeadline).toHaveBeenCalledExactlyOnceWith(1, {
      expectedExitDeadlineAtUtc: exitDeadlineAtUtc,
      minutes: 10,
    });

    vi.mocked(readOpenAccess).mockImplementation(() => answer([extended]));
    finish(extended);
    const message = await screen.findByText(
      "ABC1D23 tem mais 10 minutos, até 09:21.",
    );
    // The focus moves in an effect, right after the message is on the screen.
    await waitFor(() =>
      expect(message.closest('[role="status"]')).toHaveFocus(),
    );
    expect(screen.queryByRole("listitem")).not.toBeInTheDocument();
    expect(readOpenAccess).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["typing", () => screen.getByLabelText("Outro campo")],
    ["on a link", () => screen.getByRole("link", { name: "Histórico" })],
  ])("leaves the focus with who is already %s", async (_, target) => {
    let finish!: (value: typeof extended) => void;
    vi.mocked(extendExitDeadline).mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const { user } = renderMonitor();
    await giveMoreTime(user);
    act(() => target().focus());
    finish(extended);
    await screen.findByText(/tem mais 10 minutos/);
    expect(target()).toHaveFocus();
  });

  it.each([
    [
      "a deadline changed by others",
      apiError(409, { code: "ExitDeadlineChanged" }),
      [{ ...record, exitDeadlineAtUtc: "2026-12-01T12:30:00.123Z" }],
      "O prazo de ABC1D23 mudou e agora vai até 09:30.",
    ],
    [
      "a closed access",
      apiError(409, { code: "AccessClosed" }),
      [],
      "ABC1D23 não está mais entre os acessos em aberto.",
    ],
    [
      "an access without a deadline",
      apiError(409, { code: "AccessWithoutExitDeadline" }),
      [{ ...record, exitDeadlineAtUtc: null }],
      "ABC1D23 não tem mais prazo de saída.",
    ],
    [
      "an unknown access",
      apiError(404),
      [],
      "ABC1D23 não está mais entre os acessos em aberto.",
    ],
    [
      "a refused profile",
      apiError(403),
      [record],
      "Seu perfil não possui permissão para realizar esta ação.",
    ],
    [
      "too many requests",
      apiError(429, {}, { "retry-after": "30" }),
      [record],
      "Muitas tentativas em pouco tempo. Aguarde 30 segundos e tente novamente.",
    ],
    [
      "a request that was not sent",
      unsentRequest(),
      [record],
      "Não foi possível renovar sua sessão agora e o pedido não foi feito.",
    ],
    [
      "a lost answer of a change that was not saved",
      { code: "ERR_NETWORK", isAxiosError: true },
      [record],
      "O prazo de ABC1D23 não mudou. Tente de novo se ainda precisar.",
    ],
    [
      "a lost answer of a change that was saved",
      { code: "ERR_NETWORK", isAxiosError: true },
      [extended],
      "O prazo de ABC1D23 mudou e agora vai até 09:21.",
    ],
  ])(
    "consults again after %s and never repeats by itself",
    async (_, error, records, message) => {
      vi.mocked(extendExitDeadline).mockRejectedValue(error);
      const { user } = renderMonitor();
      await screen.findByRole("listitem");
      vi.mocked(readOpenAccess).mockImplementation(() => answer(records));
      await giveMoreTime(user);
      expect(await screen.findByRole("alert")).toHaveTextContent(message);
      expect(readOpenAccess).toHaveBeenCalledTimes(2);
      expect(extendExitDeadline).toHaveBeenCalledOnce();
    },
  );

  it("uses the newest list when another update starts during the consultation", async () => {
    vi.mocked(extendExitDeadline).mockRejectedValue(apiError(409));
    const { user } = renderMonitor();
    await screen.findByRole("listitem");
    let answerOld!: (value: Awaited<ReturnType<typeof answer>>) => void;
    vi.mocked(readOpenAccess)
      .mockImplementationOnce(
        () => new Promise((resolve) => (answerOld = resolve)),
      )
      .mockImplementation(() => answer([extended]));
    await giveMoreTime(user);
    await waitFor(() => expect(readOpenAccess).toHaveBeenCalledTimes(2));
    act(() => void announceClosure({}));
    await act(async () =>
      answerOld({ records: [record], serverTime: deadline }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "O prazo de ABC1D23 mudou e agora vai até 09:21.",
    );
  });

  it("recovers alone from a consultation that never answered", async () => {
    vi.useFakeTimers();
    vi.mocked(readOpenAccess).mockRejectedValueOnce({
      code: "ECONNABORTED",
      isAxiosError: true,
    });
    render(
      <MemoryRouter>
        <ExitDeadlineMonitor />
      </MemoryRouter>,
    );
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(screen.getByRole("status")).toHaveTextContent(
      "Monitoramento indisponível",
    );
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(readOpenAccess).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("listitem")).toHaveTextContent("ABC1D23");
  });

  it("offers no repetition while the new consultation also fails", async () => {
    const offline = { code: "ERR_NETWORK", isAxiosError: true };
    vi.mocked(extendExitDeadline).mockRejectedValue(offline);
    const { user } = renderMonitor();
    await screen.findByRole("listitem");
    vi.mocked(readOpenAccess).mockRejectedValue(offline);
    await giveMoreTime(user);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível confirmar o prazo de ABC1D23.",
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "Monitoramento indisponível",
    );
    expect(
      screen.queryByRole("button", { name: /Dar mais tempo/ }),
    ).not.toBeInTheDocument();
  });

  it("registers the exit after the usual confirmation", async () => {
    vi.mocked(closeAccessRecord).mockResolvedValue({
      ...record,
      status: "Encerrado",
    });
    const { user } = renderMonitor();
    await user.click(
      await screen.findByRole("button", {
        name: "Registrar saída de ABC1D23, condutor Condutor Fictício",
      }),
    );
    expect(closeAccessRecord).not.toHaveBeenCalled();
    expect(
      screen.getByRole("dialog", { name: "Registrar saída?" }),
    ).toHaveTextContent("ABC1D23");
    vi.mocked(readOpenAccess).mockImplementation(() => answer([]));
    await user.dblClick(
      screen.getByRole("button", { name: "Confirmar saída" }),
    );

    const notice = await screen.findByText(
      "Saída do veículo ABC1D23 registrada com sucesso.",
    );
    expect(closeAccessRecord).toHaveBeenCalledExactlyOnceWith(1);
    await waitFor(() =>
      expect(notice.closest('[role="status"]')).toHaveFocus(),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("listitem")).not.toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: "Histórico" }));
    expect(notice).not.toBeInTheDocument();
  });

  it("keeps the dialog and its reason when the exit is refused", async () => {
    vi.mocked(closeAccessRecord).mockRejectedValue(
      apiError(409, { message: "O registro de acesso já foi encerrado." }),
    );
    const { user } = renderMonitor();
    await user.click(
      await screen.findByRole("button", { name: /Registrar saída de/ }),
    );
    await user.click(screen.getByRole("button", { name: "Confirmar saída" }));
    expect(
      within(screen.getByRole("dialog")).getByRole("alert"),
    ).toHaveTextContent("O registro de acesso já foi encerrado.");
    expect(closeAccessRecord).toHaveBeenCalledOnce();
  });
});
