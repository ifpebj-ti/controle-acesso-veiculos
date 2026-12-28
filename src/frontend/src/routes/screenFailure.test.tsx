import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AccessRecord } from "../features/access-records";
import { AppearanceProvider } from "../features/appearance";
import { SessionContext } from "../features/authentication/session/SessionContext";
import { api } from "../services/api";
import { expectNoSeriousAccessibilityViolations } from "../test/accessibility";
import { router } from "./index";

const crash = vi.hoisted(() => ({ login: false }));

// The file of the screen is gone, as after a new version or a network failure.
vi.mock("../pages/FleetPage", () => {
  throw new TypeError("Failed to fetch dynamically imported module");
});
vi.mock("../pages/InstitutionalDriversPage", () => {
  throw new TypeError("Failed to fetch dynamically imported module");
});
vi.mock("../pages/OpenAccessPage", () => {
  throw new TypeError("Failed to fetch dynamically imported module");
});
vi.mock("../pages/HistoryPage", () => ({
  HistoryPage: () => {
    throw new Error("Cannot read properties of undefined");
  },
}));
vi.mock("../pages/EventsPage", () => ({
  EventsPage: () => <h1>Eventos fictícios</h1>,
}));
vi.mock("../pages/LoginPage", () => ({
  LoginPage: () => {
    if (crash.login) throw new Error("Cannot read properties of undefined");
    return <h1>Entrada fictícia</h1>;
  },
}));

const overdue: AccessRecord = {
  categoryName: "Mototáxi",
  createdById: 1,
  driverName: "Condutor Fictício",
  entryAtUtc: "2026-12-01T12:00:00Z",
  exitAtUtc: null,
  exitDeadlineAtUtc: "2026-12-01T12:10:00Z",
  id: 1,
  objective: "Embarque ou desembarque",
  observation: null,
  personId: 1,
  plate: "ABC1D23",
  status: "Aberto",
  updatedById: null,
  vehicleId: 1,
};

const title = "Não foi possível mostrar esta tela";
const reload = vi.fn();

async function open(path: string, state?: unknown) {
  await act(() => router.navigate(path, { state }));
  render(
    <AppearanceProvider>
      <SessionContext.Provider
        value={{
          completePasswordChange: vi.fn(),
          expiresAtUtc: "2030-01-01T00:00:00Z",
          login: vi.fn(),
          logout: vi.fn(),
          restoreExternalSession: vi.fn(),
          sessionEndReason: null,
          status: "authenticated",
          user: {
            email: "operador@example.test",
            id: 42,
            profileName: "Porteiro",
            requiresPasswordChange: false,
          },
        }}
      >
        <RouterProvider router={router} />
      </SessionContext.Provider>
    </AppearanceProvider>,
  );
  return userEvent.setup();
}

const menuLink = (name: string) =>
  within(
    document.querySelector<HTMLElement>("#menu-lateral-desktop")!,
  ).getByRole("link", { name, hidden: true });

describe("a screen that does not open", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(api, "get").mockImplementation(async (url) => ({
      data: url === "/access-records/open" ? [overdue] : [],
      headers: { "x-server-time": "2026-12-01T12:12:00Z" },
    }));
    // jsdom does not let the real reload be replaced.
    const real = window.location;
    vi.stubGlobal(
      "location",
      new Proxy({} as Location, {
        get: (_target, key) =>
          key === "reload" ? reload : Reflect.get(real, key, real),
      }),
    );
  });
  afterEach(() => {
    crash.login = false;
    reload.mockReset();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each([
    ["does not load", "/frota"],
    ["is the list that shows the notice itself", "/acessos/abertos"],
    ["fails while drawing", "/acessos/historico"],
  ])(
    "keeps the menu and the deadline notice when it %s",
    async (_case, path) => {
      const user = await open(path);

      const alert = (
        await screen.findByRole("heading", { name: title })
      ).closest<HTMLElement>('[role="alert"]')!;
      await waitFor(() =>
        expect(within(alert).getByRole("heading")).toHaveFocus(),
      );
      expect(document.title).toBe(`${title} | DAT`);
      expect(
        await screen.findByText("1 veículo passou do prazo"),
      ).toBeInTheDocument();
      expect(screen.getAllByText(/passou do prazo$/)).toHaveLength(1);
      expect(menuLink("Eventos e autorizações")).toBeInTheDocument();
      expect(document.body).not.toHaveTextContent(
        /unexpected|failed to fetch|cannot read/i,
      );
      expect(reload).not.toHaveBeenCalled();
      await expectNoSeriousAccessibilityViolations(alert);

      await user.click(
        within(alert).getByRole("button", { name: "Recarregar a página" }),
      );
      expect(reload).toHaveBeenCalledOnce();
    },
  );

  it("does not send the person back to the list that failed", async () => {
    await open("/acessos/abertos");
    await screen.findByText("1 veículo passou do prazo");

    expect(
      screen.queryByRole("link", { name: "Resolver em Acessos em aberto" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Registrar saída de ABC1D23/ }),
    ).toBeEnabled();
    expect(
      screen.getByRole("button", { name: "Dar mais tempo a ABC1D23" }),
    ).toBeEnabled();
  });

  it("says once what was saved and keeps no plate in the browser history", async () => {
    const notice = "Entrada do veículo DEM1A23 registrada com sucesso.";
    const user = await open("/acessos/abertos", { notice, passage: {} });

    expect(await screen.findByText(notice)).toBeInTheDocument();
    await waitFor(() => expect(router.state.location.state).toBeNull());
    expect(JSON.stringify(window.history.state)).not.toContain("DEM1A23");
    expect(screen.getByText(notice)).toBeInTheDocument();

    await user.click(menuLink("Frota institucional"));
    await waitFor(() => expect(router.state.location.pathname).toBe("/frota"));
    await waitFor(() =>
      expect(screen.queryByText(notice)).not.toBeInTheDocument(),
    );
  });

  it("clears the state when the screen fails while drawing, without a loop", async () => {
    await open("/acessos/historico", {
      historyTarget: { date: "2026-12-01", plate: "DEM1A23" },
    });
    await screen.findByRole("heading", { name: title });
    await waitFor(() => expect(router.state.location.state).toBeNull());
    expect(await screen.findByRole("heading", { name: title })).toBeVisible();
  });

  it("opens another screen from the menu and gives the page its title back", async () => {
    const user = await open("/frota");
    await screen.findByRole("heading", { name: title });

    await user.click(menuLink("Eventos e autorizações"));

    const heading = await screen.findByRole("heading", {
      name: "Eventos fictícios",
    });
    await waitFor(() => expect(heading).toHaveFocus());
    expect(screen.queryByText(title)).not.toBeInTheDocument();
    expect(document.title).toBe("Eventos e autorizações | DAT");
  });

  it("still names the failure when a second screen fails as well", async () => {
    const user = await open("/frota");
    await screen.findByRole("heading", { name: title });

    await user.click(menuLink("Motoristas autorizados"));

    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/motoristas-institucionais"),
    );
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: title })).toHaveFocus(),
    );
    expect(document.title).toBe(`${title} | DAT`);
  });

  it("explains a failure outside the menu in Portuguese", async () => {
    crash.login = true;
    await open("/login");

    expect(await screen.findByRole("alert")).toHaveTextContent(title);
    expect(
      screen.getByRole("button", { name: "Recarregar a página" }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("main")).toHaveLength(1);
    expect(document.body).not.toHaveTextContent(/unexpected|cannot read/i);
  });
});
