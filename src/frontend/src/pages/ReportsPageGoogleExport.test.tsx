import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AxiosError, AxiosHeaders } from "axios";
import { StrictMode } from "react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const navigate = vi.hoisted(() => vi.fn());
vi.mock("../services/api", () => ({ api: { get: vi.fn(), post: vi.fn() } }));
vi.mock(
  "../features/administrative-reports/utils/googleAuthorization",
  async (importOriginal) => {
    const original =
      await importOriginal<
        typeof import("../features/administrative-reports/utils/googleAuthorization")
      >();
    return {
      ...original,
      goToGoogle: (url: string) => original.goToGoogle(url, navigate),
    };
  },
);

import { SessionContext } from "../features/authentication/session/SessionContext";
import type { SessionContextValue } from "../features/authentication/session/SessionContext";
import type { ProfileName } from "../features/authentication/types";
import { getLoginDestination } from "../routes/loginDestination";
import { ProfileRoute } from "../routes/ProfileRoute";
import { ProtectedRoute } from "../routes/ProtectedRoute";
import { api } from "../services/api";
import { expectNoSeriousAccessibilityViolations } from "../test/accessibility";
import { unsentRequest } from "../test/unsentRequest";
import { ReportsPage } from "./ReportsPage";

const googleUrl =
  "https://accounts.google.com/o/oauth2/v2/auth?state=fictitious";
const email = "transporte.ficticio@example.test";
const request = {
  report: "institutional-fleet",
  from: "2026-10-01",
  to: "2026-10-15",
  plate: "ABC",
  driverName: "Pessoa Fictícia",
  categoryName: null,
  vehicleIdentification: null,
  status: "Concluido",
};
const restoredBody = {
  from: "2026-10-01",
  to: "2026-10-15",
  plate: "ABC",
  driverName: "Pessoa Fictícia",
  status: "Concluido",
};

let confirmation: unknown;
let failConfirmation = false;

function httpError(status: number, data: unknown = {}, headers = {}) {
  const config = { headers: new AxiosHeaders() };
  return new AxiosError("refused", "ERR_BAD_REQUEST", config, null, {
    config,
    data,
    headers,
    status,
    statusText: "",
  });
}
const problem = (code: string) =>
  new Blob([JSON.stringify({ code })], { type: "application/problem+json" });
const pdf = () => ({
  data: new Blob(["pdf"], { type: "application/pdf" }),
  headers: {
    "content-type": "application/pdf",
    "content-disposition": 'attachment; filename="frota.pdf"',
  },
});
const calls = (method: "get" | "post", url: string) =>
  vi.mocked(api[method]).mock.calls.filter(([path]) => path === url);
const sentBody = (call: unknown[]) => JSON.parse(JSON.stringify(call[1]));

function session(
  profileName: ProfileName,
  status: SessionContextValue["status"] = "authenticated",
): SessionContextValue {
  return {
    completePasswordChange: vi.fn(),
    expiresAtUtc: null,
    login: vi.fn(),
    logout: vi.fn(),
    restoreExternalSession: vi.fn(),
    sessionEndReason: null,
    sessionNotice: null,
    status,
    user:
      status === "authenticated"
        ? { id: 2, email, profileName, requiresPasswordChange: false }
        : null,
  };
}

const visited: string[] = [];
function Address() {
  const { pathname, search, state } = useLocation();
  const address = pathname + search;
  if (visited.at(-1) !== address) visited.push(address);
  return (
    <output aria-label="Endereço">
      {address}
      {pathname === "/login" && ` de ${state.from.pathname}`}
    </output>
  );
}

function app(value: SessionContextValue, path: string) {
  return (
    <StrictMode>
      <SessionContext.Provider value={value}>
        <MemoryRouter initialEntries={[path]}>
          <Address />
          <Routes>
            <Route element={<p>Entrar</p>} path="/login" />
            <Route element={<ProtectedRoute />}>
              <Route element={<ProfileRoute />}>
                <Route element={<ReportsPage />} path="/relatorios" />
              </Route>
            </Route>
          </Routes>
        </MemoryRouter>
      </SessionContext.Provider>
    </StrictMode>
  );
}
const open = (path = "/relatorios", profile: ProfileName = "SetorTransporte") =>
  render(app(session(profile), path));

describe("Google confirmation of the PDF export", () => {
  let click: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    visited.length = 0;
    failConfirmation = false;
    confirmation = {
      method: "google",
      status: "none",
      expiresAtUtc: null,
      request: null,
    };
    vi.mocked(api.get).mockImplementation(async (url) => {
      if (url === "/reports/pdf-confirmation") {
        if (failConfirmation) throw new AxiosError("offline", "ERR_NETWORK");
        return { data: confirmation };
      }
      return {
        data: {
          items: [],
          page: 1,
          pageSize: 25,
          totalCount: 0,
          totalPages: 0,
          from: "2026-10-01",
          to: "2026-10-15",
          timeZoneId: "America/Recife",
        },
      };
    });
    vi.mocked(api.post).mockResolvedValue({
      data: {
        authorizationUrl: googleUrl,
        expiresAtUtc: "2026-10-15T12:00:00Z",
      },
    });
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: vi.fn(() => "blob:report"),
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      value: vi.fn(),
    });
    click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);
  });
  afterEach(() => {
    click.mockRestore();
    window.history.replaceState(null, "", "/");
  });

  const returned = (status: string) => {
    confirmation = {
      method: "google",
      status,
      expiresAtUtc: "2026-10-15T12:00:00Z",
      request,
    };
  };

  async function openDialog(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByRole("button", { name: "Baixar PDF" }));
    return screen.findByRole("dialog", { name: "Baixar PDF" });
  }

  it("shows what will be downloaded and sends the same filters once", async () => {
    const user = userEvent.setup();
    const { container } = open();
    await user.type(await screen.findByLabelText("Placa"), "ABC");
    const dialog = await openDialog(user);

    // The typed filter is applied, so the file matches the screen.
    await waitFor(() =>
      expect(
        calls("get", "/reports/vehicle-movements").at(-1)?.[1],
      ).toMatchObject({ params: { plate: "ABC" } }),
    );
    expect(dialog).toHaveTextContent("Movimentações gerais");
    expect(dialog).toHaveTextContent("Planilha nº 02");
    expect(dialog).toHaveTextContent("Placa: ABC");
    expect(dialog).toHaveTextContent(email);
    expect(within(dialog).queryByLabelText(/senha/i)).not.toBeInTheDocument();
    await expectNoSeriousAccessibilityViolations(container);

    await user.dblClick(
      within(dialog).getByRole("button", { name: "Continuar com o Google" }),
    );
    await waitFor(() =>
      expect(navigate).toHaveBeenCalledExactlyOnceWith(googleUrl),
    );
    const starts = calls("post", "/reports/vehicle-movements/pdf/confirmation");
    expect(starts).toHaveLength(1);
    expect(sentBody(starts[0])).toEqual({
      from: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      to: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      plate: "ABC",
    });
    expect(
      screen.getByRole("button", { name: "Abrindo o Google…" }),
    ).toBeDisabled();
    expect(window.location.search).toBe("?exportStatus=pending");
    expect(localStorage).toHaveLength(0);
    expect(sessionStorage).toHaveLength(0);
  });

  it("releases the window when the browser brings the same page back", async () => {
    const user = userEvent.setup();
    open();
    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole("button", { name: /Continuar/ }));
    await waitFor(() => expect(navigate).toHaveBeenCalled());
    act(() => {
      window.dispatchEvent(
        Object.assign(new Event("pageshow"), { persisted: true }),
      );
    });
    expect(dialog).toHaveTextContent("não foi concluída");
    expect(
      within(dialog).getByRole("button", { name: /Continuar/ }),
    ).toHaveFocus();
    expect(window.location.search).toBe("");
  });

  it("releases the window when Google never opens", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const stop = vi.spyOn(window, "stop").mockImplementation(() => undefined);
    try {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      open();
      const dialog = await openDialog(user);
      await user.click(
        within(dialog).getByRole("button", { name: /Continuar/ }),
      );
      await waitFor(() => expect(navigate).toHaveBeenCalled());
      expect(
        within(dialog).getByRole("button", { name: "Cancelar" }),
      ).toBeDisabled();

      act(() => vi.advanceTimersByTime(15_000));

      expect(dialog).toHaveTextContent("O Google não abriu");
      expect(stop).toHaveBeenCalledOnce();
      expect(
        within(dialog).getByRole("button", { name: /Continuar/ }),
      ).toHaveFocus();
      await user.click(
        within(dialog).getByRole("button", { name: "Cancelar" }),
      );
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(window.location.search).toBe("");
    } finally {
      stop.mockRestore();
      vi.useRealTimers();
    }
  });

  it("closes with Escape and returns the focus", async () => {
    const user = userEvent.setup();
    open();
    await openDialog(user);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Baixar PDF" })).toHaveFocus(),
    );
    expect(api.post).not.toHaveBeenCalled();
  });

  it.each([
    [
      "an address outside Google",
      () =>
        vi.mocked(api.post).mockResolvedValue({
          data: {
            authorizationUrl: "https://example.test/",
            expiresAtUtc: "2026-10-15T12:00:00Z",
          },
        }),
      /não é do Google/,
    ],
    [
      "too many records",
      () =>
        vi.mocked(api.post).mockRejectedValue(
          httpError(400, {
            errors: { report: ["Reduza o período ou aplique filtros."] },
          }),
        ),
      /Reduza o período/,
    ],
    [
      "409",
      () => vi.mocked(api.post).mockRejectedValue(httpError(409)),
      /Não é possível confirmar pelo Google agora/,
    ],
    [
      "429",
      () =>
        vi
          .mocked(api.post)
          .mockRejectedValue(httpError(429, {}, { "retry-after": "60" })),
      /Aguarde 1 minuto/,
    ],
    [
      "500",
      () => vi.mocked(api.post).mockRejectedValue(httpError(500)),
      /Não foi possível abrir o Google/,
    ],
  ])("explains %s and does not leave the page", async (_, arrange, text) => {
    arrange();
    const user = userEvent.setup();
    open();
    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole("button", { name: /Continuar/ }));
    expect(await within(dialog).findByText(text)).toBeVisible();
    expect(
      within(dialog).getByRole("button", { name: /Continuar/ }),
    ).toHaveFocus();
    expect(navigate).not.toHaveBeenCalled();
    expect(api.post).toHaveBeenCalledOnce();
  });

  it("keeps the password window for the accounts that use a password", async () => {
    confirmation = { ...(confirmation as object), method: "password" };
    const user = userEvent.setup();
    open();
    await user.click(await screen.findByRole("button", { name: "Baixar PDF" }));
    expect(
      await screen.findByRole("dialog", { name: "Confirmar exportação" }),
    ).toBeVisible();
    expect(screen.getByLabelText("Senha atual")).toHaveFocus();
  });

  it("goes to the wrong period instead of asking for a confirmation", async () => {
    const user = userEvent.setup();
    open();
    const start = await screen.findByLabelText("Data inicial");
    await user.clear(start);
    await user.type(start, "2020-01-01");
    await user.click(screen.getByRole("button", { name: "Baixar PDF" }));
    expect(screen.getByRole("alert")).toHaveTextContent("31 dias");
    expect(start).toHaveFocus();
    expect(calls("get", "/reports/pdf-confirmation")).toHaveLength(0);
  });

  it("downloads once after the confirmation, with the filters kept by the server", async () => {
    returned("confirmed");
    vi.mocked(api.post).mockResolvedValue(pdf());
    const user = userEvent.setup();
    open("/relatorios?exportStatus=confirmed");

    const done = await screen.findByText("Download iniciado: frota.pdf");
    expect(done.closest('[role="status"]')).toHaveFocus();
    expect(api.post).toHaveBeenCalledOnce();
    const [exported] = calls("post", "/reports/institutional-fleet/pdf");
    expect(sentBody(exported)).toEqual(restoredBody);
    expect(click).toHaveBeenCalledOnce();
    expect(calls("get", "/reports/pdf-confirmation")).toHaveLength(1);

    // The report, period and filters are back, and the default was not searched.
    expect(screen.getByLabelText("Placa")).toHaveValue("ABC");
    expect(screen.getByLabelText("Data inicial")).toHaveValue("2026-10-01");
    expect(calls("get", "/reports/vehicle-movements")).toHaveLength(0);
    expect(screen.getByLabelText("Endereço")).toHaveTextContent(
      /^\/relatorios$/,
    );

    await user.click(screen.getByRole("button", { name: "Baixar de novo" }));
    expect(click).toHaveBeenCalledTimes(2);
    expect(api.post).toHaveBeenCalledOnce();
  });

  it.each([
    ["cancelled", /cancelada no Google/],
    ["pending", /não foi concluída/],
    ["wrong-account", new RegExp(`escolha ${email}`)],
    ["expired", /prazo da confirmação terminou/],
    ["failed", /Não foi possível confirmar pelo Google/],
  ])("trusts the server when the pass ended as %s", async (status, text) => {
    returned(status);
    const user = userEvent.setup();
    open("/relatorios?exportStatus=confirmed");
    expect(await screen.findByText(text)).toBeVisible();
    expect(api.post).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Tentar de novo" }));
    const dialog = await screen.findByRole("dialog", { name: "Baixar PDF" });
    expect(dialog).toHaveTextContent("01/10/2026 a 15/10/2026");
    expect(dialog).toHaveTextContent("Frota institucional");
  });

  it("asks to check the filters when the server no longer has them", async () => {
    open("/relatorios?exportStatus=confirmed");
    expect(
      await screen.findByText(/Confira o período e os filtros/),
    ).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Tentar de novo" }),
    ).not.toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it("says nothing when the person goes back after a finished download", async () => {
    open("/relatorios?exportStatus=pending");
    expect(await screen.findByLabelText("Placa")).toHaveValue("");
    expect(
      screen.queryByRole("button", { name: "Tentar de novo" }),
    ).not.toBeInTheDocument();
  });

  it.each([
    ["503", () => httpError(503), /vale uma única vez/, "Tentar de novo"],
    [
      "a lost answer",
      () => new AxiosError("offline", "ERR_NETWORK"),
      /A conexão falhou/,
      "Tentar de novo",
    ],
    [
      "an expired confirmation",
      () => httpError(403, problem("report_export_confirmation_expired")),
      /prazo da confirmação terminou/,
      "Tentar de novo",
    ],
    [
      "a used confirmation",
      () => httpError(403, problem("report_export_confirmation_required")),
      /já foi usada/,
      null,
    ],
    [
      "an account without permission",
      () => httpError(403, problem("report_export_reauthentication_failed")),
      /Avise o Administrador/,
      null,
    ],
    [
      "too many records",
      () =>
        httpError(
          400,
          new Blob([
            JSON.stringify({ errors: { report: ["Reduza o período."] } }),
          ]),
        ),
      /Reduza o período/,
      null,
    ],
  ])("never repeats the export after %s", async (_, error, text, action) => {
    returned("confirmed");
    vi.mocked(api.post).mockRejectedValue(error());
    open("/relatorios?exportStatus=confirmed");
    expect(
      (await screen.findByText(text)).closest('[role="alert"]'),
    ).toHaveFocus();
    expect(api.post).toHaveBeenCalledOnce();
    expect(click).not.toHaveBeenCalled();
    if (action) {
      expect(screen.getByRole("button", { name: action })).toBeVisible();
    } else {
      expect(
        screen.queryByRole("button", { name: "Tentar de novo" }),
      ).not.toBeInTheDocument();
    }
  });

  it.each([
    [
      "429",
      () => httpError(429, {}, { "retry-after": "30" }),
      /Aguarde 30 segundos/,
    ],
    ["a request that was not sent", unsentRequest, /o pedido não foi feito/],
  ])(
    "uses the same confirmation after %s, when the person asks again",
    async (_, error, text) => {
      returned("confirmed");
      vi.mocked(api.post)
        .mockRejectedValueOnce(error())
        .mockResolvedValueOnce(pdf());
      const user = userEvent.setup();
      open("/relatorios?exportStatus=confirmed");
      const alert = (await screen.findByText(text)).closest(
        '[role="alert"]',
      ) as HTMLElement;
      expect(api.post).toHaveBeenCalledOnce();
      await user.click(
        within(alert).getByRole("button", { name: "Tentar de novo" }),
      );
      expect(
        await screen.findByText("Download iniciado: frota.pdf"),
      ).toBeVisible();
      const sent = calls("post", "/reports/institutional-fleet/pdf");
      expect(sent.map(sentBody)).toEqual([restoredBody, restoredBody]);
      expect(api.post).toHaveBeenCalledTimes(2);
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    },
  );

  it("asks for a new confirmation when the filters changed after 429", async () => {
    returned("confirmed");
    vi.mocked(api.post).mockRejectedValueOnce(httpError(429));
    const user = userEvent.setup();
    open("/relatorios?exportStatus=confirmed");
    await screen.findByText(/Muitas tentativas/);
    await user.type(screen.getByLabelText("Placa"), "1");
    await user.click(screen.getByRole("button", { name: "Baixar PDF" }));
    expect(
      await screen.findByRole("dialog", { name: "Baixar PDF" }),
    ).toHaveTextContent("Placa: ABC1");
    expect(api.post).toHaveBeenCalledOnce();
  });

  it("asks before checking again when the result cannot be read", async () => {
    returned("confirmed");
    failConfirmation = true;
    vi.mocked(api.post).mockResolvedValue(pdf());
    const user = userEvent.setup();
    open("/relatorios?exportStatus=confirmed");
    const retry = await screen.findByRole("button", {
      name: "Tentar novamente",
    });
    expect(api.post).not.toHaveBeenCalled();
    failConfirmation = false;
    await user.click(retry);
    expect(
      await screen.findByText("Download iniciado: frota.pdf"),
    ).toBeVisible();
    expect(api.post).toHaveBeenCalledOnce();
  });

  it("opens the reports without the result when the person prefers", async () => {
    failConfirmation = true;
    const user = userEvent.setup();
    open("/relatorios?exportStatus=confirmed");
    await user.click(
      await screen.findByRole("button", { name: "Ver relatórios" }),
    );
    expect(await screen.findByLabelText("Placa")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Baixar PDF" }));
    expect(await screen.findByText(/Não foi possível conectar/)).toBeVisible();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("keeps the returned status while the session is restored", async () => {
    returned("confirmed");
    vi.mocked(api.post).mockResolvedValue(pdf());
    const path = "/relatorios?exportStatus=confirmed";
    const view = render(app(session("SetorTransporte", "restoring"), path));
    expect(screen.getByText("Validando sua sessão…")).toBeVisible();
    expect(api.get).not.toHaveBeenCalled();
    view.rerender(app(session("SetorTransporte"), path));
    expect(
      await screen.findByText("Download iniciado: frota.pdf"),
    ).toBeVisible();
    expect(visited).toEqual([path, "/relatorios"]);
  });

  it("ends in the login once when the session has expired", async () => {
    const path = "/relatorios?exportStatus=confirmed";
    const view = render(app(session("SetorTransporte", "restoring"), path));
    view.rerender(app(session("SetorTransporte", "unauthenticated"), path));
    expect(await screen.findByText("Entrar")).toBeVisible();
    expect(visited).toEqual([path, "/login"]);
    expect(screen.getByLabelText("Endereço")).toHaveTextContent(
      "/login de /relatorios",
    );
    expect(api.get).not.toHaveBeenCalled();
    // The new session starts at the page, without the old result.
    expect(
      getLoginDestination(session("SetorTransporte").user!, "/relatorios"),
    ).toBe("/relatorios");
  });
});
