import { describe, expect, it } from "vitest";
import type { AuditEntry } from "../types";
import {
  auditActor,
  auditEntityLabel,
  auditStateRows,
  auditSubject,
  describeAuditEntry,
} from "./auditPresentation";

const entry: AuditEntry = {
  action: "Alteracao",
  actorName: "Conta Fictícia",
  actorProfile: "Administrador",
  actorType: "Human",
  actorUserId: 1,
  details:
    "Administrator changed the account profile and authentication boundary.",
  entity: "Usuario",
  id: 1,
  recordId: 2,
  report: null,
  subject: null,
  occurredAtUtc: "2030-06-10T11:00:00Z",
  previousState: { profileName: "Porteiro" },
  newState: { profileName: "Vigilante", reason: "Justificativa fictícia" },
};

const auditSummary = (item: AuditEntry) => describeAuditEntry(item).sentence;

describe("audit presentation", () => {
  it.each([
    ["EventoAcesso", "Autorização de evento"],
    ["IncidenteContingencia", "Folha de papel"],
    ["MotoristaInstitucional", "Motorista institucional"],
    ["Pessoa", "Pessoa"],
    ["ReconciliacaoContingencia", "Linha de papel do acesso"],
    ["RegistroAcesso", "Registro de acesso"],
    ["SolicitacaoCorrecaoAcesso", "Pedido de correção"],
    ["SolicitacaoCorrecaoQuilometragem", "Pedido de correção de quilometragem"],
    ["UsoVeiculoInstitucional", "Utilização da frota"],
    ["Veiculo", "Veículo"],
  ])("distinguishes the operational entity %s", (entity, label) => {
    expect(auditEntityLabel(entity)).toBe(label);
  });

  it("uses canonical state transitions, not the free description", () => {
    expect(auditSummary(entry)).toBe("Perfil da conta alterado");
    expect(
      auditSummary({ ...entry, previousState: null, newState: null }),
    ).toBe("Alteração registrada");
    expect(auditSummary({ ...entry, entity: "Unknown" })).toBe(
      "Alteração registrada",
    );
    expect(
      auditSummary({
        ...entry,
        previousState: { profileName: "Porteiro" },
        newState: { profileName: "Porteiro" },
      }),
    ).toBe("Alteração registrada");
  });

  it.each([true, false])(
    "presents an actual active transition to %s",
    (active) => {
      expect(
        auditSummary({
          ...entry,
          previousState: { active: !active },
          newState: { active },
        }),
      ).toBe(active ? "Conta reativada" : "Conta desativada");
    },
  );

  it.each([
    ["LoginSucceeded", "Entrou no sistema"],
    ["AccountLocked", "Conta bloqueada por senhas erradas"],
    ["TokenReuseDetected", "Sessão encerrada por segurança"],
    ["SessionRevoked", "Sessão encerrada: conta ou perfil desativado"],
    ["UnexpectedOutcome", "Evento de autenticação registrado"],
    ["LogoutSucceeded", "Evento de autenticação registrado"],
  ])(
    "presents login outcome %s without assuming success",
    (outcome, expected) => {
      expect(
        auditSummary({
          ...entry,
          action: "Login",
          newState: { outcome },
          details: "Authentication succeeded.",
        }),
      ).toBe(expected);
    },
  );

  it.each(["Van", null])("explains the correction of the type %s", (type) => {
    const correction = {
      ...entry,
      entity: "Veiculo",
      previousState: { vehicleType: type },
      newState: {
        source: "vehicle-type-correction",
        vehicleType: "Automóvel",
        reason: "Motivo fictício da correção",
      },
    };
    expect(auditSummary(correction)).toBe("Tipo do veículo corrigido");
    expect(
      auditStateRows(correction.previousState, correction.newState),
    ).toEqual([
      {
        key: "vehicleType",
        label: "Tipo do veículo",
        before: type ?? "Não informado",
        after: "Automóvel",
      },
      { key: "source", label: "Origem", after: "Correção de tipo" },
      {
        key: "reason",
        label: "Justificativa",
        after: "Motivo fictício da correção",
      },
    ]);
  });

  it("keeps the generic text for the other changes of a vehicle", () => {
    const change = { ...entry, entity: "Veiculo" };
    expect(auditSummary(change)).toBe("Alteração registrada");
    expect(
      auditSummary({
        ...change,
        previousState: { vehicleType: "Van" },
        newState: { vehicleType: "Van" },
      }),
    ).toBe("Alteração registrada");
  });

  it("does not parse free JSON details as a new structured contract", () => {
    expect(
      auditSummary({
        ...entry,
        entity: "AdministrativeReport",
        action: "Consulta",
        details: '{"Operation":"Export","Result":"Success"}',
      }),
    ).toBe("Consulta registrada");
    expect(auditSummary({ ...entry, action: "Logout", newState: null })).toBe(
      "Evento de saída da conta registrado",
    );
    expect(
      auditSummary({
        ...entry,
        action: "Logout",
        newState: { outcome: "LogoutSucceeded" },
      }),
    ).toBe("Saiu do sistema");
  });

  it("labels known fields without translating free values or mutating the source", () => {
    const source = {
      profileName: "SetorTransporte",
      authenticationMethod: "Local",
      active: false,
      reason: "Keep this reason as entered",
      provider: "Google",
      temporaryCredentialExpiresAtUtc: "not a date",
    };
    const snapshot = JSON.stringify(source);
    expect(auditStateRows(null, source)).toEqual([
      { key: "profileName", label: "Perfil", after: "Setor de Transporte" },
      {
        key: "authenticationMethod",
        label: "Forma de entrar",
        after: "E-mail e senha",
      },
      { key: "active", label: "Ativo", after: "Não" },
      { key: "reason", label: "Justificativa", after: source.reason },
      { key: "provider", label: "Entrou com", after: "Google" },
      {
        key: "temporaryCredentialExpiresAtUtc",
        label: "Validade da senha temporária",
        after: "not a date",
      },
    ]);
    expect(JSON.stringify(source)).toBe(snapshot);
  });

  it("keeps the original name and value of everything it does not know", () => {
    const state = JSON.parse(
      '{"authenticationMethod":"Future","extra":{"keep":[1]},"changedFields":["plate","future",3],"__proto__":"kept"}',
    );
    expect(auditStateRows(null, state)).toEqual([
      {
        key: "authenticationMethod",
        label: "Forma de entrar",
        after: "Future",
      },
      { key: "extra", label: "extra", after: '{"keep":[1]}' },
      {
        key: "changedFields",
        label: "Campos alterados",
        after: "placa, future, 3",
      },
      { key: "__proto__", label: "__proto__", after: "kept" },
    ]);
    expect(auditStateRows(["future", 0], "text")).toEqual([
      { key: "", label: "Conteúdo", before: '["future",0]', after: "text" },
    ]);
    expect(auditStateRows(null, null)).toEqual([]);
    expect(auditEntityLabel("Usuario")).toBe("Conta de acesso");
    expect(auditEntityLabel("__proto__")).toBe("Registro de auditoria");
  });

  it("names who acted and falls back to the number", () => {
    expect(auditActor({ ...entry, actorProfile: "SetorTransporte" })).toEqual({
      id: "Usuário #1",
      name: "Conta Fictícia",
      prefix: "por",
      profile: "Setor de Transporte",
    });
    expect(
      auditActor({ ...entry, actorName: null, actorProfile: null }).name,
    ).toBe("Usuário #1");
    expect(auditActor({ ...entry, actorProfile: "Futuro" }).profile).toBe(
      "Futuro",
    );
    expect(
      auditActor({ ...entry, actorType: "System", actorUserId: null }).name,
    ).toBe("sistema");
    expect(
      auditActor({
        ...entry,
        actorName: null,
        actorProfile: null,
        actorUserId: null,
      }).name,
    ).toBe("Pessoa usuária não identificada");
  });

  it("names the record, except when it is the account that acted", () => {
    const vehicle = { ...entry, entity: "Veiculo" };
    expect(
      auditSubject({ ...vehicle, subject: { plate: "ABC1D23", name: "Van" } }),
    ).toEqual({ plate: "ABC1D23", text: "Van" });
    expect(auditSubject(vehicle)).toEqual({ plate: null, text: "Veículo #2" });
    const account = { ...entry, subject: { plate: null, name: "Outra Conta" } };
    expect(auditSubject(account)?.text).toBe("Outra Conta");
    expect(auditSubject({ ...account, recordId: 1 })).toBeNull();
    expect(auditSubject({ ...entry, recordId: 1 })).toBeNull();
    expect(
      auditSubject({ ...entry, entity: "AdministrativeReport" }),
    ).toBeNull();
  });
});
