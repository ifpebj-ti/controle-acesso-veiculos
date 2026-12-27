import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import { SessionContext } from "../../features/authentication/session/SessionContext";
import { AppearanceProvider } from "../../features/appearance";
import type { ProfileName } from "../../features/authentication/types";
import { api } from "../../services/api";
import { RouteTransitionManager } from "../../routes/RouteTransitionManager";
import { expectNoSeriousAccessibilityViolations } from "../../test/accessibility";
import { AppLayout } from "./AppLayout";

function renderLayout(
  profileName: ProfileName = "Porteiro",
  sessionNotice: "renewal-unavailable" | null = null,
  requiresPasswordChange = false,
  initialPath = "/visao-geral",
) {
  const logout = vi.fn();
  const view = render(
    <AppearanceProvider>
      <SessionContext.Provider
        value={{
          completePasswordChange: vi.fn(),
          expiresAtUtc: "2026-09-03T23:59:59.000Z",
          login: vi.fn(),
          logout,
          restoreExternalSession: vi.fn(),
          sessionEndReason: null,
          sessionNotice,
          status: "authenticated",
          user: {
            email: "operador@example.test",
            id: 42,
            profileName,
            requiresPasswordChange,
          },
        }}
      >
        <MemoryRouter
          initialEntries={[
            requiresPasswordChange ? "/conta/senha" : initialPath,
          ]}
        >
          <Routes>
            <Route element={<AppLayout />}>
              <Route element={<h1>Visão operacional fictícia</h1>} path="*" />
            </Route>
          </Routes>
        </MemoryRouter>
      </SessionContext.Provider>
    </AppearanceProvider>,
  );

  return { ...view, logout };
}

function renderNavigableLayout() {
  return render(
    <AppearanceProvider>
      <SessionContext.Provider
        value={{
          completePasswordChange: vi.fn(),
          expiresAtUtc: "2026-09-03T23:59:59.000Z",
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
        <MemoryRouter initialEntries={["/visao-geral"]}>
          <Routes>
            <Route element={<RouteTransitionManager />}>
              <Route element={<AppLayout />}>
                <Route
                  element={<h1>Visão operacional fictícia</h1>}
                  path="/visao-geral"
                />
                <Route
                  element={<h1>Histórico fictício</h1>}
                  path="/acessos/historico"
                />
              </Route>
            </Route>
          </Routes>
        </MemoryRouter>
      </SessionContext.Provider>
    </AppearanceProvider>,
  );
}

describe("AppLayout", () => {
  it("toggles the desktop sidebar from the keyboard without losing focus", async () => {
    const user = userEvent.setup();
    renderLayout();
    const menuToggle = screen.getByRole("button", {
      name: "Recolher menu lateral",
    });
    menuToggle.focus();

    await user.keyboard("{Enter}");
    expect(menuToggle).toHaveAccessibleName("Expandir menu lateral");
    expect(menuToggle).toHaveAttribute("aria-expanded", "false");
    expect(menuToggle).toHaveFocus();
    expect(screen.getByRole("main")).not.toHaveClass("xl:pl-64");

    await user.keyboard("{Enter}");
    expect(menuToggle).toHaveAccessibleName("Recolher menu lateral");
    expect(menuToggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("main")).toHaveClass("xl:pl-64");
  });

  it.each<ProfileName>([
    "Porteiro",
    "Vigilante",
    "SetorTransporte",
    "Administrador",
  ])(
    "shows voluntary password change only for the administrator in both menus (%s)",
    async (profile) => {
      const user = userEvent.setup();
      renderLayout(profile);
      const sidebar = screen.getByRole("complementary");
      const expectedLinks = profile === "Administrador" ? 1 : 0;
      expect(
        within(sidebar).queryAllByRole("link", { name: "Alterar senha" }),
      ).toHaveLength(expectedLinks);

      screen.getByRole("button", { name: "Abrir menu" }).focus();
      await user.keyboard("{Enter}");
      const dialog = screen.getByRole("dialog", { name: "Menu principal" });
      expect(
        within(dialog).queryAllByRole("link", { name: "Alterar senha" }),
      ).toHaveLength(expectedLinks);
      await user.keyboard("{Escape}");
      expect(screen.getByRole("button", { name: "Abrir menu" })).toHaveFocus();
    },
  );
  it.each<ProfileName>([
    "Porteiro",
    "Vigilante",
    "SetorTransporte",
    "Administrador",
  ])(
    "preserves both ends of the mobile focus trap and logout for %s",
    async (profile) => {
      const user = userEvent.setup();
      const { logout } = renderLayout(profile);
      const trigger = screen.getByRole("button", { name: "Abrir menu" });
      trigger.focus();
      await user.keyboard("{Enter}");
      const dialog = screen.getByRole("dialog", { name: "Menu principal" });
      const close = within(dialog).getByRole("button", {
        name: "Recolher menu",
      });
      expect(close).toHaveFocus();
      await user.tab({ shift: true });
      const exit = within(dialog).getByRole("button", { name: "Sair" });
      expect(exit).toHaveFocus();
      await user.tab();
      expect(close).toHaveFocus();
      await user.keyboard("{Escape}");
      expect(trigger).toHaveFocus();
      await user.keyboard("{Enter}");
      await user.tab({ shift: true });
      await user.keyboard("{Enter}");
      expect(logout).toHaveBeenCalledOnce();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    },
  );

  it.each<ProfileName>([
    "Porteiro",
    "Vigilante",
    "SetorTransporte",
    "Administrador",
  ])("uses the tablet-collapsed navigation shell for %s", (profileName) => {
    renderLayout(profileName);

    expect(screen.getByRole("complementary")).toHaveClass("hidden", "xl:block");
    expect(screen.getByRole("banner")).toHaveClass("xl:hidden");
    expect(screen.getByRole("main")).toHaveClass("xl:pl-64");
  });

  it("signs the menu with the system name and keeps the account after the navigation", () => {
    renderLayout("Porteiro");

    const sidebar = screen.getByRole("complementary");
    const systemName = within(sidebar).getByText("DAT");
    const navigation = within(sidebar).getByRole("navigation");
    const account = within(sidebar).getByText("operador@example.test");
    const logout = within(sidebar).getByRole("button", { name: "Sair" });

    expect(
      within(sidebar).getByText("Controle de acesso de veículos"),
    ).toBeVisible();
    for (const [first, second] of [
      [systemName, navigation],
      [navigation, account],
      [account, logout],
    ]) {
      expect(
        first.compareDocumentPosition(second) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
    expect(account).toBeVisible();
    expect(within(sidebar).getByText("Porteiro")).toBeVisible();
    expect(within(sidebar).getByText("IFPE Campus Belo Jardim")).toBeVisible();
  });

  it.each<[ProfileName, string, boolean]>([
    ["Porteiro", "/visao-geral", true],
    ["Vigilante", "/acessos/historico", true],
    // This page shows its own notice, from the list it already reads.
    ["Porteiro", "/acessos/abertos", false],
    ["SetorTransporte", "/visao-geral", false],
    ["Administrador", "/visao-geral", false],
  ])("warns %s in %s about a deadline: %s", async (profile, path, warned) => {
    const get = vi.spyOn(api, "get").mockResolvedValue({
      data: [
        {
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
        },
      ],
      headers: { "x-server-time": "2026-12-01T12:12:00Z" },
    });
    renderLayout(profile, null, false, path);
    if (warned)
      expect(
        await screen.findByText("1 veículo passou do prazo"),
      ).toBeInTheDocument();
    else {
      // The consultation starts after the first paint, so give it the time.
      await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
      expect(get.mock.calls.map(([url]) => url)).not.toContain(
        "/access-records/open",
      );
    }
    get.mockRestore();
  });

  it("offers the shortcuts of the profile and marks the page that pins its own action", () => {
    const { unmount } = renderLayout("Porteiro");
    const shortcuts = within(
      screen.getByRole("navigation", { name: "Atalhos" }),
    );
    expect(
      shortcuts.getAllByRole("link").map((link) => link.getAttribute("href")),
    ).toEqual([
      "/visao-geral",
      "/acessos/novo",
      "/acessos/abertos",
      "/acessos/historico",
    ]);
    expect(shortcuts.getByRole("link", { name: "Início" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(
      screen.getByRole("navigation", { name: "Atalhos" }),
    ).not.toHaveAttribute("data-pinned-action");
    unmount();

    // Phones hide the marked bar. Tablets keep it inside the top bar.
    for (const route of ["/acessos/novo", "/contingencia/transcricoes/nova"]) {
      const { unmount: leave } = renderLayout("Porteiro", null, false, route);
      expect(
        screen.getByRole("navigation", { name: "Atalhos" }),
      ).toHaveAttribute("data-pinned-action", "true");
      leave();
    }
  });

  it("keeps long account identifiers compact without breaking the sidebar", () => {
    renderLayout("Porteiro");

    const sidebar = screen.getByRole("complementary");
    const accountIdentifier = within(sidebar).getByText(
      "operador@example.test",
    );
    const profile = within(sidebar).getByText("Porteiro");

    expect(accountIdentifier).toHaveClass("truncate");
    expect(accountIdentifier).not.toHaveClass("break-all");
    expect(profile).toBeVisible();
  });

  it("announces an unavailable session renewal assertively", () => {
    renderLayout("Porteiro", "renewal-unavailable");

    expect(screen.getByRole("alert")).toHaveAttribute("aria-atomic", "true");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Não foi possível renovar a sessão agora. Seus dados foram mantidos; verifique a conexão antes de continuar.",
    );
  });

  it("hides application navigation and keeps logout available during mandatory password change", async () => {
    const user = userEvent.setup();
    const { container, logout } = renderLayout("Porteiro", null, true);

    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Abrir menu" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Alterar senha" }),
    ).not.toBeInTheDocument();
    const logoutButton = screen.getByRole("button", { name: "Sair" });
    expect(logoutButton).toBeVisible();
    await user.click(logoutButton);
    expect(logout).toHaveBeenCalledOnce();
    await expectNoSeriousAccessibilityViolations(container);
  });

  it("discloses appearance during mandatory change and returns focus with Escape", async () => {
    const user = userEvent.setup();
    renderLayout("Porteiro", null, true);
    const trigger = screen.getByRole("button", {
      name: "Aparência",
    });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(
      screen.queryByRole("button", { name: "Escuro" }),
    ).not.toBeInTheDocument();
    await user.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    await user.click(screen.getByRole("button", { name: "Escuro" }));
    expect(screen.getByRole("button", { name: "Escuro" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await user.keyboard("{Escape}");
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    await user.keyboard("{Enter}");
    expect(screen.getByRole("button", { name: "Escuro" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await user.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });

  it("does not repeat development status inside authenticated pages", () => {
    renderLayout();

    expect(
      screen.queryByText(/homologação institucional e liberação para produção/),
    ).not.toBeInTheDocument();
  });

  it("opens the mobile menu, contains keyboard focus and restores the trigger", async () => {
    const user = userEvent.setup();
    renderLayout();
    const trigger = screen.getByRole("button", { name: "Abrir menu" });

    trigger.focus();
    await user.keyboard("{Enter}");

    const dialog = screen.getByRole("dialog", { name: "Menu principal" });
    const closeButton = within(dialog).getByRole("button", {
      name: "Recolher menu",
    });
    await waitFor(() => expect(closeButton).toHaveFocus());

    await user.keyboard("{Shift>}{Tab}{/Shift}");
    expect(within(dialog).getByRole("button", { name: "Sair" })).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(
      screen.queryByRole("dialog", { name: "Menu principal" }),
    ).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("keeps expanded navigation visible and filters actions by profile", async () => {
    const user = userEvent.setup();
    renderLayout("SetorTransporte");

    await user.click(screen.getByRole("button", { name: "Abrir menu" }));
    const dialog = screen.getByRole("dialog", { name: "Menu principal" });

    expect(
      within(dialog).getByRole("list", { name: "Supervisão" }),
    ).toBeVisible();
    expect(within(dialog).getByRole("list", { name: "Gestão" })).toBeVisible();
    expect(
      within(dialog).getByRole("link", { name: "Histórico de acessos" }),
    ).toBeVisible();
    expect(
      within(dialog).queryByRole("link", { name: "Registrar entrada" }),
    ).not.toBeInTheDocument();
    expect(
      within(dialog).getByRole("link", { name: "Acessos em aberto" }),
    ).toBeVisible();
    expect(
      within(dialog).queryByRole("link", {
        name: /Usuários e permissões|Contas de acesso/,
      }),
    ).not.toBeInTheDocument();
    expect(
      within(dialog).getByRole("link", { name: "Relatórios" }),
    ).toBeVisible();
    expect(
      within(dialog).getByRole("link", { name: "Trilha de auditoria" }),
    ).toBeVisible();
    expect(
      within(dialog).queryByRole("link", { name: "Alterar senha" }),
    ).not.toBeInTheDocument();
  });

  it("names every navigation group and preserves a clear active item", async () => {
    const user = userEvent.setup();
    renderLayout("Porteiro");

    await user.click(screen.getByRole("button", { name: "Abrir menu" }));
    const dialog = screen.getByRole("dialog", { name: "Menu principal" });

    expect(
      within(
        within(dialog).getByRole("list", { name: "Operações" }),
      ).getAllByRole("link"),
    ).toHaveLength(4);
    expect(
      within(dialog).getByRole("list", { name: "Consultas de apoio" }),
    ).toBeVisible();
    expect(
      within(dialog).getByRole("link", { name: "Visão geral" }),
    ).toHaveAttribute("aria-current", "page");
  });

  it("keeps registration screens out of Administrator navigation", async () => {
    const user = userEvent.setup();
    renderLayout("Administrador");

    await user.click(screen.getByRole("button", { name: "Abrir menu" }));
    const dialog = screen.getByRole("dialog", { name: "Menu principal" });

    expect(
      within(dialog).getByRole("list", { name: "Supervisão" }),
    ).toBeVisible();
    expect(
      within(dialog).getByRole("list", { name: "Consultas de apoio" }),
    ).toBeVisible();
    expect(
      within(dialog).getByRole("list", { name: "Gestão técnica" }),
    ).toBeVisible();
    expect(
      within(dialog).getByRole("link", { name: "Usuários e permissões" }),
    ).toBeVisible();
    expect(
      within(dialog).getByRole("link", { name: "Relatórios" }),
    ).toHaveAttribute("href", "/relatorios");
    expect(
      within(dialog).queryByRole("link", { name: "Registrar entrada" }),
    ).not.toBeInTheDocument();
    // Only a list for this profile, among the other consultations.
    expect(
      within(dialog).getByRole("link", { name: "Acessos em aberto" }),
    ).toHaveAttribute("href", "/acessos/abertos");
  });

  it("preserves the skip link and moves focus after mobile menu navigation", async () => {
    const user = userEvent.setup();
    renderNavigableLayout();
    const initialHeading = screen.getByRole("heading", {
      name: "Visão operacional fictícia",
    });

    await waitFor(() => expect(initialHeading).toHaveFocus());
    const skipLink = screen.getByRole("link", {
      name: "Ir para o conteúdo",
    });
    expect(skipLink).toHaveAttribute("href", "#conteudo-principal");
    expect(document.querySelector("#conteudo-principal")).toHaveAttribute(
      "tabindex",
      "-1",
    );

    await user.click(skipLink);
    expect(initialHeading).toHaveFocus();

    await user.click(screen.getByRole("button", { name: "Abrir menu" }));
    const dialog = screen.getByRole("dialog", { name: "Menu principal" });
    await user.click(
      within(dialog).getByRole("link", { name: "Histórico de acessos" }),
    );

    const destinationHeading = screen.getByRole("heading", {
      name: "Histórico fictício",
    });
    await waitFor(() => expect(destinationHeading).toHaveFocus());
    expect(
      screen.getByRole("link", { name: "Histórico de acessos" }),
    ).toHaveClass("sidebar-link--active");
    expect(
      screen.queryByRole("dialog", { name: "Menu principal" }),
    ).not.toBeInTheDocument();
    expect(document.title).toBe("Histórico de acessos | DAT");
  });

  it("has no serious automated accessibility violations", async () => {
    const { container } = renderLayout("Administrador");

    await expectNoSeriousAccessibilityViolations(container);
  });
});
