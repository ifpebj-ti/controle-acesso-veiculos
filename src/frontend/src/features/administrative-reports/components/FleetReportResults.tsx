import type { ReactNode } from "react";

import { StatusBadge } from "../../../components/ui/StatusBadge";
import {
  formatReportActor,
  formatReportDateTime,
} from "../model/reportPresentation";
import type { InstitutionalFleetReportItem } from "../types";
import { ReportTrip } from "./ReportTrip";
import { PlateBadge } from "../../vehicle-plates/PlateBadge";
import { VehicleIdentity } from "./VehicleIdentity";

function statusPresentation(status: InstitutionalFleetReportItem["status"]) {
  if (status === "EmUso") return { label: "Em uso", tone: "neutral" as const };
  if (status === "PendenteRetorno") {
    return { label: "Pendente de retorno", tone: "warning" as const };
  }
  if (status === "Concluido") {
    return { label: "Concluído", tone: "success" as const };
  }
  return { label: "Corrigido", tone: "neutral" as const };
}

/** A return below the departure has no distance until it is corrected. */
function distanceLabel({
  departureMileage,
  distance,
  mileageUnderReview,
  returnMileage,
}: InstitutionalFleetReportItem) {
  if (
    mileageUnderReview ||
    (returnMileage !== null && returnMileage < departureMileage)
  )
    return "quilometragem em revisão";
  return distance === null ? "não calculada" : `${distance} km`;
}

export function FleetReportResults({
  items,
  timeZone,
}: {
  items: InstitutionalFleetReportItem[];
  timeZone: string;
}) {
  return (
    <>
      <ul className="grid gap-3  min-[1800px]:hidden">
        {items.map((item) => {
          const status = statusPresentation(item.status);
          return (
            <li
              className="min-w-0 rounded-xl border border-line bg-surface p-4 sm:p-5"
              key={item.id}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <VehicleIdentity
                  plate={item.plate}
                  vehicleIdentification={item.vehicleIdentification}
                />
                <div className="ml-auto flex items-center gap-3">
                  <p className="text-sm text-text-muted">
                    Utilização #{item.id}
                  </p>
                  <StatusBadge label={status.label} tone={status.tone} />
                </div>
              </div>
              <h3 className="mt-3 break-words text-xl font-bold leading-snug">
                <span className="sr-only">Condutor: </span>
                <span>{item.driverName}</span>
              </h3>
              <p className="break-words text-text-muted">{item.itinerary}</p>
              <ReportTrip
                end={{
                  actor: formatReportActor(item.returnRecordedBy),
                  actorLabel: "Retorno registrado por",
                  icon: "gate-open",
                  label: "Retorno",
                  time: formatReportDateTime(item.returnAtUtc, timeZone),
                }}
                start={{
                  actor: formatReportActor(item.departureRecordedBy),
                  actorLabel: "Saída registrada por",
                  icon: "gate-exit",
                  label: "Saída",
                  time: formatReportDateTime(item.departureAtUtc, timeZone),
                }}
              >
                <p className="font-semibold text-text">
                  Distância: {distanceLabel(item)}
                </p>
                <p className="mt-1! text-sm">
                  {item.departureMileage} km →{" "}
                  {item.returnMileage === null
                    ? "Não registrada"
                    : `${item.returnMileage} km`}
                </p>
              </ReportTrip>
            </li>
          );
        })}
      </ul>

      <div className="hidden pt-4 min-[1800px]:block">
        <table className="w-full table-fixed overflow-hidden rounded-xl border-separate border-spacing-0 border border-line bg-surface text-left text-sm leading-6">
          <caption className="sr-only">
            Relatório de utilizações da frota institucional
          </caption>
          <thead className="bg-surface-subtle text-text">
            <tr>
              <ReportHeading className="w-[12%]">Saída</ReportHeading>
              <ReportHeading className="w-[12%]">Veículo</ReportHeading>
              <ReportHeading className="w-[20%]">Utilização</ReportHeading>
              <ReportHeading className="w-[12%]">Retorno</ReportHeading>
              <ReportHeading className="w-[12%]">Quilometragem</ReportHeading>
              <ReportHeading className="w-[20%]">Responsáveis</ReportHeading>
              <ReportHeading className="w-[12%]">Situação</ReportHeading>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => {
              const status = statusPresentation(item.status);
              return (
                <tr className="align-top last:[&>td]:border-b-0" key={item.id}>
                  <ReportCell>
                    {formatReportDateTime(item.departureAtUtc, timeZone)}
                    <small className="mt-1 block text-text-muted">
                      Registro #{item.id}
                    </small>
                  </ReportCell>
                  <ReportCell>
                    {item.plate ? (
                      <PlateBadge plate={item.plate} />
                    ) : (
                      <strong className="block">Sem placa</strong>
                    )}
                    {item.vehicleIdentification && (
                      <span className="mt-1 block text-text-muted">
                        ID: {item.vehicleIdentification}
                      </span>
                    )}
                  </ReportCell>
                  <ReportCell>
                    <strong className="block">{item.driverName}</strong>
                    <span className="mt-1 block text-text-muted">
                      {item.itinerary}
                    </span>
                  </ReportCell>
                  <ReportCell>
                    {formatReportDateTime(item.returnAtUtc, timeZone)}
                  </ReportCell>
                  <ReportCell>
                    {item.departureMileage} km →{" "}
                    {item.returnMileage === null
                      ? "Não registrada"
                      : `${item.returnMileage} km`}
                    <span className="mt-1 block text-text-muted">
                      Distância: {distanceLabel(item)}
                    </span>
                  </ReportCell>
                  <ReportCell>
                    <strong className="block">Saída</strong>
                    {formatReportActor(item.departureRecordedBy)}
                    <strong className="mt-2 block">Retorno</strong>
                    {formatReportActor(item.returnRecordedBy)}
                  </ReportCell>
                  <ReportCell>
                    <span className="whitespace-nowrap">
                      <StatusBadge label={status.label} tone={status.tone} />
                    </span>
                  </ReportCell>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

function ReportHeading({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <th
      className={`border-b border-line px-4 py-3 font-bold ${className}`}
      scope="col"
    >
      {children}
    </th>
  );
}

function ReportCell({ children }: { children: ReactNode }) {
  return (
    <td className="break-words border-b border-line px-4 py-4 text-text">
      {children}
    </td>
  );
}
