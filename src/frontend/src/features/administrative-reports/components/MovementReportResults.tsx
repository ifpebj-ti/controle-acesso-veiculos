import { getAccessCategoryLabel } from "../../access-records/model/accessCategories";
import type { ReactNode } from "react";

import { StatusBadge } from "../../../components/ui/StatusBadge";
import {
  formatReportActor,
  formatReportDateTime,
} from "../model/reportPresentation";
import type { VehicleMovementReportItem } from "../types";
import { ReportTrip } from "./ReportTrip";
import { PlateBadge } from "../../vehicle-plates/PlateBadge";
import { VehicleIdentity } from "./VehicleIdentity";

function statusTone(status: VehicleMovementReportItem["status"]) {
  return status === "Encerrado"
    ? ("success" as const)
    : status === "Pendente"
      ? ("warning" as const)
      : ("neutral" as const);
}

export function MovementReportResults({
  items,
  timeZone,
}: {
  items: VehicleMovementReportItem[];
  timeZone: string;
}) {
  return (
    <>
      <ul className="grid gap-3  min-[1800px]:hidden">
        {items.map((item) => (
          <li
            className="min-w-0 rounded-xl border border-line bg-surface p-4 sm:p-5"
            key={item.id}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <VehicleIdentity
                plate={item.plate}
                vehicleIdentification={item.vehicleIdentification}
                vehicleType={item.vehicleType}
              />
              <div className="ml-auto flex items-center gap-3">
                <p className="text-sm text-text-muted">
                  Movimentação #{item.id}
                </p>
                <StatusBadge
                  label={item.status}
                  tone={statusTone(item.status)}
                />
              </div>
            </div>
            <h3 className="mt-3 break-words text-xl font-bold leading-snug">
              <span className="sr-only">Condutor: </span>
              <span>{item.driverName}</span>
            </h3>
            <p className="break-words text-text-muted">
              <span className="font-semibold text-text">
                {getAccessCategoryLabel(item.categoryName)}
              </span>
              {", "}
              {item.objective}
            </p>
            {(item.eventName || item.closureType) && (
              <p className="mt-1 break-words text-text-muted">
                {[
                  item.eventName && `Evento: ${item.eventName}`,
                  item.closureType && `Encerramento: ${item.closureType}`,
                ]
                  .filter(Boolean)
                  .join(". ")}
              </p>
            )}
            <ReportTrip
              end={{
                actor: formatReportActor(item.exitRecordedBy),
                actorLabel: "Saída registrada por",
                icon: "gate-exit",
                label: "Saída",
                time: formatReportDateTime(item.exitAtUtc, timeZone),
              }}
              start={{
                actor: formatReportActor(item.entryRecordedBy),
                actorLabel: "Entrada registrada por",
                icon: "gate-open",
                label: "Entrada",
                time: formatReportDateTime(item.entryAtUtc, timeZone),
              }}
            />
          </li>
        ))}
      </ul>

      <div className="hidden pt-4 min-[1800px]:block">
        <table className="w-full table-fixed overflow-hidden rounded-xl border-separate border-spacing-0 border border-line bg-surface text-left text-sm leading-6">
          <caption className="sr-only">
            Relatório de movimentações gerais de veículos
          </caption>
          <thead className="bg-surface-subtle text-text">
            <tr>
              <ReportHeading className="w-[12%]">Entrada</ReportHeading>
              <ReportHeading className="w-[13%]">Veículo</ReportHeading>
              <ReportHeading className="w-[13%]">Condutor</ReportHeading>
              <ReportHeading className="w-[20%]">Contexto</ReportHeading>
              <ReportHeading className="w-[12%]">Saída</ReportHeading>
              <ReportHeading className="w-[21%]">Responsáveis</ReportHeading>
              <ReportHeading className="w-[9%]">Situação</ReportHeading>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr className="align-top last:[&>td]:border-b-0" key={item.id}>
                <ReportCell>
                  {formatReportDateTime(item.entryAtUtc, timeZone)}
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
                  <span className="mt-1 block text-text-muted">
                    {item.vehicleType ?? "Tipo não informado"}
                  </span>
                </ReportCell>
                <ReportCell>{item.driverName}</ReportCell>
                <ReportCell>
                  <strong className="block">
                    {getAccessCategoryLabel(item.categoryName)}
                  </strong>
                  <span className="mt-1 block">{item.objective}</span>
                  {item.eventName && (
                    <span className="mt-1 block text-text-muted">
                      Evento: {item.eventName}
                    </span>
                  )}
                </ReportCell>
                <ReportCell>
                  {formatReportDateTime(item.exitAtUtc, timeZone)}
                  {item.closureType && (
                    <span className="mt-1 block text-text-muted">
                      {item.closureType}
                    </span>
                  )}
                </ReportCell>
                <ReportCell>
                  <strong className="block">Entrada</strong>
                  {formatReportActor(item.entryRecordedBy)}
                  <strong className="mt-2 block">Saída</strong>
                  {formatReportActor(item.exitRecordedBy)}
                </ReportCell>
                <ReportCell>
                  <span className="whitespace-nowrap">
                    <StatusBadge
                      label={item.status}
                      tone={statusTone(item.status)}
                    />
                  </span>
                </ReportCell>
              </tr>
            ))}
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
