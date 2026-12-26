import { Icon } from "../../../components/ui/Icon";
import { CorrectVehicleTypeButton } from "../../access-records/components/CorrectVehicleTypeButton";
import { getVehiclePresentation } from "../../access-records/model/vehicleTypePresentation";
import { PlateBadge } from "../../vehicle-plates/PlateBadge";
import { Button } from "../../../components/ui/Button";
import { ContentState } from "../../../components/ui/ContentState";
import {
  affiliationLabel,
  type PreregistrationCatalogStatus,
  type PreregistrationListItem,
} from "../model/preregistrationPresentation";
interface Props {
  items: readonly PreregistrationListItem[];
  onRetry: () => void;
  status: PreregistrationCatalogStatus;
  errorMessage?: string | null;
  onAddVehicle?: (person: PreregistrationListItem) => void;
  onCorrectType?: (
    person: PreregistrationListItem,
    trigger: HTMLButtonElement,
  ) => void;
  onDeactivate?: (person: PreregistrationListItem) => void;
  locked?: boolean;
  readOnly?: boolean;
}
export function PreregistrationCatalog({
  items,
  onRetry,
  status,
  errorMessage,
  onAddVehicle,
  onCorrectType,
  onDeactivate,
  locked,
  readOnly,
}: Props) {
  if (status === "loading")
    return <ContentState title="Consultando pré-cadastros" variant="loading" />;
  if (status === "error")
    return (
      <ContentState
        action={
          <Button onClick={onRetry} variant="secondary">
            Tentar novamente
          </Button>
        }
        description={
          errorMessage ??
          "Não foi possível consultar os pré-cadastros. Tente novamente."
        }
        title="Consulta indisponível"
        variant="error"
      />
    );
  if (status === "denied")
    return (
      <ContentState
        description="Você não tem permissão para consultar esta área."
        title="Acesso não permitido"
        variant="error"
      />
    );
  if (!items.length)
    return (
      <ContentState
        description={
          readOnly
            ? "Revise os filtros."
            : "Revise os filtros ou faça um novo pré-cadastro."
        }
        icon="users"
        title="Nenhuma pessoa encontrada"
        variant="empty"
      />
    );
  return (
    <>
      <p className="mb-4 text-sm text-text-muted" role="status">
        {items.length} vínculo(s) exibido(s). Cada linha corresponde a uma
        pessoa e um veículo.
      </p>
      <ul aria-label="Condutores pré-cadastrados" className="grid gap-3">
        {items.map((person) => (
          <li
            className="flex min-w-0 flex-wrap items-center gap-4 rounded-xl border border-line bg-surface p-4 sm:p-5"
            key={`${person.personId}:${person.vehicleId}`}
          >
            <Icon
              className="shrink-0 text-text-muted"
              name={getVehiclePresentation(person.vehicleType).icon}
              size={56}
            />
            <div className="min-w-0 flex-1 basis-60 break-words">
              <h3 className="text-xl font-bold leading-snug text-text">
                {person.name}
              </h3>
              <p className="text-text-muted">
                {affiliationLabel(person.affiliation)} ·{" "}
                {person.active ? "Ativo" : "Inativo"}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-text-muted">
                <PlateBadge plate={person.plate} />
                <span>{person.vehicleType ?? "Tipo não informado"}</span>
                {onCorrectType && (
                  <CorrectVehicleTypeButton
                    disabled={locked}
                    driverName={person.name}
                    onClick={(trigger) => onCorrectType(person, trigger)}
                    plate={person.plate}
                    vehicleType={person.vehicleType}
                  />
                )}
              </div>
            </div>
            {person.active && (
              <div className="flex flex-wrap gap-2">
                {onAddVehicle && (
                  <Button
                    aria-label={`Vincular outro veículo a ${person.name}, placa ${person.plate}`}
                    disabled={locked}
                    onClick={() => onAddVehicle(person)}
                    variant="secondary"
                  >
                    Vincular outro veículo
                  </Button>
                )}
                {onDeactivate && (
                  <Button
                    aria-label={`Desativar pré-cadastro de ${person.name}, placa ${person.plate}`}
                    disabled={locked}
                    onClick={() => onDeactivate(person)}
                    variant="danger-quiet"
                  >
                    Desativar pré-cadastro
                  </Button>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
