import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AccessRecord } from "../../features/access-records";
import { AppearanceProvider } from "../../features/appearance";
import { SessionContext } from "../../features/authentication/session/SessionContext";
import { NewAccessPage } from "../../pages/NewAccessPage";
import { OpenAccessPage } from "../../pages/OpenAccessPage";
import { api } from "../../services/api";
import { AppLayout } from "./AppLayout";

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

/** The layout and the page, over the same fictitious server. */
function renderApp(path: string) {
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
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route element={<AppLayout />}>
              <Route element={<NewAccessPage />} path="/acessos/novo" />
              <Route element={<OpenAccessPage />} path="/acessos/abertos" />
            </Route>
          </Routes>
        </MemoryRouter>
      </SessionContext.Provider>
    </AppearanceProvider>,
  );
  return userEvent.setup();
}

const overdueTitle = "1 veículo passou do prazo";
const stillInside = "Este veículo ainda consta dentro do campus.";

describe("exit deadline notice with the page below it", () => {
  let open: AccessRecord[];

  beforeEach(() => {
    open = [overdue];
    vi.spyOn(api, "get").mockImplementation(async (url) => ({
      data: url === "/access-records/open" ? open : [],
      headers: { "x-server-time": "2026-12-01T12:12:00Z" },
    }));
    vi.spyOn(api, "post").mockImplementation(async () => {
      open = [];
      return { data: { ...overdue, status: "Encerrado" } };
    });
  });
  afterEach(() => vi.restoreAllMocks());

  async function typeVehicle(user: ReturnType<typeof userEvent.setup>) {
    await user.type(screen.getByLabelText(/Placa do veículo/), overdue.plate);
    await screen.findByRole("group", { name: stillInside });
    await screen.findByText(overdueTitle);
  }

  it.each(["/acessos/novo", "/acessos/abertos"])(
    "warns once about a motorcycle taxi in %s",
    async (path) => {
      renderApp(path);
      await screen.findByText(overdueTitle);
      if (path === "/acessos/abertos")
        await screen.findByTestId("open-access-cards");
      expect(screen.getAllByText(/passou do prazo$/)).toHaveLength(1);
      expect(
        screen.getAllByRole("button", { name: "Dar mais tempo a ABC1D23" }),
      ).toHaveLength(1);
    },
  );

  it("releases the entry when the exit is registered in the notice", async () => {
    const user = renderApp("/acessos/novo");
    await typeVehicle(user);
    await user.click(
      screen.getByRole("button", { name: /Registrar saída de/ }),
    );
    await user.click(screen.getByRole("button", { name: "Confirmar saída" }));

    await waitFor(() =>
      expect(
        screen.queryByRole("group", { name: stillInside }),
      ).not.toBeInTheDocument(),
    );
    expect(
      screen.getByText(/A saída deste veículo já está registrada/),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Placa do veículo/)).toHaveValue("ABC1D23");
  });

  it("removes the vehicle from the notice when the form registers its exit", async () => {
    const user = renderApp("/acessos/novo");
    await typeVehicle(user);
    await user.click(
      screen.getByRole("button", { name: "Registrar a saída esquecida" }),
    );
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Confirmar saída",
      }),
    );
    await waitFor(() =>
      expect(screen.queryByText(overdueTitle)).not.toBeInTheDocument(),
    );
    expect(
      screen.getByText(/Saída esquecida de ABC1D23 registrada/),
    ).toBeInTheDocument();
  });
});
