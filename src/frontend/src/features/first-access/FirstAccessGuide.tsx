import { useId, useState } from "react";
import { Link } from "react-router-dom";

import { Button } from "../../components/ui/Button";
import type { ProfileName } from "../authentication/types";
import {
  getProfileNavigation,
  type ProtectedRoutePath,
} from "../../routes/routeMetadata";

type GuideStep = readonly [ProtectedRoutePath, string];

const portariaSteps: readonly GuideStep[] = [
  ["/acessos/novo", "Informe os dados do veículo, do condutor e da visita."],
  ["/acessos/abertos", "Encontre um acesso em andamento e confirme a saída."],
  ["/acessos/historico", "Consulte registros por período, placa ou categoria."],
];

const guideSteps: Record<ProfileName, readonly GuideStep[]> = {
  Porteiro: portariaSteps,
  Vigilante: portariaSteps,
  SetorTransporte: [
    ["/acessos/historico", "Acompanhe os registros da portaria."],
    [
      "/condutores-vinculados",
      "Consulte ou pré-cadastre condutores e veículos vinculados ao campus.",
    ],
    [
      "/relatorios",
      "Consulte movimentações gerais e utilizações da frota por período.",
    ],
  ],
  Administrador: [
    ["/administracao", "Gerencie contas individuais, perfis e credenciais."],
    ["/auditoria", "Consulte ações registradas e confira sua autoria."],
    [
      "/relatorios",
      "Consulte os registros e exporte um PDF quando necessário.",
    ],
  ],
};

export function FirstAccessGuide({ profile }: { profile: ProfileName }) {
  const preferenceKey = `ifpe.vehicle-access.guide.v1.${profile}`;
  const contentId = useId();
  const [expanded, setExpanded] = useState(false);
  const [seen, setSeen] = useState(() => {
    try {
      return window.localStorage.getItem(preferenceKey) === "seen";
    } catch {
      return false;
    }
  });
  const navigation = getProfileNavigation(profile).flatMap(
    (section) => section.items,
  );

  function toggleGuide() {
    setExpanded(!expanded);
    if (seen) return;
    setSeen(true);
    try {
      window.localStorage.setItem(preferenceKey, "seen");
    } catch {
      // The guide remains available when the browser blocks storage.
    }
  }

  return (
    <div className="mt-4">
      <Button
        aria-controls={contentId}
        aria-expanded={expanded}
        onClick={toggleGuide}
        type="button"
        className={
          seen
            ? "border-transparent! bg-transparent! px-0! text-primary! underline underline-offset-4"
            : ""
        }
        variant="secondary"
      >
        {seen ? "Guia rápido" : "Comece por aqui: guia rápido"}
      </Button>
      <div className="py-3" hidden={!expanded} id={contentId}>
        <p className="mb-3 text-sm text-text-muted">
          Encontre as principais tarefas do seu perfil.
        </p>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {guideSteps[profile].map(([path, description]) => {
            const item = navigation.find(({ to }) => to === path);
            if (!item) return null;
            return (
              <li
                className="min-w-0 rounded-lg border border-line p-3"
                key={path}
              >
                <Link
                  className="inline-flex min-h-11 items-center rounded-md font-semibold text-primary underline focus-visible:outline-3 focus-visible:outline-focus"
                  to={item.to}
                >
                  {item.label}
                </Link>
                <p className="text-sm leading-6 text-text-muted">
                  {description}
                </p>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
