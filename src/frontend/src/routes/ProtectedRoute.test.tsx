import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { expect, it, vi } from "vitest";

import { SessionContext } from "../features/authentication/session/SessionContext";
import { ProtectedRoute } from "./ProtectedRoute";

function LoginState() {
  return <output>{JSON.stringify(useLocation().state)}</output>;
}

it("sends the address to the login, without the plate of the screen", () => {
  render(
    <SessionContext.Provider
      value={{
        completePasswordChange: vi.fn(),
        expiresAtUtc: null,
        login: vi.fn(),
        logout: vi.fn(),
        restoreExternalSession: vi.fn(),
        sessionEndReason: "inactive",
        status: "unauthenticated",
        user: null,
      }}
    >
      <MemoryRouter
        initialEntries={[
          { pathname: "/acessos/abertos", state: { plate: "DEM1A23" } },
        ]}
      >
        <Routes>
          <Route element={<ProtectedRoute />}>
            <Route element={<p>Tela</p>} path="/acessos/abertos" />
          </Route>
          <Route element={<LoginState />} path="/login" />
        </Routes>
      </MemoryRouter>
    </SessionContext.Provider>,
  );

  expect(screen.getByRole("status")).toHaveTextContent(
    '"pathname":"/acessos/abertos"',
  );
  expect(screen.getByRole("status")).not.toHaveTextContent("DEM1A23");
});
