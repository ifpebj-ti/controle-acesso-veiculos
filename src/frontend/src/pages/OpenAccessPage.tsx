import { getAccessCategoryLabel } from "../features/access-records/model/accessCategories";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";

import { AccessDeniedState } from "../components/ui/AccessDeniedState";
import { ActionFeedback } from "../components/ui/ActionFeedback";
import { Button } from "../components/ui/Button";
import { ContentState } from "../components/ui/ContentState";
import { Icon } from "../components/ui/Icon";
import { PageHeader } from "../components/ui/PageHeader";
import { SelectField } from "../components/ui/SelectField";
import { TextField } from "../components/ui/TextField";
import {
  AccessExitDialog,
  ExceptionalClosureDialog,
  GateScene,
  OpenAccessList,
  type AccessRecord,
  useAccessExit,
  useOpenAccessRecords,
} from "../features/access-records";
import { plateIncludes } from "../features/vehicle-plates/vehiclePlate";
import { campusTimeZone } from "../lib/campusTime";
import { useAuthenticatedSession } from "../features/authentication";
import {
  canProfileAccessRoute,
  profileHasCapability,
} from "../routes/routeMetadata";
import { ExitDeadlineAlert } from "../features/access-records/components/ExitDeadlineAlert";
import { useExitDeadlineExtension } from "../features/access-records/hooks/useExitDeadlineExtension";
import { useServerNow } from "../lib/useServerNow";
import {
  monitorsExitDeadlines,
  putOverdueFirst,
} from "../features/access-records/model/exitDeadline";

interface Passage {
  vehicleType?: string | null;
}

interface LocationState {
  notice?: string;
  /** Vehicle of the entry that has just been registered. */
  passage?: Passage;
  /** Vehicle chosen on the overview. It only fills the search. */
  plate?: string;
}

interface ExceptionalSelection {
  record: AccessRecord;
  trigger: HTMLButtonElement;
}

const updateTimeFormatter = new Intl.DateTimeFormat("pt-BR", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  timeZone: campusTimeZone,
});

export function OpenAccessPage() {
  const { user } = useAuthenticatedSession();
  const location = useLocation();
  const navigate = useNavigate();
  const searchRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState(
    () => (location.state as LocationState | null)?.plate ?? "",
  );
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [navigationNotice, setNavigationNotice] = useState(
    (location.state as LocationState | null)?.notice ?? null,
  );
  const [passage, setPassage] = useState<Passage | null>(
    (location.state as LocationState | null)?.passage ?? null,
  );
  const [exceptionalSelection, setExceptionalSelection] =
    useState<ExceptionalSelection | null>(null);
  const accessRecords = useOpenAccessRecords();
  const exit = useAccessExit(accessRecords, ({ vehicleType }) =>
    setPassage({ vehicleType }),
  );
  const extension = useExitDeadlineExtension(accessRecords.refresh);
  const serverNow = useServerNow(accessRecords.serverTime);
  const canRegisterExit = profileHasCapability(
    user.profileName,
    "operate-general-access",
  );
  const canExceptionallyClose = profileHasCapability(
    user.profileName,
    "exceptionally-close-general-access",
  );

  // The browser keeps the state of each history entry. Without this, the notice
  // would come back with the back button or a reload. The search stays.
  useEffect(() => {
    const state = location.state as LocationState | null;
    if (!state?.notice) return;
    navigate(location, {
      replace: true,
      state: state.plate ? { plate: state.plate } : null,
    });
  }, [location, navigate]);

  const availableCategories = useMemo(
    () => [
      ...new Set(accessRecords.records.map((record) => record.categoryName)),
    ],
    [accessRecords.records],
  );
  const categoriesKey = JSON.stringify(availableCategories);
  const [previousCategoriesKey, setPreviousCategoriesKey] =
    useState(categoriesKey);

  if (previousCategoriesKey !== categoriesKey) {
    setPreviousCategoriesKey(categoriesKey);
    if (
      selectedCategory !== null &&
      !availableCategories.includes(selectedCategory)
    ) {
      setSelectedCategory(null);
    }
  }

  const filteredRecords = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase("pt-BR");
    const matches = accessRecords.records.filter(
      (record) =>
        (selectedCategory === null ||
          record.categoryName === selectedCategory) &&
        (normalizedQuery === "" ||
          plateIncludes(record.plate, normalizedQuery) ||
          [
            record.driverName,
            record.categoryName,
            getAccessCategoryLabel(record.categoryName),
            record.objective,
          ].some((value) =>
            value.toLocaleLowerCase("pt-BR").includes(normalizedQuery),
          )),
    );
    return putOverdueFirst(matches, serverNow);
  }, [accessRecords.records, query, selectedCategory, serverNow]);

  const hasActiveFilters = query.trim() !== "" || selectedCategory !== null;

  const notice = accessRecords.notice ?? navigationNotice;

  function dismissNotice() {
    accessRecords.clearNotice();
    setPassage(null);
    setNavigationNotice(null);
  }

  function openExitDialog(record: AccessRecord, trigger: HTMLButtonElement) {
    setPassage(null);
    setNavigationNotice(null);
    extension.clear();
    exit.request(record, trigger);
  }

  function openExceptionalDialog(
    record: AccessRecord,
    trigger: HTMLButtonElement,
  ) {
    if (!canExceptionallyClose || accessRecords.closingId !== null) return;
    setPassage(null);
    setNavigationNotice(null);
    setExceptionalSelection({ record, trigger });
  }

  function closeExceptionalDialog() {
    if (accessRecords.closingId !== null) return;
    setExceptionalSelection(null);
  }

  if (accessRecords.status === "denied") {
    return (
      <AccessDeniedState message={accessRecords.queryError ?? undefined} />
    );
  }

  return (
    <div>
      {monitorsExitDeadlines(user.profileName) && (
        <ExitDeadlineAlert
          access={accessRecords}
          extension={extension}
          onExit={openExitDialog}
          onOpenAccessPage
        />
      )}
      <PageHeader
        icon="car"
        action={
          canProfileAccessRoute(user.profileName, "/acessos/novo") ? (
            <Link className="ui-button ui-button--primary" to="/acessos/novo">
              <Icon name="gate-open" size={20} /> Registrar entrada
            </Link>
          ) : undefined
        }
        description={
          canRegisterExit
            ? "Confira a placa e o condutor antes de registrar a saída."
            : "Consulte os veículos que ainda não saíram do campus."
        }
        title="Acessos em aberto"
      />

      {notice && (
        <ActionFeedback
          className="font-semibold"
          floating
          focusOnChange={Boolean(accessRecords.notice)}
          message={notice}
          onDismiss={dismissNotice}
          scene={passage && <GateScene vehicleType={passage.vehicleType} />}
          tone="success"
        />
      )}

      {accessRecords.queryError && (
        <ContentState
          action={
            <Button
              disabled={
                accessRecords.isRefreshing || accessRecords.closingId !== null
              }
              onClick={() => void accessRecords.refresh()}
              type="button"
              variant="secondary"
            >
              Tentar novamente
            </Button>
          }
          className="mt-6"
          title={accessRecords.queryError}
          variant="error"
        />
      )}

      <section
        aria-busy={
          accessRecords.isRefreshing || accessRecords.status === "loading"
        }
        aria-labelledby="open-access-list-title"
        className="mt-6 rounded-xl border border-line bg-surface"
      >
        <div className="p-4 sm:p-6">
          <h2 className="sr-only" id="open-access-list-title">
            Veículos aguardando saída
          </h2>

          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 lg:grid-cols-[minmax(18rem,1fr)_auto_auto]">
            <div className="col-span-2 lg:col-span-1">
              <label className="sr-only" htmlFor="open-search">
                Buscar acesso aberto
              </label>
              <div className="relative">
                <Icon
                  className="pointer-events-none absolute left-4 top-1/2 z-10 -translate-y-1/2 text-ink-soft"
                  name="search"
                  size={22}
                />
                <TextField
                  className="open-access-search-field min-h-13 rounded-xl"
                  id="open-search"
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Placa, condutor, categoria ou objetivo"
                  ref={searchRef}
                  type="search"
                  value={query}
                />
              </div>
            </div>

            {accessRecords.status === "ready" && (
              <>
                <div className="text-sm lg:px-2">
                  <div>
                    <p
                      aria-live="polite"
                      className="text-base font-bold text-ink"
                    >
                      {accessRecords.records.length} em aberto
                      {hasActiveFilters &&
                        ` · ${filteredRecords.length} exibido(s)`}
                    </p>
                    {accessRecords.lastUpdatedAt && (
                      <p className="mt-0.5 text-xs text-ink-soft">
                        Última atualização:{" "}
                        {updateTimeFormatter.format(
                          accessRecords.lastUpdatedAt,
                        )}
                      </p>
                    )}
                  </div>
                </div>
                <Button
                  className="min-h-13 whitespace-nowrap rounded-xl px-5"
                  disabled={
                    accessRecords.isRefreshing ||
                    accessRecords.closingId !== null
                  }
                  onClick={() => void accessRecords.refresh()}
                  type="button"
                  variant="secondary"
                >
                  <Icon
                    className={accessRecords.isRefreshing ? "animate-spin" : ""}
                    name="refresh"
                    size={19}
                  />
                  {accessRecords.isRefreshing
                    ? "Atualizando…"
                    : "Atualizar lista"}
                </Button>
              </>
            )}
          </div>

          {accessRecords.status === "ready" &&
            availableCategories.length > 0 && (
              <div className="mt-4">
                <div className="sm:hidden">
                  <label
                    className="text-sm font-semibold text-ink"
                    htmlFor="open-category-filter"
                  >
                    Categoria
                  </label>
                  <SelectField
                    className="mt-2"
                    id="open-category-filter"
                    onValueChange={(value) =>
                      setSelectedCategory(value || null)
                    }
                    options={[
                      { label: "Todas as categorias", value: "" },
                      ...availableCategories.map((category) => ({
                        label: getAccessCategoryLabel(category),
                        value: category,
                      })),
                    ]}
                    value={selectedCategory ?? ""}
                  />
                </div>

                <fieldset className="hidden sm:block">
                  <legend className="text-sm font-semibold text-ink">
                    Filtrar por categoria
                  </legend>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button
                      aria-pressed={selectedCategory === null}
                      className="rounded-full"
                      onClick={() => setSelectedCategory(null)}
                      type="button"
                      variant={
                        selectedCategory === null ? "primary" : "secondary"
                      }
                    >
                      Todos
                    </Button>
                    {availableCategories.map((category) => {
                      const isSelected = selectedCategory === category;

                      return (
                        <Button
                          aria-pressed={isSelected}
                          className="rounded-full"
                          key={getAccessCategoryLabel(category)}
                          onClick={() => setSelectedCategory(category)}
                          type="button"
                          variant={isSelected ? "primary" : "secondary"}
                        >
                          {getAccessCategoryLabel(category)}
                        </Button>
                      );
                    })}
                  </div>
                </fieldset>
              </div>
            )}

          {accessRecords.isRefreshing && (
            <p
              className="mt-3 text-sm font-semibold text-ink-soft"
              role="status"
            >
              Atualizando a lista. Os dados anteriores continuam disponíveis.
            </p>
          )}

          {accessRecords.status === "loading" ? (
            <ContentState
              className="my-8"
              title="Carregando acessos em aberto…"
              variant="loading"
            />
          ) : accessRecords.status ===
            "error" ? null : filteredRecords.length === 0 ? (
            <ContentState
              className="my-8"
              description={
                hasActiveFilters
                  ? "Ajuste a busca ou escolha outra categoria para ver outros acessos."
                  : canRegisterExit
                    ? "Registre uma nova entrada quando necessário."
                    : "Os veículos aparecem aqui quando a portaria registra a entrada."
              }
              icon="car"
              title="Nenhum acesso aberto encontrado"
              variant="empty"
            />
          ) : (
            <OpenAccessList
              canExceptionallyClose={canExceptionallyClose}
              closingId={accessRecords.closingId}
              closingOperation={accessRecords.closingOperation}
              onExceptionalClosure={openExceptionalDialog}
              onExit={canRegisterExit ? openExitDialog : undefined}
              records={filteredRecords}
              serverNow={serverNow}
            />
          )}
        </div>
      </section>

      {exit.dialog && <AccessExitDialog {...exit.dialog} />}

      {exceptionalSelection && (
        <ExceptionalClosureDialog
          onCancel={closeExceptionalDialog}
          onClosed={() => setExceptionalSelection(null)}
          onConfirm={(input) =>
            accessRecords.exceptionallyCloseRecord(
              exceptionalSelection.record,
              input,
            )
          }
          record={exceptionalSelection.record}
          returnFocusTo={exceptionalSelection.trigger}
        />
      )}
    </div>
  );
}
