import axios from "axios";

import {
  describeApiError,
  getApiValidationErrors,
} from "../../services/api-errors";
import { wasNotSent } from "../../services/writeOutcome";

export type PaperAction = "incident" | "line" | "review";

export interface PaperFailure {
  code: string | null;
  fields: Record<string, string>;
  /** Uncertain: the server may have saved it before the answer was lost. */
  kind: "refused" | "uncertain";
  message: string;
  status?: number;
}

const conflicts: Record<string, string> = {
  paper_access_overlap:
    "Este veículo já tem um acesso nesse horário. Confira a placa e os horários na folha e no Histórico.",
  paper_clock_before_import:
    "O relógio do sistema está fora de hora. Avise o Administrador.",
  paper_concurrent_conflict:
    "Outra pessoa salvou ao mesmo tempo. Confira a lista antes de tentar de novo.",
  paper_entry_CandidateUnavailable:
    "O cadastro escolhido não vale para esse dia. Limpe a seleção e digite a placa e o nome.",
  paper_entry_Conflict:
    "Este veículo está inativo ou já tem um acesso em aberto. Confira em Acessos em aberto.",
  paper_entry_VehicleInFleetUsage:
    "Este veículo está em uma viagem da frota. Confira a placa na folha e em Uso da frota.",
  paper_entry_EventInactive: "A autorização do evento foi cancelada.",
  paper_entry_EventNotFound: "A autorização do evento não foi encontrada.",
  paper_entry_EventOutsideWindow:
    "A entrada anotada está fora do período do evento.",
  paper_entry_EventQuotaExceeded:
    "O evento já usou todas as vagas para este tipo de veículo.",
  paper_entry_EventVehicleNotAuthorized:
    "Este veículo não está na autorização do evento.",
  paper_exit_before_entry:
    "A saída já registrada para esta linha é anterior à entrada digitada. Confira os horários na folha e no Histórico.",
  paper_exit_confirmation_not_needed:
    "O veículo não tem outro registro depois desta entrada. Confira os dados e salve a linha.",
  paper_exit_not_recorded:
    "Este veículo tem outro registro depois desta entrada. Ninguém anotou a saída? Se a folha mostra a hora, preencha a saída. Se não mostra, salve sem ela.",
  paper_fleet_usage_overlap:
    "Este veículo estava em uma viagem da frota nesse horário. Confira a placa e os horários na folha e em Uso da frota.",
  paper_incident_changed:
    "Este cadastro já foi usado com outros dados. Confira as folhas cadastradas antes de tentar de novo.",
  paper_line_already_imported:
    "Esta linha da folha já foi digitada. Confira o número da linha.",
  paper_outside_incident:
    "Os horários precisam ficar dentro do período da folha.",
  paper_refused_access_open:
    "Esta linha foi recusada, mas o acesso dela ainda está em aberto. Registre a saída em Acessos em aberto e digite a linha de novo.",
  paper_request_changed:
    "Este envio já foi salvo com outros dados. Confira a lista antes de digitar de novo.",
  paper_review_already_decided:
    "Esta linha já tem decisão. Atualize a lista para ver.",
  paper_vehicle_unavailable:
    "O veículo escolhido não está mais disponível. Limpe a seleção e digite a placa e o nome.",
};

const denied: Record<PaperAction, string> = {
  incident: "Só o Setor de Transporte cadastra a folha.",
  line: "Seu perfil não pode digitar registros em papel.",
  review:
    "Seu perfil não pode decidir esta linha. Só o Setor de Transporte decide.",
};

const notFound: Record<PaperAction, string> = {
  incident:
    "Esta versão do sistema ainda não recebe folhas. Guarde o papel e avise o Administrador.",
  line: "Esta versão do sistema ainda não recebe registros em papel. Guarde a folha e avise o Administrador.",
  review: "Esta linha não foi encontrada. Atualize a lista.",
};

const unknownResult: Record<PaperAction, string> = {
  incident: "Não deu para confirmar se a folha foi cadastrada.",
  line: "Não deu para confirmar se a linha foi salva.",
  review: "Não deu para confirmar se a decisão foi salva.",
};

function codeOf(data: unknown) {
  return data &&
    typeof data === "object" &&
    "code" in data &&
    typeof data.code === "string"
    ? data.code
    : null;
}

export function readPaperFailure(
  action: PaperAction,
  error: unknown,
): PaperFailure {
  const response = axios.isAxiosError(error) ? error.response : undefined;
  const status = response?.status;
  if (status === undefined || status >= 500 || status === 408)
    return {
      code: null,
      fields: {},
      kind: "uncertain",
      message: `${unknownResult[action]} Tente de novo: nada será salvo duas vezes.`,
      status,
    };

  const code = codeOf(response?.data);
  const description = describeApiError(error);
  const fields = getApiValidationErrors(error);
  const message =
    status === 401 && !wasNotSent(error)
      ? "Sua sessão terminou. Entre de novo: o que você digitou foi mantido."
      : status === 403
        ? code === "paper_self_review"
          ? "Você digitou esta linha. Outra pessoa precisa conferir."
          : denied[action]
        : status === 404
          ? code === "paper_incident_not_found"
            ? "Esta folha não foi encontrada. Escolha a folha de novo."
            : notFound[action]
          : status === 429
            ? "Muitas tentativas seguidas. Espere um minuto e tente de novo."
            : status === 409 && code && Object.hasOwn(conflicts, code)
              ? conflicts[code]
              : description.message;
  return { code, fields, kind: "refused", message, status };
}
