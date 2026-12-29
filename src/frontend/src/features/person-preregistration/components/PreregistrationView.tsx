import { useEffect, useId, useRef, useState } from "react";
import { ActionFeedback } from "../../../components/ui/ActionFeedback";
import { Button } from "../../../components/ui/Button";
import { Icon } from "../../../components/ui/Icon";
import { PageHeader } from "../../../components/ui/PageHeader";
import { TextField } from "../../../components/ui/TextField";
import { consultOnlyDescription } from "../../../routes/routeMetadata";
import type {
  PreregistrationCatalogStatus,
  PreregistrationDraft,
  PreregistrationListItem,
  PreregistrationSearchDraft,
} from "../model/preregistrationPresentation";
import { PreregistrationCatalog } from "./PreregistrationCatalog";
import { PreregistrationForm } from "./PreregistrationForm";
interface Props {
  items: readonly PreregistrationListItem[];
  notice?: string | null;
  /** Absent when the profile only consults the list. */
  onCreate?: (draft: PreregistrationDraft) => Promise<boolean>;
  onSearch: (filters: PreregistrationSearchDraft) => void;
  onRetry: () => void;
  status: PreregistrationCatalogStatus;
  readError?: string | null;
  mutationError?: string | null;
  fieldErrors?: Record<string, string>;
  possibleDuplicate?: boolean;
  uncertain?: boolean;
  pending?: boolean;
  /** True when the person is already typing somewhere else. */
  keepFocus?: boolean;
  onEdit?: () => void;
  onOpenForm?: () => void;
  /** Present when an unanswered registration can be sent again safely. */
  onRetryRegistration?: () => Promise<boolean>;
  /** Why it was refused. The open form shows it at the field. */
  retryRefusal?: string | null;
  onAddVehicle?: (person: PreregistrationListItem) => void;
  onCorrectType?: (
    person: PreregistrationListItem,
    trigger: HTMLButtonElement,
  ) => void;
  onDeactivate?: (person: PreregistrationListItem) => void;
  page?: number;
  totalCount?: number;
  onPageChange?: (page: number) => void;
}
export function PreregistrationView({
  items,
  notice,
  onCreate,
  onSearch,
  onRetry,
  status,
  readError,
  mutationError,
  fieldErrors,
  possibleDuplicate,
  uncertain,
  pending,
  keepFocus = false,
  onEdit,
  onOpenForm,
  onRetryRegistration,
  retryRefusal,
  onAddVehicle,
  onCorrectType,
  onDeactivate,
  page = 1,
  totalCount,
  onPageChange,
}: Props) {
  const id = useId(),
    trigger = useRef<HTMLButtonElement>(null),
    wasOpen = useRef(false),
    noticeRef = useRef<HTMLDivElement>(null);
  const [formOpen, setFormOpen] = useState(false),
    [filters, setFilters] = useState<PreregistrationSearchDraft>({
      query: "",
      includeInactive: false,
    });
  useEffect(() => {
    if (wasOpen.current && !formOpen) trigger.current?.focus();
    wasOpen.current = formOpen;
  }, [formOpen]);
  useEffect(() => {
    if (notice) noticeRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [notice]);
  const retryAction = onRetryRegistration && (
    <Button
      onClick={() => {
        void onRetryRegistration().then((saved) => {
          if (saved) setFormOpen(false);
        });
      }}
    >
      Tentar de novo
    </Button>
  );
  const pages = Math.max(1, Math.ceil((totalCount ?? items.length) / 25));
  return (
    <div className="min-w-0">
      <PageHeader
        icon="car"
        action={
          onCreate && status !== "denied" ? (
            <Button
              disabled={formOpen || pending || uncertain}
              onClick={() => {
                onOpenForm?.();
                setFormOpen(true);
              }}
              ref={trigger}
            >
              <Icon name="plus" size={18} />
              Novo pré-cadastro
            </Button>
          ) : undefined
        }
        description={
          onCreate
            ? "Cadastre condutores vinculados ao campus e associe seus veículos para agilizar o atendimento."
            : consultOnlyDescription
        }
        title="Pré-cadastro de condutores"
      />
      {status === "denied" ? (
        <div className="mt-6">
          <PreregistrationCatalog
            items={[]}
            onRetry={onRetry}
            status={status}
          />
        </div>
      ) : (
        <>
          {onCreate && formOpen && (
            <PreregistrationForm
              onCancel={() => setFormOpen(false)}
              keepFocus={keepFocus}
              onEdit={onEdit}
              pending={pending}
              retryAction={retryAction}
              onSubmit={async (draft) => {
                const success = await onCreate(draft);
                if (success) setFormOpen(false);
                return success;
              }}
              possibleDuplicate={possibleDuplicate}
              serverErrors={fieldErrors}
              serverMessage={mutationError}
              uncertain={uncertain}
            />
          )}
          <div className="mt-5" ref={noticeRef}>
            <ActionFeedback
              focusOnChange={!formOpen}
              message={notice}
              tone="success"
            />
            {!formOpen && onRetryRegistration && pending && (
              <ActionFeedback message="Enviando de novo…" tone="info" />
            )}
            {!formOpen && (
              <ActionFeedback
                action={retryAction}
                focusOnChange={!keepFocus}
                message={
                  retryRefusal
                    ? `${retryRefusal} O pré-cadastro não foi gravado. Para continuar, abra um novo pré-cadastro e preencha de novo.`
                    : mutationError
                }
                tone="error"
              />
            )}
          </div>
          {uncertain && !onRetryRegistration && (
            <div className="mt-4 rounded-xl border border-line bg-surface-subtle p-4 text-sm leading-6 text-text">
              <p>
                O resultado continua incerto. A consulta não repete o envio;
                ausência momentânea na lista não prova que ele falhou. Confira o
                cadastro com o responsável antes de iniciar outra operação.
              </p>
              <Button
                className="mt-3"
                disabled={status === "loading"}
                onClick={onRetry}
                variant="secondary"
              >
                Consultar resultado sem reenviar
              </Button>
            </div>
          )}
          <section
            aria-labelledby={`${id}-search-title`}
            className="mt-6 overflow-hidden rounded-xl border border-line bg-surface text-text"
          >
            <div className="filter-panel rounded-b-none! p-5 sm:p-6">
              <h2 className="text-xl font-semibold" id={`${id}-search-title`}>
                Encontre um pré-cadastro
              </h2>
              <form
                className="mt-5 flex flex-wrap items-end gap-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (status !== "loading")
                    onSearch({ ...filters, query: filters.query.trim() });
                }}
              >
                <div className="min-w-0 flex-1 basis-72">
                  <label
                    className="block text-sm font-semibold"
                    htmlFor={`${id}-query`}
                  >
                    Nome ou placa
                  </label>
                  <TextField
                    autoComplete="off"
                    className="mt-2 w-full"
                    id={`${id}-query`}
                    maxLength={80}
                    onChange={(event) =>
                      setFilters({ ...filters, query: event.target.value })
                    }
                    type="search"
                    value={filters.query}
                  />
                </div>
                <label className="flex min-h-12 items-center gap-3 text-sm">
                  <input
                    checked={filters.includeInactive}
                    className="size-5 accent-primary"
                    onChange={(event) =>
                      setFilters({
                        ...filters,
                        includeInactive: event.target.checked,
                      })
                    }
                    type="checkbox"
                  />
                  Incluir inativos
                </label>
                <div className="flex flex-wrap gap-3">
                  <Button disabled={status === "loading"} type="submit">
                    <Icon name="search" size={18} />
                    Aplicar filtros
                  </Button>
                  <Button
                    disabled={status === "loading"}
                    onClick={() => {
                      const empty = { query: "", includeInactive: false };
                      setFilters(empty);
                      onSearch(empty);
                    }}
                    variant="secondary"
                  >
                    Limpar filtros
                  </Button>
                </div>
              </form>
            </div>
            <div className="p-5 sm:p-6">
              <PreregistrationCatalog
                errorMessage={readError}
                items={items}
                locked={pending || uncertain || formOpen}
                onAddVehicle={onAddVehicle}
                onCorrectType={onCorrectType}
                onDeactivate={onDeactivate}
                onRetry={onRetry}
                readOnly={!onCreate}
                status={status}
              />
            </div>
            {status === "ready" && onPageChange && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line p-5">
                <p className="text-sm text-text-muted">
                  Página {page} de {pages} · {totalCount} vínculo(s)
                </p>
                <div className="flex gap-3">
                  <Button
                    disabled={page <= 1}
                    onClick={() => onPageChange(page - 1)}
                    variant="secondary"
                  >
                    Anterior
                  </Button>
                  <Button
                    disabled={page >= pages}
                    onClick={() => onPageChange(page + 1)}
                    variant="secondary"
                  >
                    Próxima
                  </Button>
                </div>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
