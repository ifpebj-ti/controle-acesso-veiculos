import type { IconName } from "../../../components/ui/Icon";
import type { AuditAction, AuditEntry, JsonValue } from "../types";

/** Expected values of a stored state. An array accepts any of its values. */
type Shape = Record<string, JsonValue | readonly JsonValue[] | typeof PRESENT>;

const PRESENT = Symbol("present");

interface AuditEvent {
  /** The server cannot tell who caused it, only which account it happened to. */
  aboutAccount?: true;
  action: AuditAction;
  after?: Shape;
  before?: Shape;
  /** Fields whose value has to differ between the two states. */
  changed?: string;
  /** The free text of the row is the reason a person typed. */
  detailsAreReason?: true;
  entity: string;
  icon: IconName;
  report?: Shape;
  sentence: string;
}

/**
 * Every event the server writes, in plain words. The first match wins, so the
 * specific shapes come before the general ones. A new writer in the backend
 * needs a line here and in auditInventory.ts.
 */
export const auditEvents: readonly AuditEvent[] = [
  // Gatehouse
  {
    // A paper line can bring both times. The row time is when it was typed.
    entity: "RegistroAcesso",
    action: "Inclusao",
    after: { status: "Encerrado" },
    icon: "clipboard",
    sentence: "Entrada e saída da folha de papel registradas",
  },
  {
    entity: "RegistroAcesso",
    action: "Inclusao",
    icon: "gate-open",
    sentence: "Entrada registrada",
  },
  {
    entity: "RegistroAcesso",
    action: "Alteracao",
    after: { closureType: "Excepcional" },
    icon: "gate-exit",
    sentence: "Saída regularizada",
  },
  {
    entity: "RegistroAcesso",
    action: "Alteracao",
    after: { status: "Encerrado" },
    icon: "gate-exit",
    sentence: "Saída registrada",
  },
  {
    entity: "RegistroAcesso",
    action: "Alteracao",
    after: { changedFields: PRESENT },
    detailsAreReason: true,
    icon: "wrench",
    sentence: "Dados do acesso corrigidos",
  },
  {
    entity: "RegistroAcesso",
    action: "Alteracao",
    changed: "exitDeadlineAtUtc",
    icon: "clock",
    sentence: "Mais tempo dado para a saída",
  },
  ...correctionEvents("SolicitacaoCorrecaoAcesso", "do acesso"),

  // Fleet
  {
    entity: "UsoVeiculoInstitucional",
    action: "Inclusao",
    icon: "gate-exit",
    sentence: "Saída da frota registrada",
  },
  {
    entity: "UsoVeiculoInstitucional",
    action: "Alteracao",
    after: { status: "Concluido", departureMileageDisputed: true },
    icon: "gate-open",
    sentence: "Retorno da frota registrado, com quilometragem a conferir",
  },
  {
    entity: "UsoVeiculoInstitucional",
    action: "Alteracao",
    after: { status: "Concluido" },
    icon: "gate-open",
    sentence: "Retorno da frota registrado",
  },
  {
    entity: "UsoVeiculoInstitucional",
    action: "Alteracao",
    after: { correctionRequestId: PRESENT },
    icon: "wrench",
    sentence: "Quilometragem da viagem corrigida",
  },
  ...correctionEvents("SolicitacaoCorrecaoQuilometragem", "da quilometragem"),
  {
    entity: "Veiculo",
    action: "Inclusao",
    after: { institutional: true },
    icon: "car",
    sentence: "Veículo cadastrado na frota",
  },
  {
    entity: "Veiculo",
    action: "Alteracao",
    changed: "vehicleType",
    icon: "wrench",
    sentence: "Tipo do veículo corrigido",
  },
  {
    entity: "Veiculo",
    action: "Alteracao",
    after: { source: "access-entry" },
    icon: "car",
    sentence: "Tipo do veículo preenchido na entrada",
  },
  {
    entity: "Veiculo",
    action: "Alteracao",
    after: { source: "campus-driver-registry" },
    icon: "car",
    sentence: "Tipo do veículo preenchido no cadastro do condutor",
  },
  {
    entity: "Veiculo",
    action: "Alteracao",
    before: { institutional: false },
    after: { institutional: true },
    icon: "car",
    sentence: "Veículo passado para a frota",
  },
  {
    entity: "Veiculo",
    action: "Alteracao",
    after: { active: true },
    icon: "car",
    sentence: "Veículo da frota reativado",
  },
  {
    entity: "Veiculo",
    action: "Alteracao",
    after: { active: false },
    icon: "x",
    sentence: "Veículo da frota desativado",
  },
  {
    entity: "Veiculo",
    action: "Alteracao",
    after: { changedFields: PRESENT },
    icon: "car",
    sentence: "Dados do veículo da frota alterados",
  },

  // People who drive
  {
    entity: "MotoristaInstitucional",
    action: "Inclusao",
    icon: "id-card",
    sentence: "Motorista da frota autorizado",
  },
  {
    entity: "MotoristaInstitucional",
    action: "Alteracao",
    after: { active: true },
    icon: "id-card",
    sentence: "Motorista da frota reativado",
  },
  {
    entity: "MotoristaInstitucional",
    action: "Alteracao",
    after: { active: false },
    icon: "x",
    sentence: "Motorista da frota desativado",
  },
  {
    entity: "Pessoa",
    action: "Inclusao",
    after: { source: "institutional-driver-authorization" },
    icon: "id-card",
    sentence: "Pessoa cadastrada para dirigir a frota",
  },
  {
    entity: "Pessoa",
    action: "Inclusao",
    after: { source: "campus-driver-registry", operation: "register" },
    icon: "id-card",
    sentence: "Condutor pré-cadastrado",
  },
  {
    entity: "Pessoa",
    action: "Alteracao",
    after: { source: "campus-driver-registry", operation: "associate-vehicle" },
    icon: "car",
    sentence: "Veículo vinculado ao condutor",
  },
  {
    entity: "Pessoa",
    action: "Alteracao",
    after: { source: "campus-driver-registry", operation: "deactivate" },
    icon: "x",
    sentence: "Condutor desativado",
  },

  // Events
  {
    entity: "EventoAcesso",
    action: "Inclusao",
    icon: "calendar",
    sentence: "Evento cadastrado",
  },
  {
    entity: "EventoAcesso",
    action: "Alteracao",
    after: { active: false },
    icon: "x",
    sentence: "Evento cancelado",
  },
  {
    entity: "EventoAcesso",
    action: "Alteracao",
    after: { vehicleRuleCount: PRESENT },
    icon: "calendar",
    sentence: "Evento alterado",
  },

  // Paper sheets
  {
    entity: "IncidenteContingencia",
    action: "Inclusao",
    icon: "clipboard",
    sentence: "Folha de papel cadastrada",
  },
  {
    entity: "ReconciliacaoContingencia",
    action: "Alteracao",
    after: { operation: "shorten-exit-limit" },
    icon: "clipboard",
    sentence: "Outra linha mostrou que o veículo saiu antes",
  },
  {
    entity: "ReconciliacaoContingencia",
    action: "Alteracao",
    after: { status: "Pendente" },
    icon: "clipboard",
    sentence: "Linha da folha de papel digitada",
  },
  {
    entity: "ReconciliacaoContingencia",
    action: "Alteracao",
    after: { status: "Conferida" },
    icon: "check",
    sentence: "Linha da folha de papel conferida",
  },
  {
    entity: "ReconciliacaoContingencia",
    action: "Alteracao",
    after: { status: "Recusada" },
    icon: "x",
    sentence: "Linha da folha de papel recusada",
  },

  // Reports
  {
    entity: "AdministrativeReport",
    action: "Consulta",
    report: { operation: "Consultation", result: "Success" },
    icon: "chart",
    sentence: "Relatório consultado",
  },
  {
    entity: "AdministrativeReport",
    action: "Consulta",
    report: { operation: "Export", result: "Success" },
    icon: "chart",
    sentence: "Relatório gerado em PDF",
  },
  {
    entity: "AdministrativeReport",
    action: "Consulta",
    report: { operation: "Export", result: "Failure" },
    icon: "alert-triangle",
    sentence: "Relatório em PDF não foi gerado",
  },
  {
    entity: "AdministrativeReport",
    action: "Consulta",
    report: { operation: "ExportConfirmation", result: "Confirmed" },
    icon: "chart",
    sentence: "Conta Google confirmada para baixar o relatório",
  },
  {
    entity: "AdministrativeReport",
    action: "Consulta",
    report: {
      operation: "ExportConfirmation",
      result: ["Expired", "Cancelled", "WrongAccount", "Failed"],
    },
    icon: "alert-triangle",
    sentence: "Conta Google não confirmada para baixar o relatório",
  },

  // Accounts
  {
    entity: "Usuario",
    action: "Login",
    after: { outcome: "LoginSucceeded", identityLinked: true },
    icon: "user",
    sentence: "Entrou no sistema e vinculou a conta Google",
  },
  {
    entity: "Usuario",
    action: "Login",
    after: { outcome: "LoginSucceeded" },
    icon: "user",
    sentence: "Entrou no sistema",
  },
  {
    entity: "Usuario",
    action: "Login",
    after: { outcome: "AccountLocked" },
    aboutAccount: true,
    icon: "lock",
    sentence: "Conta bloqueada por senhas erradas",
  },
  {
    entity: "Usuario",
    action: "Login",
    after: { outcome: "TokenReuseDetected" },
    aboutAccount: true,
    icon: "alert-triangle",
    sentence: "Sessão encerrada por segurança",
  },
  {
    entity: "Usuario",
    action: "Login",
    after: { outcome: "SessionRevoked" },
    aboutAccount: true,
    icon: "lock",
    sentence: "Sessão encerrada: conta ou perfil desativado",
  },
  {
    entity: "Usuario",
    action: "Logout",
    after: { outcome: "LogoutSucceeded" },
    icon: "log-out",
    sentence: "Saiu do sistema",
  },
  {
    entity: "Usuario",
    action: "Inclusao",
    after: { origin: "Bootstrap" },
    icon: "user",
    sentence: "Primeira conta de administrador criada",
  },
  {
    entity: "Usuario",
    action: "Inclusao",
    icon: "user",
    sentence: "Conta criada",
  },
  {
    entity: "Usuario",
    action: "Alteracao",
    after: { outcome: "PasswordConfirmationPaused" },
    icon: "lock",
    sentence: "Confirmação de senha pausada por senhas erradas",
  },
  {
    entity: "Usuario",
    action: "Alteracao",
    changed: "profileName",
    icon: "users",
    sentence: "Perfil da conta alterado",
  },
  {
    entity: "Usuario",
    action: "Alteracao",
    before: { active: false },
    after: { active: true, temporaryCredentialExpiresAtUtc: PRESENT },
    icon: "key",
    sentence: "Conta reativada com senha temporária",
  },
  {
    entity: "Usuario",
    action: "Alteracao",
    after: { temporaryCredentialExpiresAtUtc: PRESENT },
    icon: "key",
    sentence: "Senha temporária criada",
  },
  {
    entity: "Usuario",
    action: "Alteracao",
    before: { active: false },
    after: { active: true },
    icon: "user",
    sentence: "Conta reativada",
  },
  {
    entity: "Usuario",
    action: "Alteracao",
    before: { active: true },
    after: { active: false },
    icon: "x",
    sentence: "Conta desativada",
  },
  {
    entity: "Usuario",
    action: "Alteracao",
    changed: "credentialVersion",
    icon: "key",
    sentence: "Senha alterada pela própria pessoa",
  },
];

function correctionEvents(entity: string, what: string): AuditEvent[] {
  return [
    {
      entity,
      action: "Inclusao",
      after: { action: "Requested" },
      icon: "wrench",
      sentence: `Correção ${what} pedida`,
    },
    {
      entity,
      action: "Alteracao",
      after: { action: "Aprovada" },
      icon: "check",
      sentence: `Correção ${what} aprovada`,
    },
    {
      entity,
      action: "Alteracao",
      after: { action: "Rejeitada" },
      icon: "x",
      sentence: `Correção ${what} rejeitada`,
    },
    {
      entity,
      action: "Alteracao",
      after: { action: "Cancelada" },
      icon: "x",
      sentence: `Pedido de correção ${what} cancelado`,
    },
  ];
}

export function asObject(value: unknown) {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, JsonValue>)
    : null;
}

function fits(value: unknown, shape: Shape | undefined) {
  if (!shape) return true;
  const state = asObject(value);
  return (
    state !== null &&
    Object.entries(shape).every(
      ([key, expected]) =>
        Object.hasOwn(state, key) &&
        (expected === PRESENT ||
          (Array.isArray(expected)
            ? expected.includes(state[key])
            : expected === state[key])),
    )
  );
}

function differs(entry: AuditEntry, key: string | undefined) {
  if (!key) return true;
  const before = asObject(entry.previousState);
  const after = asObject(entry.newState);
  return (
    before !== null &&
    after !== null &&
    Object.hasOwn(before, key) &&
    Object.hasOwn(after, key) &&
    before[key] !== after[key]
  );
}

/** Returns nothing for an event this version does not know. */
export function findAuditEvent(entry: AuditEntry) {
  return auditEvents.find(
    (event) =>
      event.entity === entry.entity &&
      event.action === entry.action &&
      fits(entry.previousState, event.before) &&
      fits(entry.newState, event.after) &&
      fits(entry.report, event.report) &&
      differs(entry, event.changed),
  );
}
