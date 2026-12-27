import { describe, expect, it } from "vitest";

import type { ProfileName } from "../features/authentication";
import {
  canProfileAccessRoute,
  getMobileShortcuts,
  getProfileNavigation,
  profileHasCapability,
  type ProfileCapability,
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
          { label: "Registros em papel", to: "/contingencia/transcricoes" },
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
          { label: "Registros em papel", to: "/contingencia/transcricoes" },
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

  it("puts accounts first and consultation after them for Administrador", () => {
    expect(navigationSnapshot("Administrador")).toEqual([
      {
        items: [{ label: "Visão geral", to: "/visao-geral" }],
        label: "Visão geral",
      },
      {
        items: [
          { label: "Usuários e permissões", to: "/administracao" },
          { label: "Trilha de auditoria", to: "/auditoria" },
        ],
        label: "Gestão técnica",
      },
      {
        items: [
          { label: "Acessos em aberto", to: "/acessos/abertos" },
          { label: "Histórico de acessos", to: "/acessos/historico" },
          {
            label: "Utilizações da frota",
            to: "/utilizacoes-institucionais",
          },
          { label: "Registros em papel", to: "/contingencia/transcricoes" },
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
          { label: "Eventos e autorizações", to: "/eventos" },
        ],
        label: "Consultas de apoio",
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
        "/acessos/novo": false,
        "/administracao": true,
        "/conta/senha": true,
        "/contingencia/transcricoes": true,
        "/contingencia/transcricoes/nova": false,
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

  it("denies Administrador the screens that only register something", () => {
    for (const pathname of [
      "/acessos/novo",
      "/contingencia/transcricoes/nova",
    ]) {
      expect(canProfileAccessRoute("Administrador", pathname)).toBe(false);
      expect(canProfileAccessRoute("Porteiro", pathname)).toBe(true);
    }
  });

  // The same sets of ProfilePermissionMatrixTests, on the server.
  const gatehouse: ProfileName[] = ["Porteiro", "Vigilante"];
  const operation: ProfileName[] = [...gatehouse, "SetorTransporte"];
  const transportation: ProfileName[] = ["SetorTransporte"];
  const supervision: ProfileName[] = ["SetorTransporte", "Administrador"];

  const serverMatrix: Record<
    ProfileCapability,
    { endpoints: string[]; profiles: ProfileName[] }
  > = {
    "correct-general-access": {
      endpoints: [
        "PUT /access-records/{id}/correction",
        "POST /access-records/{id}/correction-requests",
        "POST /access-correction-requests/{id}/cancellation",
      ],
      profiles: operation,
    },
    "decide-corrections": {
      endpoints: [
        "POST /access-correction-requests/{id}/decision",
        "POST /mileage-correction-requests/{id}/decision",
      ],
      profiles: transportation,
    },
    "exceptionally-close-general-access": {
      endpoints: ["POST /access-records/{id}/exceptional-closure"],
      profiles: operation,
    },
    "manage-administration": {
      endpoints: ["GET, POST and PUT /users"],
      profiles: ["Administrador"],
    },
    "manage-event-authorizations": {
      endpoints: ["POST, PUT and DELETE /event-authorizations"],
      profiles: transportation,
    },
    "manage-institutional-catalogs": {
      endpoints: [
        "POST, PUT, DELETE and reactivation of /institutional-vehicles",
        "POST, DELETE and reactivation of /institutional-drivers",
        "POST /campus-drivers, /vehicles and /deactivate",
        "PUT /vehicles/{id}/type",
      ],
      profiles: transportation,
    },
    "manage-paper-records": {
      endpoints: [
        "POST /paper-reconciliation/incidents",
        "POST /paper-reconciliation/imports/{id}/review",
      ],
      profiles: transportation,
    },
    "operate-general-access": {
      endpoints: ["POST /access-records/{id}/exit"],
      profiles: operation,
    },
    "operate-institutional-fleet": {
      endpoints: [
        "POST /institutional-vehicle-usages/departures",
        "POST /institutional-vehicle-usages/{id}/returns",
        "POST /institutional-vehicle-usages/{id}/mileage-correction-requests",
        "POST /mileage-correction-requests/{id}/cancellation",
      ],
      profiles: operation,
    },
    "review-administrative-reports": {
      endpoints: ["GET /reports"],
      profiles: supervision,
    },
    "view-supervision-records": {
      endpoints: [
        "GET /institutional-vehicle-usages/history",
        "GET /institutional-vehicles/inactive",
        "GET /institutional-drivers/inactive",
        "GET /campus-drivers",
        "GET /audits",
      ],
      profiles: supervision,
    },
  };

  it.each(Object.entries(serverMatrix))(
    "gives %s only to who the server allows",
    (capability, { profiles: allowed }) => {
      expect(
        profiles.filter((profileName) =>
          profileHasCapability(profileName, capability as ProfileCapability),
        ),
      ).toEqual(
        profiles.filter((profileName) => allowed.includes(profileName)),
      );
    },
  );

  it.each([
    ["/acessos/novo", "POST /access-records/entries", gatehouse],
    [
      "/contingencia/transcricoes/nova",
      "POST /paper-reconciliation/imports",
      operation,
    ],
    ["/condutores-vinculados", "GET /campus-drivers", supervision],
    ["/auditoria", "GET /audits", supervision],
    ["/relatorios", "GET /reports", supervision],
    ["/administracao", "GET /users", ["Administrador"]],
  ] as [string, string, ProfileName[]][])(
    "opens %s only to who may call %s",
    (pathname, _endpoint, allowed) => {
      expect(
        profiles.filter((profileName) =>
          canProfileAccessRoute(profileName, pathname),
        ),
      ).toEqual(
        profiles.filter((profileName) => allowed.includes(profileName)),
      );
    },
  );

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
    ).toBe(false);
    expect(
      profileHasCapability("Administrador", "review-administrative-reports"),
    ).toBe(true);
    expect(
      profileHasCapability(
        "Administrador",
        "exceptionally-close-general-access",
      ),
    ).toBe(false);
    for (const profileName of ["Porteiro", "Vigilante"] as const) {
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
