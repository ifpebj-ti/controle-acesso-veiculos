import { useId } from "react";
import { Button } from "../../../components/ui/Button";
import { Icon, type IconName } from "../../../components/ui/Icon";
import type { AccessHistoryRequestStatus } from "../hooks/useAccessHistory";
import { useHistoryCategoryShelfScroll } from "../hooks/useHistoryCategoryShelfScroll";
import {
  generalAccessCategories,
  getAccessCategoryLabel,
  type GeneralAccessCategory,
} from "../model/accessCategories";

interface AccessHistoryCategoryTabsProps {
  activeCategory: string;
  categoryCounts: Record<string, number> | null;
  categoryCountsStatus: "loading" | "ready" | "error";
  onSelect: (category: string) => void;
  requestStatus: AccessHistoryRequestStatus;
}

const categoryIcons: Record<GeneralAccessCategory, IconName> = {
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

export function AccessHistoryCategoryTabs({
  activeCategory,
  categoryCounts,
  categoryCountsStatus,
  onSelect,
  requestStatus,
}: AccessHistoryCategoryTabsProps) {
  const isLoading = requestStatus === "loading";
  const {
    edges,
    moveViewport,
    navigateCategories,
    revealCategory,
    updateEdges,
    viewportRef,
  } = useHistoryCategoryShelfScroll(activeCategory);
  const shelfId = useId();
  const hintId = `${shelfId}-hint`;

  return (
    <section
      aria-labelledby="history-category-shortcuts-title"
      className="mt-5"
    >
      <h2 className="sr-only" id="history-category-shortcuts-title">
        Filtros rápidos por categoria
      </h2>

      <p className="sr-only" id={hintId}>
        {edges.previous || edges.next
          ? "Deslize ou use as setas para ver todas as categorias."
          : "Selecione uma categoria para filtrar os registros."}
      </p>
      <div className="flex items-center gap-3">
        <div
          aria-describedby={hintId}
          aria-label="Categorias do histórico"
          role="group"
          id={shelfId}
          ref={viewportRef}
          onScroll={updateEdges}
          onKeyDown={navigateCategories}
          onFocus={(event) => {
            if (event.target instanceof HTMLButtonElement)
              revealCategory(event.target);
          }}
          className="history-category-tabs min-w-0 flex-1 overflow-x-auto p-1"
        >
          <div className="flex w-max gap-2">
            {generalAccessCategories.map((label, index) => {
              const isActive = activeCategory === label;
              const count = categoryCounts?.[label];

              return (
                <button
                  aria-pressed={isActive}
                  aria-labelledby={`${shelfId}-label-${index}`}
                  aria-disabled={isLoading || undefined}
                  aria-describedby={`${shelfId}-count-${index}`}
                  className="history-category-card"
                  data-active={isActive || undefined}
                  key={label}
                  onClick={() => {
                    if (!isLoading) onSelect(isActive ? "" : label);
                  }}
                  type="button"
                >
                  <Icon name={categoryIcons[label]} size={20} />
                  <span id={`${shelfId}-label-${index}`}>
                    {getAccessCategoryLabel(label)}
                  </span>
                  <span
                    aria-hidden="true"
                    className="history-category-count"
                    title={
                      categoryCountsStatus === "ready" && count !== undefined
                        ? `${count} registros no período e filtros atuais`
                        : undefined
                    }
                  >
                    {categoryCountsStatus === "loading" ? "…" : (count ?? "—")}
                  </span>
                  <span className="sr-only" id={`${shelfId}-count-${index}`}>
                    {categoryCountsStatus === "loading"
                      ? "Carregando contagem."
                      : categoryCountsStatus === "ready" && count !== undefined
                        ? `${count} registros no período e filtros atuais.`
                        : "Contagem indisponível."}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        {(edges.previous || edges.next) && (
          <div className="hidden shrink-0 gap-2 sm:flex">
            <Button
              aria-controls={shelfId}
              aria-label="Ver categorias anteriores"
              disabled={!edges.previous}
              onClick={() => moveViewport(-1)}
              type="button"
              className="px-3"
              variant="secondary"
            >
              <Icon name="chevron-down" className="rotate-90" size={20} />
            </Button>
            <Button
              aria-controls={shelfId}
              aria-label="Ver próximas categorias"
              disabled={!edges.next}
              onClick={() => moveViewport(1)}
              type="button"
              className="px-3"
              variant="secondary"
            >
              <Icon name="chevron-down" className="-rotate-90" size={20} />
            </Button>
          </div>
        )}
      </div>
      {categoryCountsStatus === "error" && (
        <p className="pb-3 text-sm text-text-muted" role="status">
          As contagens estão indisponíveis. Você ainda pode filtrar por
          categoria.
        </p>
      )}
    </section>
  );
}
