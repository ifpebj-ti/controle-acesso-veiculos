// Fictitious API responses. Keep them aligned with the zod schema of each service.
const minutes = (value) => new Date(Date.now() + value * 60_000).toISOString();
const day = (offset = 0) =>
  new Date(Date.now() + offset * 86_400_000).toLocaleDateString("sv-SE");

const people = [
  ["REC1A23", "Condutora Fictícia Um", "Aluno", 22, 33],
  ["REC2B34", "Condutor Fictício Dois", "Federal", 23, 34],
  [
    "REC-3456",
    "Pessoa Fictícia com Nome Bem Mais Comprido Três",
    "Visitante",
    24,
    35,
  ],
];

let openVehicles = people.length;
/** More vehicles inside the campus, to see how the screens hold a full day. */
export function setOpenVehicles(total) {
  openVehicles = total;
}

let overdueVehicles = 0;
/** Deadlines given by an extension, by access. */
const extendedDeadlines = new Map();
const closedAccesses = new Set();
/** Undoes the last visit. The first vehicles are past their exit deadline. */
export function resetCampus(overdue) {
  overdueVehicles = overdue;
  extendedDeadlines.clear();
  closedAccesses.clear();
}
/** After the overdue ones, one vehicle still has time and the others no deadline. */
const exitDeadline = (index) =>
  extendedDeadlines.get(index + 1) ??
  (index < overdueVehicles
    ? minutes(-3 * (overdueVehicles - index))
    : index === overdueVehicles
      ? minutes(8)
      : null);

const openAccesses = () =>
  Array.from({ length: openVehicles }, (_, index) =>
    index < people.length
      ? people[index]
      : [
          `DEM${index % 10}A${String(index % 100).padStart(2, "0")}`,
          `Pessoa Fictícia ${index + 1}`,
          people[index % people.length][2],
          100 + index,
          200 + index,
        ],
  ).map(([plate, driverName, categoryName, personId, vehicleId], index) => ({
    id: index + 1,
    vehicleId,
    plate,
    personId,
    driverName,
    categoryName,
    objective: ["Reunião", "Atendimento em setor", "Serviço ou manutenção"][
      index % 3
    ],
    vehicleType: ["Automóvel", "Caminhonete", "Retroescavadeira"][index % 3],
    entryAtUtc: minutes(
      index < overdueVehicles
        ? -3 * (overdueVehicles - index) - 10
        : (-45 * (index + 1) * 3) / openVehicles,
    ),
    exitDeadlineAtUtc: exitDeadline(index),
    exitAtUtc: null,
    status: "Aberto",
    createdById: 1,
    updatedById: null,
    observation: null,
  }));

/** Left yesterday without a record and is back at the gate as ABE4D56. */
const forgottenExit = () => ({
  ...openAccesses()[0],
  id: 90,
  vehicleId: 190,
  plate: "ABE4D56",
  personId: 191,
  driverName: "Condutora Fictícia da Entrada Anterior",
  entryAtUtc: minutes(-1_500),
  exitDeadlineAtUtc: null,
});

/** The entry of SEM1A23 is stored, but its answer never arrives. */
let unansweredEntry = null;

const vehicles = () =>
  [
    ["OFI1A11", "Van"],
    ["OFI-2222", "Ônibus"],
    ["OFI3C33", "Caminhonete"],
  ].map(([plate, vehicleType], index) => ({
    id: index + 1,
    plate,
    identification: `Frota ${index + 1}`,
    vehicleType,
    brand: "Marca fictícia",
    model: "Modelo fictício",
    color: "Branco",
    year: 2022,
    createdAtUtc: minutes(-60_000 * (index + 1)),
    lastReturnMileage: index === 1 ? 48_200 : null,
  }));
const drivers = () =>
  ["Motorista Fictício Um", "Motorista Fictícia Dois"].map((name, index) => ({
    id: index + 1,
    personId: index + 50,
    name,
    authorizedAtUtc: minutes(-30_000 * (index + 1)),
    authorizedById: 1,
    updatedAtUtc: null,
    updatedById: null,
  }));
const usage = (returned) => ({
  id: returned ? 2 : 1,
  vehicleId: 1,
  plate: "OFI1A11",
  vehicleIdentification: "Frota 1",
  driverId: 50,
  driverName: "Motorista Fictício Um",
  departureAtUtc: minutes(-150),
  departureMileage: 12_300,
  itinerary: "Belo Jardim a Caruaru, visita técnica fictícia",
  returnAtUtc: returned ? minutes(-20) : null,
  returnMileage: returned ? 12_410 : null,
  mileageUnderReview: false,
  status: returned ? "Concluido" : "EmUso",
  createdById: 1,
  updatedById: null,
});
/** The return below the departure was accepted at night. */
const disputedUsage = () => ({
  ...usage(true),
  id: 3,
  vehicleId: 3,
  plate: "OFI3C33",
  vehicleIdentification: "Frota 3",
  driverName: "Motorista Fictícia Dois",
  departureAtUtc: minutes(-900),
  returnAtUtc: minutes(-700),
  returnMileage: 12_100,
  mileageUnderReview: true,
});
/** Porteiro has none, Vigilante asked for one and the others review three. */
const mileageRequests = (profileName) => {
  if (profileName === "Porteiro") return [];
  const own = profileName === "Vigilante";
  const open = { departureMileage: 12_300, returnMileage: null };
  const request = {
    id: 7,
    usageId: 1,
    plate: "OFI1A11",
    vehicleIdentification: "Frota 1",
    driverName: "Motorista Fictício Um",
    requestKey: "c90b7d33-46fd-40bf-9cab-3230b650849f",
    status: "Pendente",
    requestedByUserId: own ? 1 : 9,
    requestedAtUtc: minutes(-30),
    original: open,
    proposed: { departureMileage: 12_030, returnMileage: null },
    current: open,
    justification: "Dois dígitos trocados ao registrar a saída fictícia.",
    decidedByUserId: null,
    decidedAtUtc: null,
    decisionReason: null,
  };
  // The return arrived below the proposed departure, so this one is too late.
  const outdated = {
    ...request,
    id: 6,
    usageId: 2,
    requestKey: "5c2f0d0e-7f0b-4b8e-9d5f-0d4e3f6a1b2c",
    proposed: { departureMileage: 12_500, returnMileage: null },
    current: { departureMileage: 12_300, returnMileage: 12_410 },
  };
  // The departure can still be corrected after this return.
  const returned = {
    ...request,
    id: 5,
    usageId: 3,
    plate: "OFI3C33",
    driverName: "Motorista Fictícia Dois",
    requestKey: "0d6f2f7e-3f6c-4a52-8a57-2b1f6c9d7e10",
    current: { departureMileage: 12_300, returnMileage: 12_100 },
  };
  return own ? [request] : [request, outdated, returned];
};
const refuse = (field, text) => ({
  httpStatus: 409,
  body: { message: "Conflito fictício.", errors: { [field]: [text] } },
});
const inactiveVehicle = () => ({
  ...vehicles()[2],
  id: 9,
  plate: "INA1C23",
  identification: "Frota 9",
});
/** VIS… came as a visitor, INA… was deactivated and ABE… is on the campus. */
const createVehicle = (body) => {
  if (body.plate?.startsWith("INA"))
    return refuse(
      "vehicle",
      "O veículo já está na frota, mas foi desativado. Reative o cadastro existente.",
    );
  if (body.plate?.startsWith("ABE"))
    return refuse(
      "vehicle",
      "O veículo tem um acesso aberto no campus. Registre a saída antes de passar o veículo para a frota.",
    );
  if (body.plate?.startsWith("VIS") && !body.confirmFleetTransfer)
    return refuse(
      "fleetTransfer",
      "A placa já é conhecida pela portaria. Confirme para passar o veículo para a frota.",
    );
  return { ...vehicles()[0], ...body, id: 12, createdAtUtc: minutes(0) };
};
const plainName = (name) =>
  name
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
/** The second one has the name of an active driver. */
const inactiveDrivers = () =>
  ["Condutora Desativada Fictícia", "Motorista Fictício Um"].map(
    (name, index) => ({
      ...drivers()[0],
      id: index + 8,
      personId: index + 80,
      name,
    }),
  );
const namesake = () =>
  refuse(
    "possibleDuplicate",
    "Já existe um motorista ativo com este nome. Confirme somente se for outra pessoa.",
  );
const authorizeDriver = (body) =>
  plainName(body.name) === plainName(inactiveDrivers()[0].name) &&
  !body.confirmPossibleDuplicate
    ? refuse(
        "possibleDuplicate",
        "Já existe um motorista desativado com este nome. Reative o cadastro existente ou confirme se for outra pessoa.",
      )
    : authorizeUnlessNamesake(body);
const authorizeUnlessNamesake = (body) =>
  drivers().some(({ name }) => name === body.name) &&
  !body.confirmPossibleDuplicate
    ? namesake()
    : { ...drivers()[0], id: 5, personId: 60, name: body.name };
/** The start of the name chooses how a registration with a key ends (#1160). */
const register = (body, reusedCode, saved, inactive) => {
  if (body.name.startsWith("Sem resposta"))
    return { httpStatus: 503, body: {} };
  if (body.name.startsWith("Alterado"))
    return { httpStatus: 409, body: { code: reusedCode } };
  return body.name.startsWith("Desfeito") ? inactive : saved();
};
/** The next history query shows the type that someone else has saved. */
let changedByOthers = false;
/** Each stored vehicle refuses the correction in a different way. */
const correctType = (vehicleId, body) =>
  ({
    34: refuse(
      "vehicle",
      "O veículo é da frota. Corrija o tipo no cadastro da frota.",
    ),
    35: refuse(
      "currentVehicleType",
      "O tipo do veículo mudou depois da consulta. Atualize os dados e confira antes de corrigir.",
    ),
  })[vehicleId] ?? { vehicleId, vehicleType: body.vehicleType };
const pageOf = (items) => ({
  items,
  page: 1,
  pageSize: 20,
  totalCount: items.length,
  totalPages: 1,
});

const actor = {
  userId: 1,
  name: "Pessoa Fictícia da Portaria",
  profile: "Porteiro",
};
const eventRule = (id, plate, vehicleType, quantity, present, entries) => ({
  id,
  vehicleType,
  quantity,
  plate,
  presentQuantity: present,
  remainingQuantity: quantity - present,
  totalEntries: entries,
  consumedQuantity: entries,
});
const eventContacts = [
  ["organizacao@example.test", "+5581999990000", "organizacao@example.test"],
  // An old contact that is neither an e-mail nor a phone with area code.
  [null, null, "ramal 123"],
];
const events = () =>
  ["Semana fictícia de ciência", "Encontro fictício de egressos"].map(
    (name, index) => ({
      id: index + 1,
      name,
      responsible: "Responsável Fictício",
      responsibleEmail: eventContacts[index][0],
      responsiblePhone: eventContacts[index][1],
      responsibleContact: eventContacts[index][2],
      startsAtUtc: minutes(index ? 4_000 : -60),
      endsAtUtc: minutes(index ? 4_300 : 300),
      area: "Auditório",
      overnightAllowed: false,
      parkingLocation: "Interno",
      notes: null,
      active: true,
      createdById: 1,
      createdAtUtc: minutes(-9_000),
      updatedById: null,
      updatedAtUtc: null,
      vehicleRules: index
        ? [eventRule(5, null, "ÔNIBUS", 3, 0, 0)]
        : [
            eventRule(1, "EVT1A23", "VAN", 1, 1, 3),
            eventRule(2, null, "ÔNIBUS", 3, 2, 5),
            eventRule(3, null, "AUTOMÓVEL", 2, 2, 2),
            eventRule(4, "EVT4567", "CAMINHÃO", 1, 0, 0),
          ],
    }),
  );
const campusDrivers = () =>
  people.slice(0, 2).map(([plate, name, affiliation, personId, vehicleId]) => ({
    personId,
    vehicleId,
    name,
    affiliation,
    plate,
    vehicleType: "Automóvel",
    active: true,
    verifiedAtUtc: minutes(-20_000),
  }));
const accounts = () =>
  ["Administrador", "Porteiro", "SetorTransporte"].map(
    (profileName, index) => ({
      active: index !== 1,
      authenticationMethod: index ? "Google" : "Local",
      externalIdentityLinked: index === 2,
      createdAtUtc: minutes(-50_000),
      email: `conta${index + 1}@example.test`,
      id: index + 1,
      lockedUntilUtc: null,
      name: `Conta Fictícia ${index + 1}`,
      profileName,
      requiresPasswordChange: false,
      temporaryCredentialExpiresAtUtc: null,
      updatedAtUtc: null,
    }),
  );
// One row for each family of events; Transport receives only the operation.
const auditActors = [
  ["Pessoa Fictícia Um", "Administrador"],
  ["Pessoa Fictícia Dois", "Porteiro"],
  ["Pessoa Fictícia Três", "SetorTransporte"],
];
const auditRow = (actor, action, entity, data = {}) => ({
  action,
  actorName: auditActors[actor - 1]?.[0] ?? null,
  actorProfile: auditActors[actor - 1]?.[1] ?? null,
  actorType: actor ? "Human" : "System",
  actorUserId: actor || null,
  details: null,
  entity,
  newState: null,
  previousState: null,
  recordId: 33,
  report: null,
  subject: null,
  ...data,
});
const audits = (profileName) =>
  [
    auditRow(2, "Inclusao", "RegistroAcesso", {
      details: "Vehicle access entry registered.",
      newState: { status: "Aberto", vehicleId: 33, personId: 9 },
      subject: { name: null, plate: "TST1A23" },
    }),
    auditRow(3, "Alteracao", "Veiculo", {
      details: "Vehicle type corrected.",
      newState: {
        source: "vehicle-type-correction",
        vehicleType: "Automóvel",
        reason: "Tipo fictício informado errado na entrada",
      },
      previousState: { vehicleType: "Van" },
      subject: { name: null, plate: "TST1A23" },
    }),
    auditRow(2, "Alteracao", "UsoVeiculoInstitucional", {
      details: "Institutional vehicle return registered.",
      newState: {
        status: "Concluido",
        departureMileage: 12_000,
        returnMileage: 1_250,
        departureMileageDisputed: true,
      },
      previousState: { status: "EmUso" },
      subject: { name: "Van Fictícia 02", plate: "TST-2002" },
    }),
    auditRow(3, "Alteracao", "MotoristaInstitucional", {
      details: "Institutional driver authorization granted.",
      newState: { personId: 12, active: true },
      previousState: { active: false },
      subject: { name: "Motorista Fictício Um", plate: null },
    }),
    auditRow(3, "Alteracao", "EventoAcesso", {
      newState: {
        active: true,
        parkingLocation: "Interno",
        vehicleRuleCount: 3,
        vehicleRulesAdded: 1,
      },
      previousState: { parkingLocation: "ADefinir", vehicleRuleCount: 2 },
      subject: {
        name: "Semana Fictícia de Ciência e Tecnologia do Campus",
        plate: null,
      },
    }),
    auditRow(2, "Alteracao", "ReconciliacaoContingencia", {
      details: "paper_imported",
      newState: { accessRecordId: 33, status: "Pendente" },
      subject: { name: null, plate: "TST1A23" },
    }),
    auditRow(3, "Alteracao", "SolicitacaoCorrecaoAcesso", {
      newState: { action: "Aprovada", accessRecordId: 33 },
      subject: { name: null, plate: "TST1A23" },
    }),
    auditRow(1, "Consulta", "AdministrativeReport", {
      recordId: 1,
      report: {
        operation: "Export",
        reportType: "VehicleMovements",
        result: "Success",
      },
    }),
    auditRow(1, "Alteracao", "Usuario", {
      details: "User account deactivated.",
      newState: { active: false },
      previousState: { active: true },
      recordId: 2,
      subject: { name: "Pessoa Fictícia Dois", plate: null },
    }),
    auditRow(2, "Login", "Usuario", {
      newState: { outcome: "AccountLocked", lockedUntilUtc: minutes(10) },
      recordId: 2,
      subject: { name: "Pessoa Fictícia Dois", plate: null },
    }),
    auditRow(3, "Login", "Usuario", {
      newState: {
        outcome: "LoginSucceeded",
        provider: "Google",
        identityLinked: false,
      },
      recordId: 3,
      subject: { name: "Pessoa Fictícia Três", plate: null },
    }),
    auditRow(0, "Inclusao", "Usuario", {
      newState: { active: true, origin: "Bootstrap" },
      recordId: 1,
      subject: { name: "Pessoa Fictícia Um", plate: null },
    }),
    // An event that this version of the screen does not know.
    auditRow(1, "Exclusao", "RegistroFuturo", { newState: { campo: "Valor" } }),
  ]
    .map((row, index, rows) => ({
      ...row,
      id: rows.length - index,
      occurredAtUtc: minutes(-7 * (index + 1)),
    }))
    .filter(
      (row) =>
        profileName !== "SetorTransporte" ||
        !["AdministrativeReport", "RegistroFuturo", "Usuario"].includes(
          row.entity,
        ),
    );
// How the pass through Google ended, taken from ?exportStatus= in the route.
// "confirmed-429" confirms and then refuses the file with that HTTP status;
// "confirmed-0" never answers and "unavailable" cannot tell the result.
let exportScenario = "none";
export function setExportScenario(value) {
  exportScenario = value || "none";
}
const pdfConfirmation = (profileName) => {
  if (exportScenario === "unavailable") return { httpStatus: 503, body: {} };
  const status = exportScenario.replace(/-\d+$/, "");
  const google = profileName === "SetorTransporte";
  return {
    method: google ? "google" : "password",
    status: google ? status : "none",
    expiresAtUtc: status === "none" ? null : minutes(2),
    request:
      !google || status === "none"
        ? null
        : {
            report: "institutional-fleet",
            from: day(-14),
            to: day(-1),
            plate: "OFI",
            driverName: "Motorista Fictício",
            categoryName: null,
            vehicleIdentification: null,
            status: "Concluido",
          },
  };
};
const pdfFile = () => {
  const httpStatus = Number(/-(\d+)$/.exec(exportScenario)?.[1] ?? 200);
  if (httpStatus === 200)
    return {
      pdf: "%PDF-1.4 fictitious",
      fileName: `utilizacoes-frota-${day(-14)}-a-${day(-1)}.pdf`,
    };
  if (httpStatus === 0) return { hold: true };
  return {
    httpStatus,
    body:
      httpStatus === 400
        ? {
            errors: {
              report: [
                "A exportação deve conter no máximo 1000 registros. Reduza o período ou aplique filtros.",
              ],
            },
          }
        : {},
  };
};
const reportOf = (items, { searchParams }) => ({
  ...pageOf(items),
  from: searchParams.get("from"),
  to: searchParams.get("to"),
  timeZoneId: "America/Recife",
});
const movements = () =>
  openAccesses().map((access, index) => ({
    id: access.id,
    entryAtUtc: access.entryAtUtc,
    exitAtUtc: index ? minutes(-5) : null,
    driverName: access.driverName,
    vehicleType: access.vehicleType,
    plate: access.plate,
    vehicleIdentification: null,
    categoryName: access.categoryName,
    objective: access.objective,
    status: index ? "Encerrado" : "Aberto",
    closureType: null,
    eventName: null,
    entryRecordedBy: actor,
    exitRecordedBy: index ? actor : null,
  }));
const fleetReport = () => [
  {
    id: 1,
    plate: "OFI1A11",
    vehicleIdentification: "Frota 1",
    driverName: "Motorista Fictício Um",
    departureAtUtc: minutes(-150),
    departureMileage: 12_300,
    returnAtUtc: minutes(-20),
    returnMileage: 12_410,
    distance: 110,
    itinerary: "Belo Jardim a Caruaru, visita técnica fictícia",
    status: "Concluido",
    departureRecordedBy: actor,
    returnRecordedBy: actor,
  },
  {
    id: 3,
    plate: "OFI3C33",
    vehicleIdentification: "Frota 3",
    driverName: "Motorista Fictícia Dois",
    departureAtUtc: minutes(-900),
    departureMileage: 12_300,
    returnAtUtc: minutes(-700),
    returnMileage: 12_100,
    distance: null,
    mileageUnderReview: true,
    itinerary: "Rota de alunos",
    status: "Concluido",
    departureRecordedBy: actor,
    returnRecordedBy: actor,
  },
];

// Yesterday from 07:00 to 09:00, and an outage that crossed the night.
const incidents = () =>
  [
    ["Folha fictícia 12 da portaria", -1, "07:00", -1, "09:00"],
    ["Folha fictícia 11, noite sem energia", -6, "22:00", -5, "05:30"],
  ].map(([paperReference, startDay, start, endDay, end], index) => ({
    incidentId: `${index + 1}1111111-1111-4111-8111-111111111111`,
    paperReference,
    startedAtUtc: new Date(`${day(startDay)}T${start}:00-03:00`).toISOString(),
    endedAtUtc: new Date(`${day(endDay)}T${end}:00-03:00`).toISOString(),
    createdById: 3,
    createdAtUtc: minutes(-300),
    lastLineNumber: index ? null : 5,
  }));
// The last line was corrected later and fills every field of the sheet.
const paperImports = (status, incidentId, profileName) =>
  [
    ["Pendente", 7],
    ["Pendente", 1],
    ["Conferida", 7],
    ["Recusada", 7],
    ["Pendente", 7],
  ]
    .map(([reviewStatus, importedById], index) => ({
      accessRecordId: index + 1,
      incidentId: incidents()[0].incidentId,
      importedById,
      lineNumber: index + 1,
      paperAuthorReference: "Plantão fictício",
      observedEntryAtUtc: incidents()[0].startedAtUtc,
      observedExitAtUtc: index ? incidents()[0].endedAtUtc : null,
      importedAtUtc: minutes(-400),
      justification: "Queda de energia fictícia",
      reviewStatus,
      reviewedById: reviewStatus === "Pendente" ? null : 3,
      reviewedAtUtc: reviewStatus === "Pendente" ? null : minutes(-300),
      reviewReason:
        reviewStatus === "Pendente"
          ? null
          : "Conferido com a folha guardada na portaria.",
      plate: people[index % 3][0],
      driverName: people[index % 3][1],
      paperReference: incidents()[0].paperReference,
      categoryName: index === 1 ? "Entrega" : "Visitante",
      objective:
        index === 4
          ? "Entrega fictícia de equipamentos para o laboratório"
          : "Reunião",
      vehicleType: index === 1 ? null : "Automóvel",
      // The sheet of line 1 has another type. Line 5 is older than this field.
      paperVehicleType: ["Caminhonete", null, "Automóvel", "Automóvel", null][
        index
      ],
      observation:
        index === 4
          ? "Carga fictícia no porta-malas. Entrou acompanhado pelo setor que recebeu os equipamentos."
          : null,
      eventAuthorizationName: index === 4 ? "Semana fictícia de ciência" : null,
      importedByName:
        importedById === 7 ? "Operador Fictício Sete" : "Conta Fictícia 1",
      // The API sends this name only to who reads the whole queue.
      reviewedByName:
        reviewStatus !== "Pendente" &&
        ["Administrador", "SetorTransporte"].includes(profileName)
          ? "Conta Fictícia 3"
          : null,
      correctedFields: index === 4 ? ["objective"] : [],
    }))
    .filter(
      (item) =>
        (!status || item.reviewStatus === status) &&
        (!incidentId || item.incidentId === incidentId),
    );

export const sessionHeaders = () => ({
  "X-Server-Time": minutes(0),
  "X-Session-Inactivity-Expires-At": minutes(14),
  "X-Session-Absolute-Expires-At": minutes(300),
  "X-Session-Server-Time": minutes(0),
});

/** What the server refuses to Administrador, who only consults the operation. */
const isOperational = (method, path) =>
  method === "GET"
    ? /^\/access-records\/entry-(candidates|suggestions)$/.test(path)
    : !/^\/(auth|users|reports)(\/|$)/.test(path);

export function respond(method, url, profileName, body) {
  const session = () => ({
    accessToken: "fictitious",
    expiresAtUtc: minutes(10),
    user: {
      email: "pessoa@example.test",
      id: 1,
      // "PrimeiroAcesso" is a gatekeeper who still has to replace the password.
      profileName: profileName === "PrimeiroAcesso" ? "Porteiro" : profileName,
      requiresPasswordChange: profileName === "PrimeiroAcesso",
    },
  });
  const routes = {
    ...Object.fromEntries(
      openAccesses().map(({ id }) => [
        `POST /access-records/${id}/exit-deadline/extension`,
        () => {
          extendedDeadlines.set(id, minutes(body.minutes));
          return openAccesses()[id - 1];
        },
      ]),
    ),
    "POST /access-records/1/exit": () => {
      closedAccesses.add(1);
      return {
        ...openAccesses()[0],
        exitAtUtc: minutes(0),
        status: "Encerrado",
        updatedById: 1,
      };
    },
    "POST /auth/login": session,
    "POST /auth/refresh": session,
    "GET /auth/csrf": () => ({ requestToken: "fictitious" }),
    "GET /auth/providers": () => ({ googleEnabled: false }),
    "GET /access-records/entry-suggestions": () => {
      const query = (url.searchParams.get("query") ?? "").toLowerCase();
      return [
        ...people,
        ["ABE4D56", "Condutor Fictício de Volta", "Aluno", 25, 190],
      ]
        .filter(([plate, name]) =>
          `${plate} ${name}`.toLowerCase().includes(query),
        )
        .map(([plate, driverName, affiliation, personId, vehicleId]) => ({
          vehicleId,
          personId,
          plate,
          driverName,
          vehicleType: "Automóvel",
          hasOpenAccess: vehicleId === forgottenExit().vehicleId,
          // The last person came earlier today, so the entry offers a return.
          ...(personId === 24
            ? {
                source: "SameDayVisit",
                affiliation: null,
                previousObjective: "Serviço ou manutenção",
                expiresAtUtc: minutes(120),
              }
            : {
                source: "CampusRegistration",
                affiliation,
                previousObjective: null,
                expiresAtUtc: null,
              }),
        }));
    },
    "GET /access-records/open": () => {
      const records = [...openAccesses(), forgottenExit()].filter(
        ({ id }) => !closedAccesses.has(id),
      );
      if (unansweredEntry) records.push(unansweredEntry);
      unansweredEntry = null;
      return records;
    },
    "POST /access-records/90/exceptional-closure": () => ({
      ...forgottenExit(),
      closureType: "Excepcional",
      exceptionalClosureObservation: body.observation,
      exceptionalClosureReason: body.reason,
      exitAtUtc: body.observedExitAtUtc,
      regularizedAtUtc: minutes(0),
      status: "Encerrado",
    }),
    // The stored type of a plate that starts with TIP is always "Van".
    "POST /access-records/entries": () => {
      const entry = {
        ...openAccesses()[0],
        ...(body.plate?.startsWith("TIP") && { vehicleType: "Van" }),
      };
      if (body.plate !== "SEM1A23") return entry;
      unansweredEntry = {
        ...entry,
        id: 91,
        plate: body.plate,
        driverName: body.driverName,
        entryAtUtc: minutes(0),
      };
      return { httpStatus: 503, body: {} };
    },
    "GET /access-records/history": () => {
      const records = openAccesses();
      if (changedByOthers) records[2].vehicleType = "Micro-ônibus";
      changedByOthers = false;
      return pageOf(records);
    },
    "GET /institutional-drivers": drivers,
    "POST /institutional-drivers": () =>
      register(
        body,
        "institutional_driver_request_key_reused",
        () => authorizeDriver(body),
        {
          httpStatus: 409,
          body: { code: "institutional_driver_already_inactive" },
        },
      ),
    "GET /institutional-drivers/inactive": inactiveDrivers,
    "POST /institutional-drivers/8/reactivation": () => null,
    "POST /institutional-drivers/9/reactivation": () =>
      body?.confirmPossibleDuplicate ? null : namesake(),
    "PUT /vehicles/33/type": () => correctType(33, body),
    "PUT /vehicles/34/type": () => correctType(34, body),
    "PUT /vehicles/35/type": () => {
      changedByOthers = true;
      return correctType(35, body);
    },
    "GET /institutional-vehicles": vehicles,
    "GET /institutional-vehicles/inactive": () => [inactiveVehicle()],
    "POST /institutional-vehicles": () => createVehicle(body),
    "POST /institutional-vehicles/9/reactivation": () => null,
    "POST /campus-drivers/22/vehicles": () =>
      refuse(
        "vehicle",
        "A placa já está cadastrada com o tipo Van. Confira o tipo antes de tentar novamente.",
      ),
    "GET /institutional-vehicle-usages/open": () => [usage(false)],
    "GET /institutional-vehicle-usages/history": () =>
      pageOf(
        [usage(true), disputedUsage()].filter(
          ({ mileageUnderReview }) =>
            mileageUnderReview || !url.searchParams.get("mileageUnderReview"),
        ),
      ),
    "POST /institutional-vehicle-usages/1/returns": () => ({
      ...usage(true),
      ...body,
      mileageUnderReview: Boolean(body.departureMileageDisputed),
    }),
    "GET /mileage-correction-requests": () =>
      pageOf(
        mileageRequests(profileName).filter(
          ({ status }) =>
            !url.searchParams.get("status") ||
            status === url.searchParams.get("status"),
        ),
      ),
    "POST /institutional-vehicle-usages/1/mileage-correction-requests": () => ({
      ...mileageRequests("Vigilante")[0],
      ...body,
      current: body.original,
    }),
    "GET /event-authorizations": () => pageOf(events()),
    "POST /event-authorizations": () =>
      register(
        body,
        "event_authorization_request_key_reused",
        () => events()[0],
        { ...events()[0], active: false },
      ),
    "POST /campus-drivers": () =>
      register(
        body,
        "campus_driver_request_key_reused",
        () => campusDrivers()[0],
        { ...campusDrivers()[0], active: false },
      ),
    "GET /campus-drivers": () => ({
      items: campusDrivers(),
      page: 1,
      pageSize: 20,
      totalCount: 2,
    }),
    "GET /users": () => pageOf(accounts()),
    "GET /audits": () => pageOf(audits(profileName)),
    "GET /reports/vehicle-movements": () => reportOf(movements(), url),
    "GET /reports/institutional-fleet": () => reportOf(fleetReport(), url),
    "GET /reports/pdf-confirmation": () => pdfConfirmation(profileName),
    "POST /reports/vehicle-movements/pdf": pdfFile,
    "POST /reports/institutional-fleet/pdf": pdfFile,
    // Not a Google address, so the screen refuses it and never leaves the machine.
    "POST /reports/vehicle-movements/pdf/confirmation": () => ({
      authorizationUrl: "https://example.test/",
      expiresAtUtc: minutes(5),
    }),
    "GET /paper-reconciliation/incidents": incidents,
    "POST /paper-reconciliation/incidents": () => {
      const { incidentId, paperReference, startedAt, endedAt } = body;
      return {
        incidentId,
        paperReference,
        startedAtUtc: new Date(startedAt).toISOString(),
        endedAtUtc: new Date(endedAt).toISOString(),
        createdById: 1,
        createdAtUtc: minutes(0),
        lastLineNumber: null,
      };
    },
    "GET /paper-reconciliation/authors": () => [
      { name: "Álvaro Fictício da Portaria Principal", profile: "Vigilante" },
      { name: "Bruna Fictícia", profile: "Porteiro" },
      { name: "Bruna Fictícia", profile: "Vigilante" },
      { name: "Caio Fictício", profile: "Porteiro" },
    ],
    "GET /paper-reconciliation/imports": () => {
      const items = paperImports(
        url.searchParams.get("status"),
        url.searchParams.get("incidentId"),
        profileName,
      );
      return { items, page: 1, pageSize: 25, totalCount: items.length };
    },
    // Line 77 asks about the exit, 88 is taken and 99 loses its answer, to see the messages.
    "POST /paper-reconciliation/imports": () => {
      const { exitNotRecorded, lineNumber, observedExitAt } = body;
      if (lineNumber === 77 && !observedExitAt && !exitNotRecorded)
        return { httpStatus: 409, body: { code: "paper_exit_not_recorded" } };
      if (lineNumber === 88)
        return {
          httpStatus: 409,
          body: { code: "paper_line_already_imported" },
        };
      if (lineNumber === 99) return { httpStatus: 503, body: {} };
      return {
        accessRecordId: 900 + lineNumber,
        reviewStatus: "Pendente",
        importedAtUtc: minutes(0),
      };
    },
    "POST /paper-reconciliation/imports/1/review": () => ({
      accessRecordId: 1,
      reviewStatus: body.accept ? "Conferida" : "Recusada",
      importedAtUtc: minutes(-400),
    }),
    "GET /access-correction-requests": () => pageOf([]),
    "GET /operations/daily-summary": () => ({
      localDate: day(),
      timeZoneId: "America/Recife",
      periodStartUtc: `${day()}T03:00:00Z`,
      periodEndUtcExclusive: `${day(1)}T03:00:00Z`,
      generalAccess: {
        entries: 9 + openVehicles,
        exits: 10,
        openAtStart: 1,
        openAtEnd: openVehicles,
      },
      institutionalUsages: {
        departures: 3,
        returns: 2,
        openAtStart: 0,
        openAtEnd: 1,
        averageCompletedUsageSeconds: 5400,
      },
      eventAccess: { entries: 0, eventsWithEntries: 0 },
      hourlyAccess: Array.from({ length: 24 }, (_, hour) => ({
        hour,
        entries: [7, 8, 13, 14].includes(hour) ? 3 : 0,
        exits: [11, 17].includes(hour) ? 4 : 0,
      })),
      recentDailyAccess: Array.from({ length: 14 }, (_, index) => ({
        localDate: day(index - 13),
        entries: 10 + index,
        exits: 9 + index,
      })),
      accessCategories: [
        { label: "Aluno", count: 7 },
        { label: "Visitante", count: 5 },
      ],
      vehicleTypes: [
        { label: "Automóvel", count: 9 },
        { label: "Motocicleta", count: 3 },
      ],
    }),
  };
  const path = url.pathname.replace(/^\/api/, "");
  if (profileName === "Administrador" && isOperational(method, path))
    return { httpStatus: 403, body: {} };
  return routes[`${method} ${path}`]?.();
}
