import type { ComponentProps, ReactNode } from "react";
import { Link } from "react-router-dom";

import { Card } from "../../components/ui/Card";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { historyTargetState } from "../access-records/model/historyTarget";
import { PlateBadge } from "../vehicle-plates/PlateBadge";
import type {
  CorrectableField,
  PaperImport,
  PaperReviewStatus,
} from "./paperImportService";
import { formatCampusDateTime } from "../../lib/campusTime";

const tones: Record<
  PaperReviewStatus,
  ComponentProps<typeof StatusBadge>["tone"]
> = { Conferida: "success", Pendente: "warning", Recusada: "danger" };

const sameType = (left: string, right: string) =>
  left.trim().toLocaleLowerCase("pt-BR") ===
  right.trim().toLocaleLowerCase("pt-BR");

/** What the sheet says, in its order. The times never mix with the typing time. */
export function PaperImportCard({
  canCorrectType,
  children,
  comparing,
  item,
  userId,
}: {
  /** Whether this person can change the register from the access details. */
  canCorrectType: boolean;
  /** What this person can do with the line now. */
  children?: ReactNode;
  /** Also shows what was left empty, because the sheet may have it. */
  comparing: boolean;
  item: PaperImport;
  userId: number;
}) {
  const corrected = (field: CorrectableField) =>
    item.correctedFields.includes(field) && "Corrigido depois da digitação";
  const { paperVehicleType, vehicleType } = item;
  const typesDiffer =
    paperVehicleType !== null &&
    (vehicleType === null || !sameType(paperVehicleType, vehicleType));
  const facts: {
    empty?: string;
    label: string;
    /** The note says where the value is from. The others are warnings. */
    muted?: boolean;
    note?: string | false;
    value: string | null;
    wide?: boolean;
  }[] = [
    { label: "Entrada", value: formatCampusDateTime(item.observedEntryAtUtc) },
    {
      label: "Saída",
      value: item.observedExitAtUtc
        ? formatCampusDateTime(item.observedExitAtUtc)
        : "Não anotada",
    },
    ...(typesDiffer
      ? [
          { label: "Tipo escrito na folha", value: paperVehicleType },
          {
            label: "Tipo no cadastro",
            note: "Diferente da folha",
            value: vehicleType,
          },
        ]
      : [
          {
            label: "Tipo do veículo",
            muted: true,
            note:
              paperVehicleType === null &&
              vehicleType !== null &&
              "Vem do cadastro. Não há tipo da folha guardado.",
            value: vehicleType,
          },
        ]),
    {
      label: "Categoria",
      note: corrected("categoryName"),
      value: item.categoryName,
    },
    {
      label: "Objetivo",
      note: corrected("objective"),
      value: item.objective,
    },
    { label: "Evento", value: item.eventAuthorizationName },
    { label: "Quem anotou", value: item.paperAuthorReference },
    {
      empty: "Não informada",
      label: "Observação",
      note: corrected("observation"),
      value: item.observation,
      wide: item.observation !== null,
    },
  ];

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <h2 className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 text-lg font-bold [overflow-wrap:anywhere]">
          {item.plate ? <PlateBadge plate={item.plate} /> : "Sem placa"}
          <span className="min-w-0">{item.driverName}</span>
        </h2>
        <StatusBadge
          label={`${item.reviewStatus} · Linha ${item.lineNumber}`}
          tone={tones[item.reviewStatus]}
        />
      </div>
      <p className="mt-2 text-sm text-text-muted [overflow-wrap:anywhere]">
        {item.paperReference}
      </p>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 [overflow-wrap:anywhere] lg:grid-cols-4">
        {facts
          .filter(({ note, value }) => value !== null || comparing || note)
          .map(
            ({ empty = "Não informado", label, muted, note, value, wide }) => (
              <div
                className={wide ? "col-span-full lg:col-span-1" : undefined}
                key={label}
              >
                <dt className="text-sm text-text-muted">{label}</dt>
                <dd
                  className={
                    value === null
                      ? "text-text-muted"
                      : "font-semibold text-text"
                  }
                >
                  {value ?? empty}
                </dd>
                {note && (
                  <dd
                    className={`text-sm ${muted ? "text-text-muted" : "font-semibold text-warning-text"}`}
                  >
                    {note}
                  </dd>
                )}
              </div>
            ),
          )}
      </dl>
      {typesDiffer && canCorrectType && (
        <p className="mt-3 text-sm text-text">
          Conferir a linha não muda o cadastro. Se ele estiver errado, abra este
          acesso no{" "}
          <Link
            className="font-semibold underline underline-offset-4"
            state={historyTargetState(item.plate, item.observedEntryAtUtc)}
            to="/acessos/historico"
          >
            Histórico de acessos
          </Link>{" "}
          e use “{vehicleType === null ? "Informar tipo" : "Corrigir tipo"}”.
        </p>
      )}
      <div className="mt-3 border-t border-line pt-3 text-sm text-text-muted [overflow-wrap:anywhere]">
        <p>
          Digitada em {formatCampusDateTime(item.importedAtUtc)} por{" "}
          {item.importedById === userId ? "você" : item.importedByName}. Motivo:{" "}
          {item.justification}
        </p>
        {item.reviewedAtUtc && (
          <p className="mt-1 text-text">
            Decisão em {formatCampusDateTime(item.reviewedAtUtc)}
            {item.reviewedById === userId
              ? " por você"
              : item.reviewedByName && ` por ${item.reviewedByName}`}
            {item.reviewReason && `. Motivo: ${item.reviewReason}`}
          </p>
        )}
      </div>
      {children}
    </Card>
  );
}
