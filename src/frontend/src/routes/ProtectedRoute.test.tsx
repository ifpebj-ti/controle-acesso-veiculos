import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { expect, it, vi } from "vitest";

import {
  SessionContext,
  type SessionContextValue,
} from "../features/authentication/session/SessionContext";
import { ProtectedRoute } from "./ProtectedRoute";

function LoginState() {
  return <output>{JSON.stringify(useLocation().state)}</output>;
}

const screenWith = (session: Partial<SessionContextValue>) => (
  <SessionContext.Provider
    value={{
      completePasswordChange: vi.fn(),
      expiresAtUtc: null,
      login: vi.fn(),
      logout: vi.fn(),
      restoreExternalSession: vi.fn(),
      sessionEndReason: null,
      status: "unauthenticated",
      user: null,
      ...session,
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
  </SessionContext.Provider>
);

const signedIn: Partial<SessionContextValue> = {
  status: "authenticated",
  user: {
    email: "operator@example.test",
    id: 1,
    profileName: "Porteiro",
    requiresPasswordChange: false,
  },
};

it("sends the address to the login, without the plate of the screen", () => {
  render(screenWith({ sessionEndReason: "inactive" }));

  expect(screen.getByRole("status")).toHaveTextContent(
    '"pathname":"/acessos/abertos"',
  );
  expect(screen.getByRole("status")).not.toHaveTextContent("DEM1A23");
});

it.each([
  ["keeps", "a session that ended by itself", "inactive"],
  ["forgets", "who chose to leave", null],
] as const)("%s the address after %s", (outcome, _case, sessionEndReason) => {
  const view = render(screenWith(signedIn));
  expect(screen.getByText("Tela")).toBeInTheDocument();
  view.rerender(screenWith({ sessionEndReason }));
  const state = screen.getByRole("status");
  if (outcome === "keeps") expect(state).toHaveTextContent("/acessos/abertos");
  else expect(state).toHaveTextContent(/^null$/);
});
