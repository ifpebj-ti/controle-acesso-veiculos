import type { IconName } from "../../../components/ui/Icon";
import type { GeneralAccessCategory } from "./accessCategories";

export const categoryIcons: Record<GeneralAccessCategory, IconName> = {
  Aluno: "user",
  Terceirizado: "wrench",
  Federal: "user",
  "Caminhada com veículo": "vehicle",
  Mototáxi: "motorcycle",
  "Permanência excepcional": "clock",
  "Outro acesso autorizado": "clipboard",
  Entrega: "package",
  Evento: "users",
  "Prestador de serviço": "wrench",
  "Treino ou jogo": "trophy",
  Visitante: "user",
};

/** Accepts the category stored by the API, known or not. */
export function accessCategoryIcon(category: string): IconName {
  return Object.hasOwn(categoryIcons, category)
    ? categoryIcons[category as GeneralAccessCategory]
    : "user";
}
