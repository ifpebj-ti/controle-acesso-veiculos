import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Link } from "react-router-dom";

import { AccessDeniedState } from "../components/ui/AccessDeniedState";
import { ActionFeedback } from "../components/ui/ActionFeedback";
import { Button } from "../components/ui/Button";
import { useConfirmation } from "../components/ui/confirmationContext";
import { ContentState } from "../components/ui/ContentState";
import { Icon } from "../components/ui/Icon";
import { PageHeader } from "../components/ui/PageHeader";
import { plateIncludes } from "../features/vehicle-plates/vehiclePlate";
import { useAuthenticatedSession } from "../features/authentication";
import {
  createInstitutionalVehicle,
  deactivateInstitutionalVehicle,
  InstitutionalVehicleCatalog,
  InstitutionalVehicleForm,
  listInactiveInstitutionalVehicles,
  listInstitutionalVehicles,
  reactivateInstitutionalVehicle,
  updateInstitutionalVehicle,
  type InstitutionalVehicle,
  type InstitutionalVehicleField,
  type InstitutionalVehicleInput,
  type InstitutionalVehicleView,
} from "../features/institutional-vehicles";
import { getOpenTripNotice } from "../features/institutional-usages/model/openTripNotice";
import {
  describeApiError,
  getApiValidationErrors,
} from "../services/api-errors";
import {
  consultOnlyDescription,
  profileHasCapability,
} from "../routes/routeMetadata";

const vehicleFieldNames: Record<string, InstitutionalVehicleField> = {
  brand: "brand",
  color: "color",
  identification: "identification",
  model: "model",
  plate: "plate",
  vehicleType: "vehicleType",
  year: "year",
};

type FormState =
  { mode: "create" } | { mode: "edit"; vehicle: InstitutionalVehicle } | null;

interface InactiveVehicles {
  status: "loading" | "ready" | "error";
  vehicles: InstitutionalVehicle[];
}

function vehicleLabel(vehicle: InstitutionalVehicleInput) {
  return vehicle.plate ?? vehicle.identification ?? "selecionado";
}

/** The button was disabled during the check, so the dialog lost track of it. */
function restoreFocus(element: Element | null) {
  window.requestAnimationFrame(() => {
    if (element instanceof HTMLElement) element.focus();
  });
}

/** Never through Date, which would drop the microseconds being compared. */
function expectedVersion({ createdAtUtc, updatedAtUtc }: InstitutionalVehicle) {
  return updatedAtUtc === undefined
    ? {}
    : { expectedVersionUtc: updatedAtUtc ?? createdAtUtc };
}

/** Reactivating changes the version. Without the new one, none is sent. */
async function readVersion(vehicle: InstitutionalVehicle) {
  const active = await listInstitutionalVehicles().catch(() => []);
  return (
    active.find(({ id }) => id === vehicle.id) ?? {
      ...vehicle,
      updatedAtUtc: undefined,
    }
  );
}

function isSameFormState(current: FormState, expected: NonNullable<FormState>) {
  if (!current || current.mode !== expected.mode) return false;
  if (current.mode === "create") return true;
  return expected.mode === "edit" && current.vehicle.id === expected.vehicle.id;
}

export function FleetPage() {
  const confirmAction = useConfirmation();
  const { user } = useAuthenticatedSession();
  const canManageFleet = profileHasCapability(
    user.profileName,
    "manage-institutional-catalogs",
  );
  const canViewInactive = profileHasCapability(
    user.profileName,
    "view-supervision-records",
  );
  const [vehicles, setVehicles] = useState<InstitutionalVehicle[]>([]);
  const [status, setStatus] = useState<
    "loading" | "ready" | "error" | "denied"
  >("loading");
  const [view, setView] = useState<InstitutionalVehicleView>("active");
  const [inactive, setInactive] = useState<InactiveVehicles>({
    status: "loading",
    vehicles: [],
  });
  const inactiveRequest = useRef(0);
  const [catalogFocusRequest, setCatalogFocusRequest] = useState(0);
  const [query, setQuery] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [formState, setFormState] = useState<FormState>(null);
  /** Changes when the form must start again from the current data. */
  const [formRevision, setFormRevision] = useState(0);
  /** Someone else saved this vehicle after the form was opened. */
  const [outdated, setOutdated] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formErrorAction, setFormErrorAction] = useState<ReactNode>(null);
  const [serverErrors, setServerErrors] = useState<
    Partial<Record<InstitutionalVehicleField, string>>
  >({});
  const [pendingAction, setPendingAction] = useState<string | null>(null);

  const loadVehicles = useCallback(async () => {
    setStatus("loading");
    setVehicles([]);
    setErrorMessage(null);
    setNotice(null);
    setFormError(null);
    setFormErrorAction(null);
    setServerErrors({});

    try {
      setVehicles(await listInstitutionalVehicles());
      setStatus("ready");
    } catch (error) {
      const description = describeApiError(error);
      setVehicles([]);
      setStatus(description.kind === "access-denied" ? "denied" : "error");
      setErrorMessage(description.message);
    }
  }, []);

  useEffect(() => {
    let active = true;

    void listInstitutionalVehicles()
      .then((response) => {
        if (!active) return;
        setVehicles(response);
        setStatus("ready");
      })
      .catch((error: unknown) => {
        if (!active) return;
        const description = describeApiError(error);
        setVehicles([]);
        setStatus(description.kind === "access-denied" ? "denied" : "error");
        setErrorMessage(description.message);
      });

    return () => {
      active = false;
    };
  }, []);

  const shownVehicles = view === "active" ? vehicles : inactive.vehicles;
  const filteredVehicles = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase("pt-BR");
    if (!normalizedQuery) return shownVehicles;

    return shownVehicles.filter(
      (vehicle) =>
        plateIncludes(vehicle.plate, normalizedQuery) ||
        [
          vehicle.identification,
          vehicle.vehicleType,
          vehicle.brand,
          vehicle.model,
          vehicle.color,
          vehicle.year?.toString(),
        ].some((value) =>
          value?.toLocaleLowerCase("pt-BR").includes(normalizedQuery),
        ),
    );
  }, [query, shownVehicles]);

  async function loadInactiveVehicles() {
    const request = ++inactiveRequest.current;
    setInactive({ status: "loading", vehicles: [] });
    try {
      const response = await listInactiveInstitutionalVehicles();
      if (request !== inactiveRequest.current) return;
      setInactive({ status: "ready", vehicles: response });
    } catch (error) {
      if (request !== inactiveRequest.current) return;
      const description = describeApiError(error);
      setInactive({ status: "error", vehicles: [] });
      if (description.kind === "access-denied") {
        setStatus("denied");
        setErrorMessage(description.message);
      }
    }
  }

  function changeView(nextView: InstitutionalVehicleView, nextQuery = "") {
    setErrorMessage(null);
    setNotice(null);
    setQuery(nextQuery);
    setView(nextView);
    if (nextView === "inactive") void loadInactiveVehicles();
  }

  /** The server text names the obstacle. This offers the way to solve it. */
  function nextStepFor(conflict: string, input: InstitutionalVehicleInput) {
    const linkClass =
      "inline-flex min-h-11 items-center font-bold underline underline-offset-4";
    if (/desativado/i.test(conflict))
      return (
        <Button
          onClick={() => {
            setFormState(null);
            changeView("inactive", input.plate ?? input.identification ?? "");
            setCatalogFocusRequest((current) => current + 1);
          }}
          type="button"
          variant="secondary"
        >
          Ver veículo desativado
        </Button>
      );
    if (/acesso aberto/i.test(conflict))
      return (
        <Link
          className={linkClass}
          state={{ plate: input.plate }}
          to="/acessos/abertos"
        >
          Ver acesso aberto
        </Link>
      );
    if (/pré-cadastro/i.test(conflict))
      return (
        <Link className={linkClass} to="/condutores-vinculados">
          Ver pré-cadastros
        </Link>
      );
    return null;
  }

  /** Returns null when the person goes back to the form. */
  async function createOnceConfirmed(input: InstitutionalVehicleInput) {
    try {
      return {
        message: "Veículo institucional cadastrado com sucesso.",
        vehicle: await createInstitutionalVehicle(input),
      };
    } catch (error) {
      if (!getApiValidationErrors(error).fleetTransfer) throw error;
      const label = vehicleLabel(input);
      const confirmed = await confirmAction({
        cancelLabel: "Voltar ao formulário",
        confirmLabel: "Passar para a frota",
        description: `A placa ${label} já é conhecida pela portaria. Se você confirmar, o veículo passa a ser da frota e mantém o histórico de acessos. Não há como desfazer pelo sistema.`,
        title: "Passar o veículo para a frota?",
        tone: "positive",
      });
      if (!confirmed) return null;
      return {
        message: `Veículo ${label} passou para a frota. O histórico de acessos foi mantido.`,
        vehicle: await createInstitutionalVehicle({
          ...input,
          confirmFleetTransfer: true,
        }),
      };
    }
  }

  function openForm(nextState: FormState) {
    if (pendingAction) return;

    setErrorMessage(null);
    setNotice(null);
    setFormError(null);
    setFormErrorAction(null);
    setServerErrors({});
    setOutdated(false);
    setFormState(nextState);
  }

  async function saveVehicle(input: InstitutionalVehicleInput) {
    if (!formState || pendingAction) return;
    const operationForm = formState;

    setPendingAction("save");
    setOutdated(false);
    setErrorMessage(null);
    setNotice(null);
    setFormError(null);
    setFormErrorAction(null);
    setServerErrors({});

    try {
      if (operationForm.mode === "create") {
        const created = await createOnceConfirmed(input);
        if (!created) {
          window.requestAnimationFrame(() =>
            document.getElementById("fleet-plate")?.focus(),
          );
          return;
        }
        setVehicles((current) => [created.vehicle, ...current]);
        if (view === "inactive") changeView("active");
        setNotice(created.message);
      } else {
        const updated = await updateInstitutionalVehicle(
          operationForm.vehicle.id,
          { ...input, ...expectedVersion(operationForm.vehicle) },
        );
        setVehicles((current) =>
          current.map((vehicle) =>
            vehicle.id === updated.id ? updated : vehicle,
          ),
        );
        setNotice("Dados do veículo atualizados com sucesso.");
      }
      setFormState((current) =>
        isSameFormState(current, operationForm) ? null : current,
      );
    } catch (error) {
      const validationErrors = getApiValidationErrors(error);
      const nextServerErrors: Partial<
        Record<InstitutionalVehicleField, string>
      > = {};

      for (const [apiField, message] of Object.entries(validationErrors)) {
        const formField = vehicleFieldNames[apiField];
        if (formField) nextServerErrors[formField] = message;
      }

      const description = describeApiError(error);
      const vehicleConflict =
        description.kind === "conflict"
          ? validationErrors.vehicle?.trim()
          : undefined;
      const versionConflict =
        description.kind === "conflict" ? validationErrors.version : undefined;
      if (description.kind === "access-denied") {
        setStatus("denied");
        setErrorMessage(description.message);
      } else {
        setServerErrors(nextServerErrors);
        setOutdated(Boolean(versionConflict));
        if (vehicleConflict && operationForm.mode === "create")
          setFormErrorAction(nextStepFor(vehicleConflict, input));
        setFormError(
          versionConflict ||
            vehicleConflict ||
            (Object.keys(nextServerErrors).length > 0
              ? "Revise os campos destacados e tente novamente."
              : description.message),
        );
      }
    } finally {
      setPendingAction(null);
    }
  }

  /** Replaces what was typed, so it only runs when the person asks for it. */
  async function reloadVehicle() {
    if (formState?.mode !== "edit" || pendingAction) return;
    setPendingAction("reload");
    try {
      const response = await listInstitutionalVehicles();
      const current = response.find(({ id }) => id === formState.vehicle.id);
      setVehicles(response);
      if (!current) {
        setOutdated(false);
        setFormError(
          "Este veículo não está mais entre os ativos. Cancele e procure nos desativados.",
        );
        return;
      }
      setOutdated(false);
      setFormError(null);
      setFormState({ mode: "edit", vehicle: current });
      setFormRevision((revision) => revision + 1);
    } catch (error) {
      const description = describeApiError(error);
      if (description.kind === "access-denied") {
        setStatus("denied");
        setErrorMessage(description.message);
      } else setFormError(description.message);
    } finally {
      setPendingAction(null);
    }
  }

  async function deactivateVehicle(vehicle: InstitutionalVehicle) {
    if (pendingAction) return;
    const label = vehicleLabel(vehicle);
    const trigger = document.activeElement;
    setPendingAction(`check-${vehicle.id}`);
    const tripNotice = await getOpenTripNotice(
      (usage) => usage.vehicleId === vehicle.id,
      (usage) => `Este veículo está em viagem com ${usage.driverName}.`,
    );
    setPendingAction(null);
    const confirmed = await confirmAction({
      confirmLabel: "Desativar veículo",
      description: `${tripNotice}O veículo ${label} deixará de aparecer na lista ativa. O histórico de utilizações será preservado.`,
      title: "Desativar veículo?",
      tone: "danger",
    });
    if (!confirmed) {
      restoreFocus(trigger);
      return;
    }

    setPendingAction(`deactivate-${vehicle.id}`);
    setNotice(null);
    setErrorMessage(null);
    setFormError(null);
    setFormErrorAction(null);
    setServerErrors({});
    try {
      await deactivateInstitutionalVehicle(vehicle.id);
      setVehicles((current) =>
        current.filter((item) => item.id !== vehicle.id),
      );
      setNotice(`Veículo ${label} desativado com sucesso.`);
      if (formState?.mode === "edit" && formState.vehicle.id === vehicle.id) {
        setFormState(null);
      }
    } catch (error) {
      const description = describeApiError(error);
      if (description.kind === "access-denied") setStatus("denied");
      setErrorMessage(description.message);
    } finally {
      setPendingAction(null);
    }
  }

  async function reactivateVehicle(vehicle: InstitutionalVehicle) {
    if (pendingAction) return;
    setPendingAction(`reactivate-${vehicle.id}`);
    setNotice(null);
    setErrorMessage(null);
    try {
      await reactivateInstitutionalVehicle(vehicle.id);
      setInactive((current) => ({
        ...current,
        vehicles: current.vehicles.filter((item) => item.id !== vehicle.id),
      }));
      const reactivated = await readVersion(vehicle);
      setVehicles((current) => [
        reactivated,
        ...current.filter((item) => item.id !== vehicle.id),
      ]);
      setQuery("");
      setNotice(
        `Veículo ${vehicleLabel(vehicle)} reativado. Ele já pode sair em viagem.`,
      );
    } catch (error) {
      const description = describeApiError(error);
      if (description.kind === "access-denied") setStatus("denied");
      setErrorMessage(
        getApiValidationErrors(error).vehicle ?? description.message,
      );
    } finally {
      setPendingAction(null);
    }
  }

  if (status === "denied") {
    return <AccessDeniedState message={errorMessage ?? undefined} />;
  }

  return (
    <div>
      <PageHeader
        icon="bus"
        action={
          canManageFleet ? (
            <button
              className="ui-button ui-button--primary"
              disabled={pendingAction !== null}
              onClick={() => openForm({ mode: "create" })}
              type="button"
            >
              <Icon name="plus" size={18} /> Novo veículo
            </button>
          ) : undefined
        }
        description={
          canManageFleet
            ? "Mantenha os dados dos veículos ativos usados pelo campus."
            : canViewInactive
              ? consultOnlyDescription
              : "Consulte a identificação já cadastrada antes da movimentação; a manutenção é feita pelo setor responsável."
        }
        title={
          canViewInactive
            ? "Frota institucional"
            : "Conferir frota institucional"
        }
      />

      {notice && (
        <ActionFeedback
          className="mt-6"
          floating
          focusOnChange
          message={notice}
          onDismiss={() => setNotice(null)}
          tone="success"
        />
      )}

      {errorMessage && status !== "loading" && (
        <ContentState
          action={
            status === "error" ? (
              <button
                className="ui-button ui-button--secondary"
                onClick={() => void loadVehicles()}
                type="button"
              >
                Tentar novamente
              </button>
            ) : undefined
          }
          className="mt-6"
          title={errorMessage}
          variant="error"
        />
      )}

      {formState && status === "ready" && (
        <InstitutionalVehicleForm
          busy={pendingAction !== null}
          formError={formError}
          formErrorAction={
            outdated ? (
              <>
                <Button
                  disabled={pendingAction !== null}
                  onClick={() => void reloadVehicle()}
                  type="button"
                  variant="secondary"
                >
                  {pendingAction === "reload"
                    ? "Carregando…"
                    : "Carregar dados atuais"}
                </Button>
                <p className="mt-1.5">
                  Ao carregar, o que você digitou neste formulário será
                  descartado.
                </p>
              </>
            ) : (
              formErrorAction
            )
          }
          key={
            formState.mode === "create"
              ? "create"
              : `edit-${formState.vehicle.id}:${formRevision}`
          }
          mode={formState.mode}
          onCancel={() => setFormState(null)}
          onSubmit={saveVehicle}
          serverErrors={serverErrors}
          vehicle={formState.mode === "edit" ? formState.vehicle : undefined}
        />
      )}

      <InstitutionalVehicleCatalog
        canManage={canManageFleet}
        canViewInactive={canViewInactive}
        filteredVehicles={filteredVehicles}
        focusRequest={catalogFocusRequest}
        onDeactivate={(vehicle) => void deactivateVehicle(vehicle)}
        onEdit={(vehicle) => openForm({ mode: "edit", vehicle })}
        onQueryChange={setQuery}
        onReactivate={(vehicle) => void reactivateVehicle(vehicle)}
        onRetryInactive={() => void loadInactiveVehicles()}
        onViewChange={changeView}
        pendingAction={pendingAction}
        query={query}
        status={view === "active" ? status : inactive.status}
        vehicles={shownVehicles}
        view={view}
      />
    </div>
  );
}
