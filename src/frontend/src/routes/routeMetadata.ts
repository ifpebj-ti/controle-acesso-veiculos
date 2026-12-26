import type { IconName } from "../components/ui/Icon";
import type { ProfileName } from "../features/authentication";

export const systemName = "DAT";
export const systemDescription = "Controle de acesso de veículos";

export const allProfiles = [
  "Porteiro",
  "Vigilante",
  "SetorTransporte",
  "Administrador",
] as const satisfies readonly ProfileName[];

export type ProtectedRoutePath =
  | "/visao-geral"
  | "/conta/senha"
  | "/acessos/novo"
  | "/acessos/abertos"
  | "/acessos/historico"
  | "/utilizacoes-institucionais"
  | "/contingencia/transcricoes"
  | "/contingencia/transcricoes/nova"
  | "/frota"
  | "/motoristas-institucionais"
  | "/eventos"
  | "/administracao"
  | "/relatorios"
  | "/condutores-vinculados"
  | "/auditoria";

type NavigationSectionId =
  | "overview"
  | "operations"
  | "support"
  | "supervision"
  | "management"
  | "technical";

interface NavigationPlacement {
  profiles: readonly ProfileName[];
  section: NavigationSectionId;
}

interface RouteMetadata {
  allowedProfiles?: readonly ProfileName[];
  focusSelector?: string;
  navigation?: {
    icon: IconName;
    label: string;
    placements: readonly NavigationPlacement[];
  };
  title: string;
}

export interface ProfileNavigationItem {
  icon: IconName;
  label: string;
  to: ProtectedRoutePath;
}

export interface ProfileNavigationSection {
  id: NavigationSectionId;
  items: readonly ProfileNavigationItem[];
  label: string;
}

const portariaProfiles = ["Porteiro", "Vigilante"] as const;
export const operationalProfiles = [
  ...portariaProfiles,
  "SetorTransporte",
] as const satisfies readonly ProfileName[];
const managementProfiles = [
  "SetorTransporte",
  "Administrador",
] as const satisfies readonly ProfileName[];

const sectionMetadata: Readonly<
  Record<NavigationSectionId, { label: string }>
> = {
  management: { label: "Gestão" },
  operations: { label: "Operações" },
  overview: { label: "Visão geral" },
  supervision: { label: "Supervisão" },
  support: { label: "Consultas de apoio" },
  technical: { label: "Gestão técnica" },
};

/** Short labels for the phone bar. Every other screen stays in the menu. */
const mobileShortcuts: Readonly<
  Record<ProfileName, readonly (readonly [ProtectedRoutePath, string])[]>
> = {
  Administrador: [
    ["/visao-geral", "Início"],
    ["/administracao", "Usuários"],
    ["/acessos/historico", "Histórico"],
    ["/relatorios", "Relatórios"],
  ],
  Porteiro: [
    ["/visao-geral", "Início"],
    ["/acessos/novo", "Entrada"],
    ["/acessos/abertos", "Saída"],
    ["/acessos/historico", "Histórico"],
  ],
  SetorTransporte: [
    ["/visao-geral", "Início"],
    ["/acessos/abertos", "No campus"],
    ["/utilizacoes-institucionais", "Uso da frota"],
    ["/frota", "Veículos"],
  ],
  Vigilante: [
    ["/visao-geral", "Início"],
    ["/acessos/novo", "Entrada"],
    ["/acessos/abertos", "Saída"],
    ["/acessos/historico", "Histórico"],
  ],
};

const profileSectionOrder: Readonly<
  Record<ProfileName, readonly NavigationSectionId[]>
> = {
  Administrador: ["overview", "technical", "supervision", "support"],
  Porteiro: ["overview", "operations", "support"],
  SetorTransporte: ["overview", "operations", "supervision", "management"],
  Vigilante: ["overview", "operations", "support"],
};

export const routeMetadata: Readonly<Record<string, RouteMetadata>> = {
  "/login": { title: "Entrar" },
  "/conta/senha": {
    allowedProfiles: allProfiles,
    title: "Alterar senha",
  },
  "/visao-geral": {
    allowedProfiles: allProfiles,
    navigation: {
      icon: "dashboard",
      label: "Visão geral",
      placements: [{ profiles: allProfiles, section: "overview" }],
    },
    title: "Visão geral",
  },
  "/acessos/novo": {
    allowedProfiles: portariaProfiles,
    // The gatekeeper starts typing at once, so the title must not take focus.
    focusSelector: "#entry-search",
    navigation: {
      icon: "gate-open",
      label: "Registrar entrada",
      placements: [{ profiles: portariaProfiles, section: "operations" }],
    },
    title: "Registrar entrada",
  },
  "/acessos/abertos": {
    allowedProfiles: allProfiles,
    navigation: {
      icon: "car",
      label: "Acessos em aberto",
      placements: [
        {
          profiles: [...portariaProfiles, "SetorTransporte"],
          section: "operations",
        },
        { profiles: ["Administrador"], section: "supervision" },
      ],
    },
    title: "Acessos em aberto",
  },
  "/acessos/historico": {
    allowedProfiles: allProfiles,
    navigation: {
      icon: "history",
      label: "Histórico de acessos",
      placements: [
        { profiles: portariaProfiles, section: "operations" },
        { profiles: managementProfiles, section: "supervision" },
      ],
    },
    title: "Histórico de acessos",
  },
  "/utilizacoes-institucionais": {
    allowedProfiles: allProfiles,
    navigation: {
      icon: "key",
      label: "Utilizações da frota",
      placements: [
        { profiles: portariaProfiles, section: "operations" },
        { profiles: managementProfiles, section: "supervision" },
      ],
    },
    title: "Utilizações da frota",
  },
  "/contingencia/transcricoes": {
    allowedProfiles: allProfiles,
    navigation: {
      icon: "clipboard",
      label: "Registros em papel",
      placements: [
        { profiles: portariaProfiles, section: "support" },
        { profiles: managementProfiles, section: "supervision" },
      ],
    },
    title: "Registros em papel",
  },
  "/contingencia/transcricoes/nova": {
    allowedProfiles: operationalProfiles,
    title: "Digitar folha",
  },
  "/frota": {
    allowedProfiles: allProfiles,
    navigation: {
      icon: "bus",
      label: "Frota institucional",
      placements: [
        {
          profiles: [...portariaProfiles, "Administrador"],
          section: "support",
        },
        { profiles: ["SetorTransporte"], section: "management" },
      ],
    },
    title: "Frota institucional",
  },
  "/motoristas-institucionais": {
    allowedProfiles: allProfiles,
    navigation: {
      icon: "id-card",
      label: "Motoristas autorizados",
      placements: [
        {
          profiles: [...portariaProfiles, "Administrador"],
          section: "support",
        },
        { profiles: ["SetorTransporte"], section: "management" },
      ],
    },
    title: "Motoristas autorizados",
  },
  "/condutores-vinculados": {
    allowedProfiles: managementProfiles,
    navigation: {
      icon: "users",
      label: "Condutores vinculados",
      placements: [
        { profiles: ["Administrador"], section: "support" },
        { profiles: ["SetorTransporte"], section: "management" },
      ],
    },
    title: "Condutores vinculados",
  },
  "/eventos": {
    allowedProfiles: allProfiles,
    navigation: {
      icon: "calendar",
      label: "Eventos e autorizações",
      placements: [
        {
          profiles: [...portariaProfiles, "Administrador"],
          section: "support",
        },
        { profiles: ["SetorTransporte"], section: "supervision" },
      ],
    },
    title: "Eventos e autorizações",
  },
  "/administracao": {
    allowedProfiles: ["Administrador"],
    navigation: {
      icon: "user",
      label: "Usuários e permissões",
      placements: [{ profiles: ["Administrador"], section: "technical" }],
    },
    title: "Administração",
  },
  "/auditoria": {
    allowedProfiles: managementProfiles,
    navigation: {
      icon: "shield",
      label: "Trilha de auditoria",
      placements: [
        { profiles: ["Administrador"], section: "technical" },
        { profiles: ["SetorTransporte"], section: "supervision" },
      ],
    },
    title: "Trilha de auditoria",
  },
  "/relatorios": {
    allowedProfiles: managementProfiles,
    navigation: {
      icon: "chart",
      label: "Relatórios",
      placements: [{ profiles: managementProfiles, section: "supervision" }],
    },
    title: "Relatórios",
  },
};

/**
 * What each profile does and sees, as the server allows it. To see a record is
 * never the permission to change it: "manage", "decide" and "operate" act,
 * "view" and "review" only read.
 */
export type ProfileCapability =
  | "correct-general-access"
  | "decide-corrections"
  | "exceptionally-close-general-access"
  | "manage-administration"
  | "manage-event-authorizations"
  | "manage-institutional-catalogs"
  | "manage-paper-records"
  | "operate-general-access"
  | "operate-institutional-fleet"
  | "review-administrative-reports"
  /** Fleet history, inactive records and the requests and lines of everyone. */
  | "view-supervision-records";

const operationCapabilities = [
  "correct-general-access",
  "exceptionally-close-general-access",
  "operate-general-access",
  "operate-institutional-fleet",
] as const satisfies readonly ProfileCapability[];

const profileCapabilities: Readonly<
  Record<ProfileName, readonly ProfileCapability[]>
> = {
  Administrador: [
    "manage-administration",
    "review-administrative-reports",
    "view-supervision-records",
  ],
  Porteiro: operationCapabilities,
  SetorTransporte: [
    ...operationCapabilities,
    "decide-corrections",
    "manage-event-authorizations",
    "manage-institutional-catalogs",
    "manage-paper-records",
    "review-administrative-reports",
    "view-supervision-records",
  ],
  Vigilante: operationCapabilities,
};

/** Said once, in the header of a list that the profile sees but cannot change. */
export const consultOnlyDescription =
  "Consulta. As alterações são feitas pelo Setor de Transporte.";

function normalizePathname(pathname: string) {
  return pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
}

export function canProfileAccessRoute(
  profileName: ProfileName,
  pathname: string,
) {
  const allowedProfiles =
    routeMetadata[normalizePathname(pathname)]?.allowedProfiles;

  return allowedProfiles?.includes(profileName) ?? false;
}

export function profileHasCapability(
  profileName: ProfileName,
  capability: ProfileCapability,
) {
  return profileCapabilities[profileName].includes(capability);
}

export function getProfileNavigation(
  profileName: ProfileName,
): readonly ProfileNavigationSection[] {
  const itemsBySection = new Map<
    NavigationSectionId,
    ProfileNavigationItem[]
  >();

  for (const [pathname, metadata] of Object.entries(routeMetadata)) {
    if (!metadata.navigation) continue;

    const placement = metadata.navigation.placements.find(({ profiles }) =>
      profiles.includes(profileName),
    );
    if (!placement) continue;

    const item: ProfileNavigationItem = {
      icon: metadata.navigation.icon,
      label: metadata.navigation.label,
      to: pathname as ProtectedRoutePath,
    };
    const currentItems = itemsBySection.get(placement.section) ?? [];
    currentItems.push(item);
    itemsBySection.set(placement.section, currentItems);
  }

  const sections: ProfileNavigationSection[] = [];

  for (const sectionId of profileSectionOrder[profileName]) {
    const items = itemsBySection.get(sectionId);
    if (!items?.length) continue;

    sections.push({ ...sectionMetadata[sectionId], id: sectionId, items });
  }

  return sections;
}

export function getMobileShortcuts(
  profileName: ProfileName,
): readonly ProfileNavigationItem[] {
  return mobileShortcuts[profileName]
    .filter(([to]) => canProfileAccessRoute(profileName, to))
    .map(([to, label]) => ({
      icon: routeMetadata[to].navigation!.icon,
      label,
      to,
    }));
}

export function getRouteTitle(pathname: string, profileName?: ProfileName) {
  const normalizedPathname = normalizePathname(pathname);
  const metadata = routeMetadata[normalizedPathname];

  if (!metadata) return `Página não encontrada | ${systemName}`;

  if (
    profileName &&
    metadata.allowedProfiles &&
    !metadata.allowedProfiles.includes(profileName)
  ) {
    return `Acesso negado | ${systemName}`;
  }

  return `${metadata.title} | ${systemName}`;
}

export function getRouteFocusSelector(pathname: string) {
  const normalizedPathname = normalizePathname(pathname);

  return routeMetadata[normalizedPathname]?.focusSelector ?? "main h1";
}
