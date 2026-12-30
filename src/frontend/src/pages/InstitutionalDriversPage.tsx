import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";

import { AccessDeniedState } from "../components/ui/AccessDeniedState";
import { ActionFeedback } from "../components/ui/ActionFeedback";
import { Button } from "../components/ui/Button";
import { useConfirmation } from "../components/ui/confirmationContext";
import { ContentState } from "../components/ui/ContentState";
import { Icon } from "../components/ui/Icon";
import { PageHeader } from "../components/ui/PageHeader";
import { useAuthenticatedSession } from "../features/authentication";
import {
  authorizeInstitutionalDriver,
  deactivateInstitutionalDriver,
  filterDriversByName,
  InstitutionalDriverCatalog,
  InstitutionalDriverForm,
  listInactiveInstitutionalDrivers,
  listInstitutionalDrivers,
  reactivateInstitutionalDriver,
  type InstitutionalDriver,
  type InstitutionalDriverField,
  type InstitutionalDriverInput,
  type InstitutionalDriverView,
} from "../features/institutional-drivers";
import { getOpenTripNotice } from "../features/institutional-usages/model/openTripNotice";
import { focusIsFree } from "../lib/focus";
import { plainText } from "../lib/plainText";
import {
  describeApiError,
  getApiValidationErrors,
} from "../services/api-errors";
import {
  createRequestKeys,
  wasDeactivatedLater,
  wasSavedWithOtherData,
} from "../services/requestKey";
import { checkAfterWrite, mayHaveBeenSaved } from "../services/writeOutcome";
import {
  consultOnlyDescription,
  profileHasCapability,
} from "../routes/routeMetadata";

const driverFieldNames: Record<string, InstitutionalDriverField> = {
  documentNumber: "documentNumber",
  documentType: "documentType",
  name: "name",
};

interface InactiveDrivers {
  drivers: InstitutionalDriver[];
  status: "loading" | "ready" | "error";
}

/** The button was disabled during the check, so the dialog lost track of it. */
function restoreFocus(element: Element | null) {
  window.requestAnimationFrame(() => {
    if (element instanceof HTMLElement) element.focus();
  });
}

export function InstitutionalDriversPage() {
  const confirmAction = useConfirmation();
  const { user } = useAuthenticatedSession();
  const canManage = profileHasCapability(
    user.profileName,
    "manage-institutional-catalogs",
  );
  const canViewInactive = profileHasCapability(
    user.profileName,
    "view-supervision-records",
  );
  const [drivers, setDrivers] = useState<InstitutionalDriver[]>([]);
  const [status, setStatus] = useState<
    "loading" | "ready" | "error" | "denied"
  >("loading");
  const [view, setView] = useState<InstitutionalDriverView>("active");
  const [inactive, setInactive] = useState<InactiveDrivers>({
    drivers: [],
    status: "loading",
  });
  const inactiveRequest = useRef(0);
  const driversRequest = useRef(0);
  const refreshingDrivers = useRef(false);
  const [catalogFocusRequest, setCatalogFocusRequest] = useState(0);
  const [query, setQuery] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formErrorAction, setFormErrorAction] = useState<ReactNode>(null);
  const [serverErrors, setServerErrors] = useState<
    Partial<Record<InstitutionalDriverField, string>>
  >({});
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  /** A late finding must not take the cursor from who is already typing. */
  const [keepFocus, setKeepFocus] = useState(false);
  const [requestKeys] = useState(createRequestKeys);

  const loadDrivers = useCallback(async () => {
    setStatus("loading");
    setDrivers([]);
    setErrorMessage(null);
    setNotice(null);
    setFormError(null);
    setServerErrors({});
    try {
      setDrivers(await listInstitutionalDrivers());
      setStatus("ready");
    } catch (error) {
      const description = describeApiError(error);
      setDrivers([]);
      setStatus(description.kind === "access-denied" ? "denied" : "error");
      setErrorMessage(description.message);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void listInstitutionalDrivers()
      .then((response) => {
        if (!active) return;
        setDrivers(response);
        setStatus("ready");
      })
      .catch((error: unknown) => {
        if (!active) return;
        const description = describeApiError(error);
        setDrivers([]);
        setStatus(description.kind === "access-denied" ? "denied" : "error");
        setErrorMessage(description.message);
      });
    return () => {
      active = false;
    };
  }, []);

  /** Reads the list behind what the person is doing. */
  async function refreshDrivers() {
    const request = ++driversRequest.current;
    refreshingDrivers.current = true;
    const current = await listInstitutionalDrivers().catch(() => null);
    if (request !== driversRequest.current) return;
    refreshingDrivers.current = false;
    if (current) setDrivers(current);
  }

  /** A read that started before this change does not have it, so it starts again. */
  function changeDrivers(
    change: (current: InstitutionalDriver[]) => InstitutionalDriver[],
  ) {
    setDrivers(change);
    if (refreshingDrivers.current) void refreshDrivers();
  }

  const shownDrivers = view === "active" ? drivers : inactive.drivers;
  const filteredDrivers = useMemo(
    () => filterDriversByName(shownDrivers, query),
    [query, shownDrivers],
  );

  async function loadInactiveDrivers() {
    const request = ++inactiveRequest.current;
    setInactive({ drivers: [], status: "loading" });
    try {
      const response = await listInactiveInstitutionalDrivers();
      if (request !== inactiveRequest.current) return;
      setInactive({ drivers: response, status: "ready" });
    } catch (error) {
      if (request !== inactiveRequest.current) return;
      const description = describeApiError(error);
      setInactive({ drivers: [], status: "error" });
      if (description.kind === "access-denied") {
        setStatus("denied");
        setErrorMessage(description.message);
      }
    }
  }

  function changeView(nextView: InstitutionalDriverView, nextQuery = "") {
    setErrorMessage(null);
    setNotice(null);
    setQuery(nextQuery);
    setView(nextView);
    if (nextView === "inactive") void loadInactiveDrivers();
  }

  function clearFormError() {
    setFormError(null);
    setFormErrorAction(null);
  }

  function openForm() {
    if (pendingAction) return;
    setErrorMessage(null);
    setNotice(null);
    clearFormError();
    setServerErrors({});
    requestKeys.startOver();
    setFormOpen(true);
  }

  function showInactiveNamesake(name: string) {
    setFormOpen(false);
    changeView("inactive", name);
    setCatalogFocusRequest((current) => current + 1);
  }

  const authorize = (input: InstitutionalDriverInput) =>
    requestKeys.send(input, authorizeInstitutionalDriver);

  /** Returns null when the person goes back to the form. */
  async function authorizeOnceConfirmed(input: InstitutionalDriverInput) {
    try {
      return await authorize(input);
    } catch (error) {
      const duplicate = getApiValidationErrors(error).possibleDuplicate;
      // A deactivated driver has a better way out than a second registration.
      if (!duplicate || /desativado/i.test(duplicate)) throw error;
      const confirmed = await confirmAction({
        cancelLabel: "Voltar ao formulário",
        confirmLabel: "É outra pessoa, autorizar",
        description: `${duplicate} Antes, prefira voltar e ${
          input.documentNumber ? "usar" : "informar o documento ou"
        } um nome que diferencie as duas pessoas.`,
        title: "Este motorista já foi cadastrado?",
        tone: "positive",
      });
      if (!confirmed) return null;
      return authorize({ ...input, confirmPossibleDuplicate: true });
    }
  }

  /**
   * Nothing is sent again by itself. The list has no document, so an equal name
   * does not prove who was authorized. The same request, sent again, does.
   */
  async function checkAuthorization({ name }: InstitutionalDriverInput) {
    const current = await checkAfterWrite(listInstitutionalDrivers);
    setKeepFocus(!focusIsFree());
    if (current) changeDrivers(() => current);
    const sameName = current?.some(
      (driver) => plainText(driver.name) === plainText(name),
    );
    setFormError(
      sameName
        ? `Há uma autorização em nome de ${name}. Para saber se é a mesma pessoa, autorize de novo: nada será gravado duas vezes.`
        : current
          ? `A autorização de ${name} não consta na lista. Confira os dados e autorize de novo.`
          : `${name} pode ter sido autorizado, mas não foi possível conferir. Verifique a rede e autorize de novo: nada será gravado duas vezes.`,
    );
  }

  /** `active` is what the action wanted. The list says if it happened. */
  async function checkState(
    driver: InstitutionalDriver,
    active: boolean,
    trigger: Element | null,
  ) {
    const current = await checkAfterWrite(listInstitutionalDrivers);
    setKeepFocus(!focusIsFree(trigger));
    if (current) changeDrivers(() => current);
    if (!current) {
      setErrorMessage(
        `A autorização de ${driver.name} pode ter sido ${active ? "reativada" : "desativada"}, mas não foi possível conferir. Verifique a rede e atualize a página antes de tentar de novo.`,
      );
      return;
    }
    if (current.some(({ id }) => id === driver.id) !== active) {
      setErrorMessage(
        `A autorização de ${driver.name} continua ${active ? "desativada" : "ativa"}. Tente de novo.`,
      );
      return;
    }
    if (active)
      setInactive((shown) => ({
        ...shown,
        drivers: shown.drivers.filter((item) => item.id !== driver.id),
      }));
    setNotice(
      `A autorização de ${driver.name} já está ${active ? "ativa" : "desativada"}, por você ou por outra pessoa.`,
    );
  }

  async function authorizeDriver(input: InstitutionalDriverInput) {
    if (!formOpen || pendingAction) return;
    setKeepFocus(false);
    setPendingAction("authorize");
    setErrorMessage(null);
    setNotice(null);
    clearFormError();
    setServerErrors({});
    try {
      const created = input.confirmPossibleDuplicate
        ? await authorize(input)
        : await authorizeOnceConfirmed(input);
      if (!created) {
        window.requestAnimationFrame(() =>
          document.getElementById("driver-name")?.focus(),
        );
        return;
      }
      // The check after an unknown result may have listed it already.
      changeDrivers((current) => [
        created,
        ...current.filter(({ id }) => id !== created.id),
      ]);
      if (view === "inactive") changeView("active");
      setNotice("Motorista institucional autorizado com sucesso.");
      setFormOpen(false);
    } catch (error) {
      const validationErrors = getApiValidationErrors(error);
      const nextServerErrors: Partial<
        Record<InstitutionalDriverField, string>
      > = {};
      for (const [apiField, message] of Object.entries(validationErrors)) {
        if (apiField === "document") {
          nextServerErrors.documentType = message;
          nextServerErrors.documentNumber = message;
          continue;
        }
        const formField = driverFieldNames[apiField];
        if (formField) nextServerErrors[formField] = message;
      }
      const description = describeApiError(error);
      if (description.kind === "access-denied") {
        setStatus("denied");
        setErrorMessage(description.message);
      } else if (mayHaveBeenSaved(description)) {
        await checkAuthorization(input);
      } else if (wasSavedWithOtherData(error)) {
        setFormError(
          "O envio anterior foi salvo, com os dados de antes da alteração. Se ele está errado, desative-o na lista. Depois, autorize este de novo.",
        );
        void refreshDrivers();
      } else if (wasDeactivatedLater(error)) {
        setFormErrorAction(
          <Button
            onClick={() => showInactiveNamesake(input.name)}
            type="button"
            variant="secondary"
          >
            Ver motorista desativado
          </Button>,
        );
        setFormError(
          `${input.name} já tinha sido autorizado e depois foi desativado. Nada novo foi gravado. Para autorizar de novo, reative o cadastro nos desativados.`,
        );
      } else {
        setServerErrors(nextServerErrors);
        const namesake = validationErrors.possibleDuplicate;
        if (namesake) {
          setFormErrorAction(
            <div className="flex flex-wrap gap-3">
              <Button
                onClick={() => showInactiveNamesake(input.name)}
                type="button"
                variant="secondary"
              >
                Ver motorista desativado
              </Button>
              <Button
                className="border-transparent! bg-transparent! underline underline-offset-4"
                onClick={() =>
                  void authorizeDriver({
                    ...input,
                    confirmPossibleDuplicate: true,
                  })
                }
                type="button"
                variant="secondary"
              >
                É outra pessoa, autorizar
              </Button>
            </div>,
          );
        }
        setFormError(
          Object.keys(nextServerErrors).length > 0
            ? "Revise os campos destacados e tente novamente."
            : (namesake ?? validationErrors.driver ?? description.message),
        );
      }
    } finally {
      setPendingAction(null);
    }
  }

  async function deactivateDriver(driver: InstitutionalDriver) {
    if (pendingAction) return;
    const trigger = document.activeElement;
    setPendingAction(`check-${driver.id}`);
    const tripNotice = await getOpenTripNotice(
      (usage) => usage.driverId === driver.personId,
      (usage) =>
        `Este motorista está em viagem com o veículo ${usage.plate ?? usage.vehicleIdentification ?? "da frota"}.`,
    );
    setPendingAction(null);
    const confirmed = await confirmAction({
      confirmLabel: "Desativar autorização",
      description: `${tripNotice}${driver.name} deixará de aparecer na lista de motoristas autorizados. Os registros anteriores serão preservados.`,
      title: "Desativar autorização?",
      tone: "danger",
    });
    if (!confirmed) {
      restoreFocus(trigger);
      return;
    }
    setPendingAction(`deactivate-${driver.id}`);
    setKeepFocus(false);
    setNotice(null);
    setErrorMessage(null);
    setFormError(null);
    setServerErrors({});
    try {
      await deactivateInstitutionalDriver(driver.id);
      changeDrivers((current) =>
        current.filter((item) => item.id !== driver.id),
      );
      setNotice(`Autorização de ${driver.name} desativada com sucesso.`);
    } catch (error) {
      const description = describeApiError(error);
      if (description.kind === "access-denied") setStatus("denied");
      if (mayHaveBeenSaved(description))
        await checkState(driver, false, trigger);
      else setErrorMessage(description.message);
    } finally {
      setPendingAction(null);
    }
  }

  /** Returns false when the person decides to keep the driver deactivated. */
  async function reactivateOnceConfirmed(driver: InstitutionalDriver) {
    try {
      await reactivateInstitutionalDriver(driver.id);
    } catch (error) {
      const duplicate = getApiValidationErrors(error).possibleDuplicate;
      if (!duplicate) throw error;
      const confirmed = await confirmAction({
        cancelLabel: "Manter desativado",
        confirmLabel: "É outra pessoa, reativar",
        description: `${duplicate} Os dois passarão a aparecer na escolha de motorista da viagem.`,
        title: `Reativar ${driver.name}?`,
        tone: "positive",
      });
      if (!confirmed) return false;
      await reactivateInstitutionalDriver(driver.id, {
        confirmPossibleDuplicate: true,
      });
    }
    return true;
  }

  async function reactivateDriver(driver: InstitutionalDriver) {
    if (pendingAction) return;
    const trigger = document.activeElement;
    setPendingAction(`reactivate-${driver.id}`);
    setKeepFocus(false);
    setNotice(null);
    setErrorMessage(null);
    try {
      if (!(await reactivateOnceConfirmed(driver))) {
        // A frame may come before the render, and a disabled button takes no focus.
        flushSync(() => setPendingAction(null));
        restoreFocus(trigger);
        return;
      }
      setInactive((current) => ({
        ...current,
        drivers: current.drivers.filter((item) => item.id !== driver.id),
      }));
      changeDrivers((current) => [
        driver,
        ...current.filter((item) => item.id !== driver.id),
      ]);
      setQuery("");
      setNotice(
        `Autorização de ${driver.name} reativada. As viagens anteriores continuam no mesmo cadastro.`,
      );
    } catch (error) {
      const description = describeApiError(error);
      if (description.kind === "access-denied") setStatus("denied");
      if (mayHaveBeenSaved(description)) {
        await checkState(driver, true, trigger);
        return;
      }
      setErrorMessage(
        getApiValidationErrors(error).driver ??
          (description.status === 404
            ? "Este cadastro não foi encontrado. Volte aos ativos e abra os desativados de novo."
            : description.message),
      );
      // Someone else may have reactivated this driver first.
      if (description.status === 409) void refreshDrivers();
    } finally {
      setPendingAction(null);
    }
  }

  if (status === "denied")
    return <AccessDeniedState message={errorMessage ?? undefined} />;

  return (
    <div>
      <PageHeader
        icon="id-card"
        action={
          canManage ? (
            <button
              className="ui-button ui-button--primary"
              disabled={pendingAction !== null}
              onClick={openForm}
              type="button"
            >
              <Icon name="plus" size={18} /> Nova autorização
            </button>
          ) : undefined
        }
        description={
          canManage
            ? "Mantenha as autorizações ativas usadas nas movimentações da frota. Dados de documento não aparecem no catálogo."
            : canViewInactive
              ? consultOnlyDescription
              : "Consulte os motoristas autorizados; a manutenção é feita pelo setor responsável."
        }
        title={
          canViewInactive ? "Motoristas autorizados" : "Conferir motoristas"
        }
      />

      {notice && (
        <ActionFeedback
          className="mt-6"
          floating
          focusOnChange={!keepFocus}
          message={notice}
          onDismiss={() => setNotice(null)}
          tone="success"
        />
      )}

      {errorMessage && status === "error" && (
        <ContentState
          action={
            <button
              className="ui-button ui-button--secondary"
              onClick={() => void loadDrivers()}
              type="button"
            >
              Tentar novamente
            </button>
          }
          className="mt-6"
          title={errorMessage}
          variant="error"
        />
      )}

      {errorMessage && status === "ready" && (
        <ActionFeedback
          floating
          focusOnChange={!keepFocus}
          message={errorMessage}
          onDismiss={() => setErrorMessage(null)}
          tone="error"
        />
      )}

      {formOpen && status === "ready" && (
        <InstitutionalDriverForm
          busy={pendingAction !== null}
          focusOnError={!keepFocus}
          formError={formError}
          formErrorAction={formErrorAction}
          onCancel={() => setFormOpen(false)}
          onEdit={clearFormError}
          onSubmit={authorizeDriver}
          serverErrors={serverErrors}
        />
      )}

      <InstitutionalDriverCatalog
        canManage={canManage}
        canViewInactive={canViewInactive}
        drivers={shownDrivers}
        filteredDrivers={filteredDrivers}
        focusRequest={catalogFocusRequest}
        onDeactivate={(driver) => void deactivateDriver(driver)}
        onQueryChange={setQuery}
        onReactivate={(driver) => void reactivateDriver(driver)}
        onRetryInactive={() => void loadInactiveDrivers()}
        onViewChange={changeView}
        pendingAction={pendingAction}
        query={query}
        status={view === "active" ? status : inactive.status}
        view={view}
      />
    </div>
  );
}
