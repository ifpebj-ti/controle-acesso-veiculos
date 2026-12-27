import type { AuditEntry, JsonValue } from "../types";

/**
 * What the server writes to the audit trail, read from the stores in
 * src/backend/ControleAcessoVeiculos.Infrastructure. Test data only: the shapes
 * are the stored ones and every value is fictitious.
 */
export interface AuditInventoryItem {
  action: AuditEntry["action"];
  entity: string;
  newState?: JsonValue;
  previousState?: JsonValue;
  report?: AuditEntry["report"];
  sentence: string;
}

const instant = "2030-06-10T11:00:00Z";

function corrections(
  entity: string,
  target: Record<string, number>,
  what: string,
): AuditInventoryItem[] {
  return [
    ["Inclusao", "Requested", `Correção ${what} pedida`] as const,
    ["Alteracao", "Aprovada", `Correção ${what} aprovada`] as const,
    ["Alteracao", "Rejeitada", `Correção ${what} rejeitada`] as const,
    ["Alteracao", "Cancelada", `Pedido de correção ${what} cancelado`] as const,
  ].map(([action, decision, sentence]) => ({
    action,
    entity,
    newState: { action: decision, ...target },
    sentence,
  }));
}

function report(
  operation: string,
  result: string,
  sentence: string,
): AuditInventoryItem {
  return {
    action: "Consulta",
    entity: "AdministrativeReport",
    report: { operation, reportType: "VehicleMovements", result },
    sentence,
  };
}

function session(
  action: "Login" | "Logout",
  newState: JsonValue,
  sentence: string,
): AuditInventoryItem {
  return { action, entity: "Usuario", newState, sentence };
}

export const auditInventory: AuditInventoryItem[] = [
  {
    action: "Inclusao",
    entity: "RegistroAcesso",
    newState: {
      status: "Aberto",
      vehicleId: 1,
      personId: 2,
      accessCategoryId: 3,
      eventAuthorizationId: null,
      eventVehicleRuleId: null,
      exitDeadlineAtUtc: null,
    },
    sentence: "Entrada registrada",
  },
  {
    action: "Inclusao",
    entity: "RegistroAcesso",
    newState: {
      status: "Encerrado",
      vehicleId: 1,
      personId: 2,
      accessCategoryId: 3,
      eventAuthorizationId: null,
      eventVehicleRuleId: null,
      exitDeadlineAtUtc: null,
    },
    sentence: "Entrada e saída da folha de papel registradas",
  },
  {
    action: "Alteracao",
    entity: "RegistroAcesso",
    previousState: { status: "Aberto" },
    newState: { status: "Encerrado", exitAtUtc: instant },
    sentence: "Saída registrada",
  },
  {
    action: "Alteracao",
    entity: "RegistroAcesso",
    previousState: { exitDeadlineAtUtc: instant },
    newState: { exitDeadlineAtUtc: "2030-06-10T11:05:00Z" },
    sentence: "Mais tempo dado para a saída",
  },
  {
    action: "Alteracao",
    entity: "RegistroAcesso",
    newState: { changedFields: ["categoryName", "objective", "observation"] },
    sentence: "Dados do acesso corrigidos",
  },
  {
    action: "Alteracao",
    entity: "RegistroAcesso",
    previousState: { status: "Aberto", exitAtUtc: null },
    newState: {
      status: "Encerrado",
      closureType: "Excepcional",
      exceptionalClosureReason: "RegistroDeSaidaOmitido",
      exitAtUtc: null,
      regularizedAtUtc: instant,
      observationRecorded: true,
      source: "Api",
    },
    sentence: "Saída regularizada",
  },
  ...corrections(
    "SolicitacaoCorrecaoAcesso",
    { accessRecordId: 1 },
    "do acesso",
  ),
  {
    action: "Inclusao",
    entity: "UsoVeiculoInstitucional",
    newState: {
      status: "EmUso",
      vehicleId: 1,
      driverId: 2,
      departureMileage: 100,
    },
    sentence: "Saída da frota registrada",
  },
  {
    action: "Alteracao",
    entity: "UsoVeiculoInstitucional",
    previousState: { status: "EmUso" },
    newState: {
      status: "Concluido",
      departureMileage: 100,
      returnMileage: 150,
      departureMileageDisputed: false,
    },
    sentence: "Retorno da frota registrado",
  },
  {
    action: "Alteracao",
    entity: "UsoVeiculoInstitucional",
    previousState: { status: "EmUso" },
    newState: {
      status: "Concluido",
      departureMileage: 1000,
      returnMileage: 150,
      departureMileageDisputed: true,
    },
    sentence: "Retorno da frota registrado, com quilometragem a conferir",
  },
  {
    action: "Alteracao",
    entity: "UsoVeiculoInstitucional",
    previousState: {
      departureMileage: 1000,
      returnMileage: 150,
      correctionRequestId: 4,
    },
    newState: {
      departureMileage: 100,
      returnMileage: 150,
      correctionRequestId: 4,
    },
    sentence: "Quilometragem da viagem corrigida",
  },
  ...corrections(
    "SolicitacaoCorrecaoQuilometragem",
    { usageId: 1 },
    "da quilometragem",
  ),
  {
    action: "Inclusao",
    entity: "Veiculo",
    newState: { institutional: true, hasPlate: true, hasIdentification: true },
    sentence: "Veículo cadastrado na frota",
  },
  {
    action: "Alteracao",
    entity: "Veiculo",
    newState: {
      changedFields: [
        "plate",
        "identification",
        "vehicleType",
        "brand",
        "model",
        "color",
        "year",
      ],
    },
    sentence: "Dados do veículo da frota alterados",
  },
  {
    action: "Alteracao",
    entity: "Veiculo",
    previousState: { active: true },
    newState: { active: false },
    sentence: "Veículo da frota desativado",
  },
  {
    action: "Alteracao",
    entity: "Veiculo",
    previousState: { active: false },
    newState: { active: true },
    sentence: "Veículo da frota reativado",
  },
  {
    action: "Alteracao",
    entity: "Veiculo",
    previousState: { institutional: false },
    newState: { institutional: true, changedFields: ["identification"] },
    sentence: "Veículo passado para a frota",
  },
  {
    action: "Alteracao",
    entity: "Veiculo",
    previousState: { vehicleType: null },
    newState: {
      source: "vehicle-type-correction",
      vehicleType: "Van",
      reason: "Motivo fictício",
    },
    sentence: "Tipo do veículo corrigido",
  },
  {
    action: "Alteracao",
    entity: "Veiculo",
    newState: { source: "access-entry", changedFields: ["vehicleType"] },
    sentence: "Tipo do veículo preenchido na entrada",
  },
  {
    action: "Alteracao",
    entity: "Veiculo",
    newState: {
      source: "campus-driver-registry",
      changedFields: ["vehicleType"],
    },
    sentence: "Tipo do veículo preenchido no cadastro do condutor",
  },
  {
    action: "Inclusao",
    entity: "MotoristaInstitucional",
    newState: { personId: 2, active: true },
    sentence: "Motorista da frota autorizado",
  },
  {
    action: "Alteracao",
    entity: "MotoristaInstitucional",
    previousState: { active: false },
    newState: { personId: 2, active: true, possibleDuplicateConfirmed: true },
    sentence: "Motorista da frota reativado",
  },
  {
    action: "Alteracao",
    entity: "MotoristaInstitucional",
    previousState: { active: true },
    newState: { personId: 2, active: false },
    sentence: "Motorista da frota desativado",
  },
  {
    action: "Inclusao",
    entity: "Pessoa",
    newState: { source: "institutional-driver-authorization" },
    sentence: "Pessoa cadastrada para dirigir a frota",
  },
  ...(
    [
      ["Inclusao", "register", 1, true, "Condutor pré-cadastrado"],
      [
        "Alteracao",
        "associate-vehicle",
        1,
        true,
        "Veículo vinculado ao condutor",
      ],
      ["Alteracao", "deactivate", null, false, "Condutor desativado"],
    ] as const
  ).map(([action, operation, vehicleId, active, sentence]) => ({
    action,
    entity: "Pessoa",
    newState: {
      source: "campus-driver-registry",
      operation,
      vehicleId,
      active,
    },
    sentence,
  })),
  {
    action: "Inclusao",
    entity: "EventoAcesso",
    newState: {
      active: true,
      startsAtUtc: instant,
      endsAtUtc: instant,
      overnightAllowed: false,
      parkingLocation: "Interno",
      vehicleRuleCount: 2,
    },
    sentence: "Evento cadastrado",
  },
  {
    action: "Alteracao",
    entity: "EventoAcesso",
    previousState: {
      hadResponsibleContact: false,
      hadResponsibleEmail: false,
      hadResponsiblePhone: false,
      parkingLocation: "ADefinir",
      vehicleRuleCount: 2,
    },
    newState: {
      active: true,
      startsAtUtc: instant,
      endsAtUtc: instant,
      overnightAllowed: false,
      hadResponsibleContact: false,
      hadResponsibleEmail: true,
      hadResponsiblePhone: false,
      responsibleContactChanged: true,
      parkingLocation: "Interno",
      vehicleRuleCount: 3,
      vehicleRulesAdded: 1,
      vehicleRulesUpdated: 0,
      vehicleRulesRemoved: 0,
    },
    sentence: "Evento alterado",
  },
  {
    action: "Alteracao",
    entity: "EventoAcesso",
    previousState: { active: true },
    newState: { active: false },
    sentence: "Evento cancelado",
  },
  {
    action: "Inclusao",
    entity: "IncidenteContingencia",
    newState: { incidentId: "00000000-0000-4000-8000-000000000001" },
    sentence: "Folha de papel cadastrada",
  },
  ...(
    [
      ["Pendente", "Linha da folha de papel digitada"],
      ["Conferida", "Linha da folha de papel conferida"],
      ["Recusada", "Linha da folha de papel recusada"],
    ] as const
  ).map(([status, sentence]) => ({
    action: "Alteracao" as const,
    entity: "ReconciliacaoContingencia",
    newState: { accessRecordId: 1, status },
    sentence,
  })),
  {
    action: "Alteracao",
    entity: "ReconciliacaoContingencia",
    previousState: { leftBeforeUtc: instant },
    newState: {
      accessRecordId: 1,
      leftBeforeUtc: instant,
      nextAccessRecordId: 2,
      operation: "shorten-exit-limit",
      status: "Pendente",
    },
    sentence: "Outra linha mostrou que o veículo saiu antes",
  },
  report("Consultation", "Success", "Relatório consultado"),
  report("Export", "Success", "Relatório gerado em PDF"),
  report("Export", "Failure", "Relatório em PDF não foi gerado"),
  report(
    "ExportConfirmation",
    "Confirmed",
    "Conta Google confirmada para baixar o relatório",
  ),
  ...["Expired", "Cancelled", "WrongAccount", "Failed"].map((result) =>
    report(
      "ExportConfirmation",
      result,
      "Conta Google não confirmada para baixar o relatório",
    ),
  ),
  session("Login", { outcome: "LoginSucceeded" }, "Entrou no sistema"),
  session(
    "Login",
    { outcome: "LoginSucceeded", provider: "Google", identityLinked: false },
    "Entrou no sistema",
  ),
  session(
    "Login",
    { outcome: "LoginSucceeded", provider: "Google", identityLinked: true },
    "Entrou no sistema e vinculou a conta Google",
  ),
  session(
    "Login",
    { outcome: "AccountLocked", lockedUntilUtc: instant },
    "Conta bloqueada por senhas erradas",
  ),
  session(
    "Login",
    { outcome: "TokenReuseDetected" },
    "Sessão encerrada por segurança",
  ),
  session(
    "Login",
    { outcome: "SessionRevoked" },
    "Sessão encerrada: conta ou perfil desativado",
  ),
  session("Logout", { outcome: "LogoutSucceeded" }, "Saiu do sistema"),
  ...(
    [
      ["Bootstrap", "Primeira conta de administrador criada"],
      ["Administration", "Conta criada"],
    ] as const
  ).map(([origin, sentence]) => ({
    action: "Inclusao" as const,
    entity: "Usuario",
    newState: {
      active: true,
      profileName: "Administrador",
      authenticationMethod: "Local",
      requiresPasswordChange: true,
      temporaryCredentialExpiresAtUtc: instant,
      origin,
    },
    sentence,
  })),
  {
    action: "Alteracao",
    entity: "Usuario",
    previousState: { active: true },
    newState: { active: false },
    sentence: "Conta desativada",
  },
  {
    action: "Alteracao",
    entity: "Usuario",
    previousState: { active: false },
    newState: { active: true },
    sentence: "Conta reativada",
  },
  ...(
    [
      [true, "Senha temporária criada"],
      [false, "Conta reativada com senha temporária"],
    ] as const
  ).map(([active, sentence]) => ({
    action: "Alteracao" as const,
    entity: "Usuario",
    previousState: {
      active,
      credentialVersion: 1,
      requiresPasswordChange: false,
      temporaryCredentialExpiresAtUtc: null,
      temporaryCredentialWasUsed: false,
    },
    newState: {
      active: true,
      credentialVersion: 2,
      requiresPasswordChange: true,
      temporaryCredentialExpiresAtUtc: instant,
      temporaryCredentialWasUsed: false,
      reason: "Motivo fictício",
    },
    sentence,
  })),
  {
    action: "Alteracao",
    entity: "Usuario",
    previousState: {
      profileName: "Porteiro",
      authenticationMethod: "Google",
      credentialVersion: 1,
      externalIdentityLinked: true,
    },
    newState: {
      profileName: "Administrador",
      authenticationMethod: "Local",
      credentialVersion: 2,
      externalIdentityLinked: false,
      requiresPasswordChange: true,
      reason: "Motivo fictício",
    },
    sentence: "Perfil da conta alterado",
  },
  {
    action: "Alteracao",
    entity: "Usuario",
    previousState: { credentialVersion: 1 },
    newState: { credentialVersion: 2 },
    sentence: "Senha alterada pela própria pessoa",
  },
  {
    action: "Alteracao",
    entity: "Usuario",
    newState: {
      outcome: "PasswordConfirmationPaused",
      pausedUntilUtc: instant,
    },
    sentence: "Confirmação de senha pausada por senhas erradas",
  },
];
