import axios from "axios";

import { correctionReadError } from "../../access-corrections/useCorrectionSubmission";
import {
  describeApiError,
  getApiValidationErrors,
} from "../../../services/api-errors";
import type { MileageDraftErrors } from "./schemas";

export type MileageConflict =
  | "MileageCorrectionAlreadyDecided"
  | "MileageCorrectionAlreadyPending"
  | "MileageCorrectionBaseChanged"
  | "MileageCorrectionRequestKeyReused";

export type MileageFailure =
  | { code: MileageConflict | null; kind: "conflict"; message: string }
  | { fields: MileageDraftErrors; kind: "refused"; message: string }
  /** No answer, or one that cannot be trusted: it may have been saved. */
  | { kind: "uncertain"; message: string };

const conflicts: Record<MileageConflict, string> = {
  MileageCorrectionAlreadyDecided: "Este pedido já foi decidido ou cancelado.",
  MileageCorrectionAlreadyPending:
    "Esta viagem já tem um pedido de correção em análise. Aguarde a decisão.",
  MileageCorrectionBaseChanged:
    "A quilometragem da viagem mudou enquanto esta janela estava aberta. Feche e abra de novo para ver os valores atuais.",
  MileageCorrectionRequestKeyReused:
    "Não foi possível aproveitar o envio anterior. Confira os valores e envie de novo.",
};

function conflictCode(data: unknown): MileageConflict | null {
  const code =
    data && typeof data === "object" && "code" in data ? data.code : null;
  return typeof code === "string" && Object.hasOwn(conflicts, code)
    ? (code as MileageConflict)
    : null;
}

function fieldErrors(error: unknown, completed: boolean): MileageDraftErrors {
  const errors = getApiValidationErrors(error);
  const returned = errors["proposed.returnMileage"];
  const fields: MileageDraftErrors = {};
  const departure =
    errors["proposed.departureMileage"] ??
    errors.proposed ??
    (completed ? undefined : returned);
  if (departure) fields.departureMileage = departure;
  if (completed && returned) fields.returnMileage = returned;
  if (errors.justification) fields.justification = errors.justification;
  return fields;
}

export function readMileageFailure(
  error: unknown,
  completed = false,
): MileageFailure {
  const status = axios.isAxiosError(error) ? error.response?.status : undefined;

  if (status === 409) {
    const code = conflictCode(
      axios.isAxiosError(error) ? error.response?.data : null,
    );
    return {
      code,
      kind: "conflict",
      message: code ? conflicts[code] : describeApiError(error).message,
    };
  }
  if (status === 404)
    return {
      fields: {},
      kind: "refused",
      message: "Registro não encontrado. Atualize a página e confira.",
    };
  if (status !== undefined && status < 500 && status !== 408)
    return {
      fields: fieldErrors(error, completed),
      kind: "refused",
      message: describeApiError(error).message,
    };
  return { kind: "uncertain", message: correctionReadError(error) };
}
