import { useState } from "react";
import { AccessDeniedState } from "../components/ui/AccessDeniedState";
import { ActionFeedback } from "../components/ui/ActionFeedback";
import { useConfirmation } from "../components/ui/confirmationContext";
import { VehicleTypeCorrectionDialog } from "../features/access-records/components/VehicleTypeCorrectionDialog";
import { useAuthenticatedSession } from "../features/authentication";
import { PreregistrationView } from "../features/person-preregistration/components/PreregistrationView";
import { AddCampusVehicleForm } from "../features/person-preregistration/components/AddCampusVehicleForm";
import { useCampusDriverRegistry } from "../features/person-preregistration/hooks/useCampusDriverRegistry";
import type { CampusDriver } from "../features/person-preregistration/schemas/campusDriverSchemas";
import {
  canProfileAccessRoute,
  profileHasCapability,
} from "../routes/routeMetadata";

function CampusDriversWorkspace({
  canManage,
  scope,
}: {
  canManage: boolean;
  scope: string;
}) {
  const registry = useCampusDriverRegistry(scope),
    confirm = useConfirmation();
  const [target, setTarget] = useState<{
    person: CampusDriver;
    trigger: HTMLElement | null;
  } | null>(null);
  const [typeCorrection, setTypeCorrection] = useState<{
    person: CampusDriver;
    trigger: HTMLButtonElement;
  } | null>(null);
  const [typeNotice, setTypeNotice] = useState<string | null>(null);
  async function deactivate(person: CampusDriver) {
    if (registry.pending || registry.uncertain) return;
    const accepted = await confirm({
      title: "Desativar pré-cadastro?",
      description: `${person.name} deixará de aparecer nas sugestões, incluindo seus veículos vinculados. Isso não desativa conta de login e preserva os registros históricos.`,
      confirmLabel: "Desativar pré-cadastro",
      tone: "danger",
    });
    if (accepted) await registry.deactivate(person.personId);
  }
  return (
    <>
      {target && (
        <AddCampusVehicleForm
          error={registry.mutationError}
          onClose={() => setTarget(null)}
          onEdit={registry.clearFormErrors}
          onSubmit={(input) =>
            registry.addVehicle(target.person.personId, input)
          }
          pending={registry.pending}
          person={target.person}
          returnFocusTo={target.trigger}
          serverErrors={registry.fieldErrors}
          uncertain={registry.uncertain}
        />
      )}
      {typeCorrection && (
        <VehicleTypeCorrectionDialog
          onClose={() => setTypeCorrection(null)}
          onCorrected={(vehicleType) => {
            const { plate, vehicleId } = typeCorrection.person;
            registry.applyVehicleType(vehicleId, vehicleType);
            setTypeCorrection(null);
            setTypeNotice(
              `Tipo do veículo ${plate} corrigido para ${vehicleType}.`,
            );
          }}
          onReload={() =>
            registry.readVehicleType(typeCorrection.person.vehicleId)
          }
          returnFocusTo={typeCorrection.trigger}
          vehicle={typeCorrection.person}
        />
      )}
      <ActionFeedback
        floating
        message={typeNotice}
        onDismiss={() => setTypeNotice(null)}
        tone="success"
      />
      <PreregistrationView
        fieldErrors={registry.fieldErrors}
        items={registry.result?.items ?? []}
        mutationError={target ? null : registry.mutationError}
        notice={registry.notice}
        {...(canManage && {
          onAddVehicle: (person: CampusDriver) => {
            registry.clearFormErrors();
            setTarget({
              person,
              trigger: document.activeElement as HTMLElement,
            });
          },
          onCorrectType: (person: CampusDriver, trigger: HTMLButtonElement) => {
            setTypeNotice(null);
            setTypeCorrection({ person, trigger });
          },
          onCreate: registry.register,
          onDeactivate: (person: CampusDriver) => {
            void deactivate(person);
          },
        })}
        keepFocus={registry.keepFocus}
        onEdit={registry.clearFormErrors}
        onOpenForm={registry.startRegistration}
        onRetryRegistration={registry.retryRegistration}
        retryRefusal={registry.retryRefusal}
        onPageChange={registry.goToPage}
        onRetry={registry.refresh}
        onSearch={(filters) =>
          registry.search(filters.query, filters.includeInactive)
        }
        page={registry.filters.page}
        pending={registry.pending || Boolean(target)}
        possibleDuplicate={registry.possibleDuplicate}
        readError={registry.readError}
        status={registry.status}
        totalCount={registry.result?.totalCount ?? 0}
        uncertain={registry.uncertain}
      />
    </>
  );
}
export function CampusDriversPage() {
  const { user } = useAuthenticatedSession();
  if (!canProfileAccessRoute(user.profileName, "/condutores-vinculados"))
    return <AccessDeniedState />;
  return (
    <CampusDriversWorkspace
      canManage={profileHasCapability(
        user.profileName,
        "manage-institutional-catalogs",
      )}
      key={`${user.id}:${user.profileName}`}
      scope={`${user.id}:${user.profileName}`}
    />
  );
}
