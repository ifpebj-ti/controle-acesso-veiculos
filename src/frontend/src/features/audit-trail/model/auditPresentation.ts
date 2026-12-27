import type { IconName } from "../../../components/ui/Icon";
import { campusTimeZone } from "../../../lib/campusTime";
import { exceptionalClosureReasonLabels } from "../../access-records/model/exceptionalClosure";
import { profileLabels } from "../../authentication/types";
import type { AuditEntry, JsonValue } from "../types";
import { asObject, findAuditEvent } from "./auditEvents";

export const auditActionLabels = {
  Alteracao: "Alteração",
  Consulta: "Consulta",
  Exclusao: "Exclusão",
  Inclusao: "Inclusão",
  Login: "Login",
  Logout: "Logout",
} as const;

const actionIcons: Record<AuditEntry["action"], IconName> = {
  Alteracao: "wrench",
  Consulta: "search",
  Exclusao: "x",
  Inclusao: "plus",
  Login: "user",
  Logout: "log-out",
};

const entityLabels: Record<string, string> = {
  AdministrativeReport: "Relatório administrativo",
  EventoAcesso: "Autorização de evento",
  IncidenteContingencia: "Folha de papel",
  MotoristaInstitucional: "Motorista institucional",
  Pessoa: "Pessoa",
  ReconciliacaoContingencia: "Linha de papel do acesso",
  RegistroAcesso: "Registro de acesso",
  SolicitacaoCorrecaoAcesso: "Pedido de correção",
  SolicitacaoCorrecaoQuilometragem: "Pedido de correção de quilometragem",
  UsoVeiculoInstitucional: "Utilização da frota",
  Usuario: "Conta de acesso",
  Veiculo: "Veículo",
};

const reportTypeLabels: Record<string, string> = {
  InstitutionalFleet: "Relatório da frota",
  VehicleMovements: "Relatório de movimentação",
};

const reportResultLabels: Record<string, string> = {
  Cancelled: "Cancelado",
  Confirmed: "Confirmado",
  Expired: "Prazo encerrado",
  Failed: "Falhou",
  Failure: "Falhou",
  Success: "Concluído",
  WrongAccount: "Outra conta Google",
};

/** Names of the stored fields. The same key means the same thing everywhere. */
const fieldLabels: Record<string, string> = {
  accessCategoryId: "Categoria (número)",
  accessRecordId: "Registro de acesso (número)",
  action: "Situação do pedido",
  active: "Ativo",
  authenticationMethod: "Forma de entrar",
  changedFields: "Campos alterados",
  closureRepeatedFrom: "Encerramento repetido do acesso (número)",
  closureType: "Tipo de encerramento",
  correctionRequestId: "Pedido de correção (número)",
  credentialVersion: "Versão da credencial",
  departureMileage: "Quilometragem de saída",
  departureMileageDisputed: "Quilometragem de saída a conferir",
  driverId: "Motorista (número)",
  endsAtUtc: "Fim",
  eventAuthorizationId: "Evento (número)",
  eventVehicleRuleId: "Vaga do evento (número)",
  exceptionalClosureReason: "Motivo da regularização",
  exitAtUtc: "Saída",
  exitDeadlineAtUtc: "Prazo de saída",
  exitNotRecorded: "Saída não anotada",
  externalIdentityLinked: "Conta Google vinculada",
  hadResponsibleContact: "Contato antigo do responsável informado",
  hadResponsibleEmail: "E-mail do responsável informado",
  hadResponsiblePhone: "Telefone do responsável informado",
  hasIdentification: "Identificação informada",
  hasPlate: "Placa informada",
  identityLinked: "Vínculo com o Google feito nesta entrada",
  incidentId: "Folha (código)",
  institutional: "Veículo da frota",
  leftBeforeUtc: "Já tinha saído antes de",
  lockedUntilUtc: "Bloqueio até",
  nextAccessRecordId: "Registro seguinte do veículo (número)",
  observationRecorded: "Observação informada",
  operation: "Operação",
  origin: "Origem",
  outcome: "Resultado",
  overnightAllowed: "Permite pernoite",
  parkingLocation: "Estacionamento",
  pausedUntilUtc: "Pausa até",
  personId: "Pessoa (número)",
  possibleDuplicateConfirmed: "Nome parecido confirmado",
  profileName: "Perfil",
  provider: "Entrou com",
  reason: "Justificativa",
  regularizedAtUtc: "Regularização",
  requiresPasswordChange: "Troca de senha obrigatória",
  responsibleContactChanged: "Contato do responsável alterado",
  returnMileage: "Quilometragem de retorno",
  source: "Origem",
  startsAtUtc: "Início",
  status: "Situação",
  temporaryCredentialExpiresAtUtc: "Validade da senha temporária",
  temporaryCredentialWasUsed: "Senha temporária já usada",
  usageId: "Viagem (número)",
  vehicleId: "Veículo (número)",
  vehicleRuleCount: "Regras de veículo",
  vehicleRulesAdded: "Regras incluídas",
  vehicleRulesRemoved: "Regras retiradas",
  vehicleRulesUpdated: "Regras alteradas",
  vehicleType: "Tipo do veículo",
};

const valueLabels: Record<string, Record<string, string>> = {
  action: { Requested: "Pedido" },
  authenticationMethod: { Local: "E-mail e senha" },
  closureType: { Regular: "Comum" },
  exceptionalClosureReason: exceptionalClosureReasonLabels,
  operation: {
    "associate-vehicle": "Vínculo de veículo",
    deactivate: "Desativação",
    register: "Cadastro",
    "shorten-exit-limit": "Limite da saída antecipado",
  },
  origin: {
    Administration: "Administração de contas",
    Bootstrap: "Instalação do sistema",
  },
  outcome: {
    AccountLocked: "Conta bloqueada por um tempo",
    LoginSucceeded: "Entrada concluída",
    LogoutSucceeded: "Saída concluída",
    PasswordConfirmationPaused: "Confirmação de senha pausada",
    SessionRevoked: "Sessão encerrada",
    TokenReuseDetected: "Sessão usada de novo depois de renovada",
  },
  parkingLocation: { ADefinir: "A definir" },
  profileName: profileLabels,
  source: {
    Api: "Sistema",
    "access-entry": "Registro de entrada",
    "campus-driver-registry": "Pré-cadastro de condutores",
    "institutional-driver-authorization": "Autorização de motorista",
    "vehicle-type-correction": "Correção de tipo",
  },
  status: { Concluido: "Concluído", EmUso: "Em uso" },
};

const changedFieldLabels: Record<string, string> = {
  brand: "marca",
  categoryName: "categoria",
  color: "cor",
  identification: "identificação",
  model: "modelo",
  objective: "objetivo",
  observation: "observação",
  plate: "placa",
  vehicleType: "tipo",
  year: "ano",
};

const dateTimeFormatter = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "medium",
  timeZone: campusTimeZone,
});

function lookup<T>(labels: Record<string, T>, value: string) {
  return Object.hasOwn(labels, value) ? labels[value] : undefined;
}

const fullTrailOnly = ["AdministrativeReport", "Usuario"];

/** The subjects that the profile can find in its trail. */
export function auditSubjectOptions(allSubjects: boolean) {
  return Object.entries(entityLabels)
    .filter(([value]) => allSubjects || !fullTrailOnly.includes(value))
    .map(([value, label]) => ({ label, value }))
    .sort((first, second) => first.label.localeCompare(second.label, "pt-BR"));
}

export function auditEntityLabel(entity: string) {
  return lookup(entityLabels, entity) ?? "Registro de auditoria";
}

export function formatAuditInstant(value: string) {
  return dateTimeFormatter.format(new Date(value));
}

/** Says what happened. An event nobody described yet keeps a neutral text. */
export function describeAuditEntry(entry: AuditEntry): {
  aboutAccount: boolean;
  /** The free text of the row is the reason a person typed. */
  detailsAreReason: boolean;
  icon: IconName;
  sentence: string;
} {
  const event = findAuditEvent(entry);
  if (event) {
    return {
      aboutAccount: event.aboutAccount ?? false,
      detailsAreReason: event.detailsAreReason ?? false,
      icon: event.icon,
      sentence: event.sentence,
    };
  }

  const sentences: Partial<Record<AuditEntry["action"], string>> = {
    Login: "Evento de autenticação registrado",
    Logout: "Evento de saída da conta registrado",
  };
  return {
    aboutAccount: entry.action === "Login",
    detailsAreReason: false,
    icon: actionIcons[entry.action],
    sentence:
      sentences[entry.action] ??
      `${auditActionLabels[entry.action]} registrada`,
  };
}

/** The person acted on the account they were using. */
export function isOwnAccount(entry: AuditEntry) {
  return entry.entity === "Usuario" && entry.recordId === entry.actorUserId;
}

/** Names the record, unless the row is about the account that acted. */
export function auditSubject(entry: AuditEntry): {
  plate: string | null;
  text: string | null;
} | null {
  if (entry.report) {
    return {
      plate: null,
      text: lookup(reportTypeLabels, entry.report.reportType) ?? null,
    };
  }
  if (isOwnAccount(entry) || entry.entity === "AdministrativeReport") {
    return null;
  }
  if (entry.subject && (entry.subject.plate || entry.subject.name)) {
    return { plate: entry.subject.plate, text: entry.subject.name };
  }
  return {
    plate: null,
    text: `${auditEntityLabel(entry.entity)} #${entry.recordId}`,
  };
}

export function auditActor(entry: AuditEntry) {
  const id =
    entry.actorUserId === null ? null : `Usuário #${entry.actorUserId}`;
  if (entry.actorType === "System") {
    return { id: "Sistema", name: "sistema", prefix: "pelo", profile: null };
  }
  return {
    id: id ?? "Pessoa usuária — ID não informado",
    name: entry.actorName ?? id ?? "Pessoa usuária não identificada",
    prefix: "por",
    profile: entry.actorProfile
      ? (lookup<string>(profileLabels, entry.actorProfile) ??
        entry.actorProfile)
      : null,
  };
}

export function auditReportFacts(entry: AuditEntry) {
  if (!entry.report) return [];
  const { reportType, result } = entry.report;
  return [
    {
      label: "Relatório",
      value: lookup(reportTypeLabels, reportType) ?? reportType,
    },
    { label: "Resultado", value: lookup(reportResultLabels, result) ?? result },
  ];
}

function formatValue(key: string, raw: JsonValue): string {
  if (raw === null) return "Não informado";
  if (typeof raw === "boolean") return raw ? "Sim" : "Não";
  if (key === "changedFields" && Array.isArray(raw)) {
    return raw
      .map((field) =>
        typeof field === "string"
          ? (lookup(changedFieldLabels, field) ?? field)
          : JSON.stringify(field),
      )
      .join(", ");
  }
  if (typeof raw === "object") return JSON.stringify(raw);
  if (typeof raw === "string") {
    if (key.endsWith("Utc") && !Number.isNaN(Date.parse(raw))) {
      return formatAuditInstant(raw);
    }
    return lookup(lookup(valueLabels, key) ?? {}, raw) ?? raw;
  }
  return String(raw);
}

export interface AuditStateRow {
  after?: string;
  before?: string;
  key: string;
  label: string;
}

/**
 * Every stored field, before and after. An unknown field keeps its original
 * name and value, so nothing received is left out.
 */
export function auditStateRows(
  previous: JsonValue | null,
  next: JsonValue | null,
): AuditStateRow[] {
  const rows = new Map<string, AuditStateRow>();
  const add = (state: JsonValue | null, side: "after" | "before") => {
    if (state === null) return;
    const fields = asObject(state);
    const entries: [string, JsonValue][] = fields
      ? Object.entries(fields)
      : [["", state]];
    for (const [key, raw] of entries) {
      const row = rows.get(key) ?? {
        key,
        label: key === "" ? "Conteúdo" : (lookup(fieldLabels, key) ?? key),
      };
      row[side] = formatValue(key, raw);
      rows.set(key, row);
    }
  };
  add(previous, "before");
  add(next, "after");
  return [...rows.values()];
}
