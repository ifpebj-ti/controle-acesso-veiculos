import { describe, expect, it } from "vitest";

import type { ProfileName } from "../features/authentication";
import {
  canProfileAccessRoute,
  getMobileShortcuts,
  getProfileNavigation,
  profileHasCapability,
  type ProfileNavigationSection,
} from "./routeMetadata";

const profiles: readonly ProfileName[] = [
  "Porteiro",
  "Vigilante",
  "SetorTransporte",
  "Administrador",
];

function navigationSnapshot(profileName: ProfileName) {
  return getProfileNavigation(profileName).map((section) => ({
    items: section.items.map(({ label, to }) => ({ label, to })),
    label: section.label,
  }));
}

function navigationPaths(sections: readonly ProfileNavigationSection[]) {
  return sections.flatMap((section) => section.items.map(({ to }) => to));
}

describe("profile route and navigation metadata", () => {
  it("keeps account governance Administrator-only while exposing Transportation business routes", () => {
    expect(canProfileAccessRoute("SetorTransporte", "/administracao")).toBe(
      false,
    );
    expect(
      profileHasCapability("SetorTransporte", "manage-administration"),
    ).toBe(false);
    for (const path of ["/auditoria", "/relatorios", "/acessos/abertos"]) {
      expect(canProfileAccessRoute("SetorTransporte", path)).toBe(true);
    }
    expect(canProfileAccessRoute("SetorTransporte", "/acessos/novo")).toBe(
      false,
    );
    for (const profile of ["Porteiro", "Vigilante"] as const) {
      expect(canProfileAccessRoute(profile, "/auditoria")).toBe(false);
      expect(canProfileAccessRoute(profile, "/relatorios")).toBe(false);
    }
  });
  it("keeps Porteiro and Vigilante navigation exactly equivalent", () => {
    expect(navigationSnapshot("Vigilante")).toEqual(
      navigationSnapshot("Porteiro"),
    );
    expect(navigationSnapshot("Porteiro")).toEqual([
      {
        items: [{ label: "Visão geral", to: "/visao-geral" }],
        label: "Visão geral",
      },
      {
        items: [
          { label: "Registrar entrada", to: "/acessos/novo" },
          { label: "Acessos em aberto", to: "/acessos/abertos" },
          { label: "Histórico de acessos", to: "/acessos/historico" },
          {
            label: "Utilizações da frota",
            to: "/utilizacoes-institucionais",
          },
        ],
        label: "Operações",
      },
      {
        items: [
          { label: "Frota institucional", to: "/frota" },
          {
            label: "Motoristas autorizados",
            to: "/motoristas-institucionais",
          },
          { label: "Eventos e autorizações", to: "/eventos" },
        ],
        label: "Consultas de apoio",
      },
    ]);
  });

  it("gives Transportation supervision and management with business operations and account governance excluded", () => {
    expect(navigationSnapshot("SetorTransporte")).toEqual([
      {
        items: [{ label: "Visão geral", to: "/visao-geral" }],
        label: "Visão geral",
      },
      {
        items: [{ label: "Acessos em aberto", to: "/acessos/abertos" }],
        label: "Operações",
      },
      {
        items: [
          { label: "Histórico de acessos", to: "/acessos/historico" },
          {
            label: "Utilizações da frota",
            to: "/utilizacoes-institucionais",
          },
          { label: "Eventos e autorizações", to: "/eventos" },
          { label: "Trilha de auditoria", to: "/auditoria" },
          { label: "Relatórios", to: "/relatorios" },
        ],
        label: "Supervisão",
      },
      {
        items: [
          { label: "Frota institucional", to: "/frota" },
          {
            label: "Motoristas autorizados",
            to: "/motoristas-institucionais",
          },
          { label: "Condutores vinculados", to: "/condutores-vinculados" },
        ],
        label: "Gestão",
      },
    ]);
  });

  it("keeps Administrator queries and technical management discoverable", () => {
    expect(navigationSnapshot("Administrador")).toEqual([
      {
        items: [{ label: "Visão geral", to: "/visao-geral" }],
        label: "Visão geral",
      },
      {
        items: [
          { label: "Histórico de acessos", to: "/acessos/historico" },
          {
            label: "Utilizações da frota",
            to: "/utilizacoes-institucionais",
          },
        ],
        label: "Supervisão",
      },
      {
        items: [
          { label: "Frota institucional", to: "/frota" },
          {
            label: "Motoristas autorizados",
            to: "/motoristas-institucionais",
          },
          { label: "Condutores vinculados", to: "/condutores-vinculados" },
          { label: "Eventos e autorizações", to: "/eventos" },
        ],
        label: "Consultas de apoio",
      },
      {
        items: [
          { label: "Usuários e permissões", to: "/administracao" },
          { label: "Trilha de auditoria", to: "/auditoria" },
          { label: "Relatórios", to: "/relatorios" },
        ],
        label: "Gestão técnica",
      },
    ]);
  });

  it("uses the same source for visible navigation and direct route access", () => {
    for (const profileName of profiles) {
      for (const pathname of navigationPaths(
        getProfileNavigation(profileName),
      )) {
        expect(canProfileAccessRoute(profileName, pathname)).toBe(true);
      }
    }

    const routeExpectations: Record<ProfileName, Record<string, boolean>> = {
      Administrador: {
        "/acessos/abertos": true,
        "/acessos/historico": true,
        "/acessos/novo": true,
        "/administracao": true,
        "/conta/senha": true,
        "/contingencia/transcricoes": true,
        "/contingencia/transcricoes/nova": true,
        "/eventos": true,
        "/frota": true,
        "/motoristas-institucionais": true,
        "/relatorios": true,
        "/utilizacoes-institucionais": true,
        "/visao-geral": true,
      },
      Porteiro: {
        "/acessos/abertos": true,
        "/acessos/historico": true,
        "/acessos/novo": true,
        "/administracao": false,
        "/conta/senha": true,
        "/contingencia/transcricoes": true,
        "/contingencia/transcricoes/nova": true,
        "/eventos": true,
        "/frota": true,
        "/motoristas-institucionais": true,
        "/relatorios": false,
        "/utilizacoes-institucionais": true,
        "/visao-geral": true,
      },
      SetorTransporte: {
        "/acessos/abertos": true,
        "/acessos/historico": true,
        "/acessos/novo": false,
        "/administracao": false,
        "/conta/senha": true,
        "/contingencia/transcricoes": true,
        "/contingencia/transcricoes/nova": true,
        "/eventos": true,
        "/frota": true,
        "/motoristas-institucionais": true,
        "/relatorios": true,
        "/utilizacoes-institucionais": true,
        "/visao-geral": true,
      },
      Vigilante: {
        "/acessos/abertos": true,
        "/acessos/historico": true,
        "/acessos/novo": true,
        "/administracao": false,
        "/conta/senha": true,
        "/contingencia/transcricoes": true,
        "/contingencia/transcricoes/nova": true,
        "/eventos": true,
        "/frota": true,
        "/motoristas-institucionais": true,
        "/relatorios": false,
        "/utilizacoes-institucionais": true,
        "/visao-geral": true,
      },
    };

    for (const [profileName, paths] of Object.entries(routeExpectations) as [
      ProfileName,
      Record<string, boolean>,
    ][]) {
      for (const [pathname, expected] of Object.entries(paths)) {
        expect(canProfileAccessRoute(profileName, pathname)).toBe(expected);
      }
    }
  });

  it("limits the phone shortcuts to routes that the profile may open", () => {
    for (const profileName of profiles) {
      const shortcuts = getMobileShortcuts(profileName);
      expect(shortcuts).toHaveLength(4);
      for (const { to } of shortcuts) {
        expect(canProfileAccessRoute(profileName, to)).toBe(true);
      }
    }
    expect(
      getMobileShortcuts("SetorTransporte").map(({ to }) => to),
    ).not.toContain("/acessos/novo");
  });

  it("preserves exceptional Administrator access without promoting it in navigation", () => {
    const administratorPaths = navigationPaths(
      getProfileNavigation("Administrador"),
    );

    expect(canProfileAccessRoute("Administrador", "/acessos/novo")).toBe(true);
    expect(canProfileAccessRoute("Administrador", "/acessos/abertos")).toBe(
      true,
    );
    expect(administratorPaths).not.toContain("/acessos/novo");
    expect(administratorPaths).not.toContain("/acessos/abertos");
  });

  it("keeps page capabilities distinct from route visibility", () => {
    expect(
      profileHasCapability("Porteiro", "manage-institutional-catalogs"),
    ).toBe(false);
    expect(
      profileHasCapability("SetorTransporte", "manage-institutional-catalogs"),
    ).toBe(true);
    expect(
      profileHasCapability("SetorTransporte", "correct-general-access"),
    ).toBe(true);
    expect(profileHasCapability("Administrador", "manage-administration")).toBe(
      true,
    );
    expect(
      profileHasCapability("Administrador", "manage-event-authorizations"),
    ).toBe(true);
    expect(
      profileHasCapability("Administrador", "review-administrative-reports"),
    ).toBe(true);
    for (const profileName of [
      "Porteiro",
      "Vigilante",
      "Administrador",
    ] as const) {
      expect(
        profileHasCapability(profileName, "exceptionally-close-general-access"),
      ).toBe(true);
    }
    expect(
      profileHasCapability(
        "SetorTransporte",
        "exceptionally-close-general-access",
      ),
    ).toBe(true);
    for (const profileName of ["Porteiro", "Vigilante"] as const) {
      expect(
        profileHasCapability(profileName, "manage-event-authorizations"),
      ).toBe(false);
      expect(
        profileHasCapability(profileName, "review-administrative-reports"),
      ).toBe(false);
    }
  });
});
