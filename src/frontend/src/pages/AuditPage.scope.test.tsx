import { act, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";

import { searchAuditTrail, type AuditTrailPage } from "../features/audit-trail";
import { useAuthenticatedSession } from "../features/authentication";
import { AuditPage } from "./AuditPage";

vi.mock("../features/authentication", () => ({
  useAuthenticatedSession: vi.fn(),
}));
vi.mock("../features/audit-trail/services/auditTrailService", () => ({
  searchAuditTrail: vi.fn(),
}));

const adminPage: AuditTrailPage = {
  items: [
    {
      action: "Alteracao",
      actorName: null,
      actorProfile: null,
      actorType: "Human",
      actorUserId: 1,
      details: "Evento administrativo fictício",
      entity: "Usuario",
      id: 31,
      newState: null,
      occurredAtUtc: "2026-12-05T11:00:00Z",
      previousState: null,
      recordId: 8,
      report: null,
      subject: null,
    },
  ],
  page: 1,
  pageSize: 25,
  totalCount: 1,
  totalPages: 1,
};

function auditPage() {
  return (
    <MemoryRouter>
      <AuditPage />
    </MemoryRouter>
  );
}

it("starts a fresh audit query when authorization changes for the same account", async () => {
  let finishTransportSearch: (page: AuditTrailPage) => void = () => undefined;
  vi.mocked(searchAuditTrail)
    .mockResolvedValueOnce(adminPage)
    .mockReturnValueOnce(
      new Promise((resolve) => {
        finishTransportSearch = resolve;
      }),
    );

  vi.mocked(useAuthenticatedSession).mockReturnValue({
    user: { id: 1, profileName: "Administrador" },
  } as ReturnType<typeof useAuthenticatedSession>);
  const view = render(auditPage());
  expect(
    await screen.findByText("Evento administrativo fictício"),
  ).toBeInTheDocument();

  vi.mocked(useAuthenticatedSession).mockReturnValue({
    user: { id: 1, profileName: "SetorTransporte" },
  } as ReturnType<typeof useAuthenticatedSession>);
  view.rerender(auditPage());

  expect(
    screen.queryByText("Evento administrativo fictício"),
  ).not.toBeInTheDocument();
  expect(searchAuditTrail).toHaveBeenCalledTimes(2);
  await act(async () =>
    finishTransportSearch({
      ...adminPage,
      items: [],
      totalCount: 0,
      totalPages: 0,
    }),
  );
  expect(
    screen.getByRole("heading", { name: "Nenhum evento encontrado" }),
  ).toBeInTheDocument();
});
