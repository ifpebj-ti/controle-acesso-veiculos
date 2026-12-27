import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { UserAccountPage } from "../types";
import { UserAccountCatalog } from "./UserAccountCatalog";

const page: UserAccountPage = {
  items: [
    {
      active: true,
      authenticationMethod: "Local",
      externalIdentityLinked: false,
      createdAtUtc: "2030-06-10T11:00:00Z",
      email: "porteiro.ficticio@example.test",
      id: 8,
      lockedUntilUtc: null,
      name: "Porteiro Fictício",
      profileName: "Porteiro",
      requiresPasswordChange: true,
      temporaryCredentialExpiresAtUtc: "2030-06-10T11:30:00Z",
      updatedAtUtc: null,
    },
  ],
  page: 1,
  serverTime: Date.parse("2030-06-10T11:29:00Z"),
  pageSize: 25,
  totalCount: 1,
  totalPages: 1,
};

describe("UserAccountCatalog", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("keeps cards until the catalog has enough width for every column", () => {
    render(
      <UserAccountCatalog
        onChangeProfile={vi.fn()}
        currentUserId={1}
        onPageChange={vi.fn()}
        onResetCredential={vi.fn()}
        onToggle={vi.fn()}
        page={page}
        pendingAction={null}
        status="ready"
      />,
    );

    const table = screen.getByRole("table", {
      name: "Contas de acesso do sistema",
    });
    expect(table.parentElement).toHaveClass("overflow-x-auto", "2xl:block");
    expect(document.querySelector(".account-catalog-grid")).toHaveClass(
      "2xl:hidden",
    );
  });

  it("updates an expiring credential without reloading the catalog", () => {
    vi.useFakeTimers();
    // A device clock ten years ahead changes nothing.
    vi.setSystemTime("2040-06-10T11:29:00Z");
    const onPageChange = vi.fn();
    const onResetCredential = vi.fn();
    const onToggle = vi.fn();
    const view = render(
      <UserAccountCatalog
        onChangeProfile={vi.fn()}
        currentUserId={1}
        onPageChange={onPageChange}
        onResetCredential={onResetCredential}
        onToggle={onToggle}
        page={page}
        pendingAction={null}
        status="ready"
      />,
    );

    expect(screen.getAllByText("Troca obrigatória pendente")).toHaveLength(2);
    expect(screen.getAllByText(/Expira em/)).toHaveLength(2);

    act(() => vi.advanceTimersByTime(60_001));

    expect(screen.getAllByText("Credencial expirada")).toHaveLength(2);
    expect(screen.getAllByText(/Expirou em/)).toHaveLength(2);
    expect(
      screen.queryByText("Troca obrigatória pendente"),
    ).not.toBeInTheDocument();
    expect(onPageChange).not.toHaveBeenCalled();
    expect(onResetCredential).not.toHaveBeenCalled();
    expect(onToggle).not.toHaveBeenCalled();

    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("does not say that a credential expired without the server time", () => {
    render(
      <UserAccountCatalog
        onChangeProfile={vi.fn()}
        currentUserId={1}
        onPageChange={vi.fn()}
        onResetCredential={vi.fn()}
        onToggle={vi.fn()}
        page={{
          ...page,
          items: [
            {
              ...page.items[0],
              temporaryCredentialExpiresAtUtc: "2020-06-10T11:30:00Z",
            },
          ],
          serverTime: null,
        }}
        pendingAction={null}
        status="ready"
      />,
    );

    expect(screen.getAllByText("Troca obrigatória pendente")).toHaveLength(2);
    expect(screen.getAllByText(/Validade:/)).toHaveLength(2);
    expect(screen.queryByText(/Expir(a|ou) em/)).not.toBeInTheDocument();
  });
});
