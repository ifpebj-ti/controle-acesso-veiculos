import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { AxiosError } from "axios";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AccessDetailsDialog } from "../features/access-records/components/AccessDetailsDialog";
import { EntryCandidateSearch } from "../features/access-records/components/EntryCandidateSearch";
import { OpenAccessList } from "../features/access-records/components/OpenAccessList";
import { useAccessHistory } from "../features/access-records/hooks/useAccessHistory";
import { useForgottenExit } from "../features/access-records/hooks/useForgottenExit";
import { useOpenAccessRecords } from "../features/access-records/hooks/useOpenAccessRecords";
import { exceptionalClosureFormSchema } from "../features/access-records/schemas/accessRecordSchemas";
import type { AccessRecord } from "../features/access-records/types";
import { useAuditTrail } from "../features/audit-trail/hooks/useAuditTrail";
import {
  SessionContext,
  type SessionContextValue,
} from "../features/authentication/session/SessionContext";
import { EventAuthorizationCatalog } from "../features/event-authorizations/components/EventAuthorizationCatalog";
import { useCurrentEventAuthorizations } from "../features/event-authorizations/hooks/useCurrentEventAuthorizations";
import type { EventAuthorization } from "../features/event-authorizations/types";
import { useOperationalSummary } from "../features/operational-summary";
import { PaperIncidentForm } from "../features/paper-reconciliation/PaperIncidentForm";
import { createInitialReportFilters } from "../features/administrative-reports/model/reportPresentation";
import { initialFilters } from "../features/institutional-usages/model/usageHistoryFilters";
import { isEntrySuggestionCurrent } from "../features/person-preregistration/model/entrySuggestionExpiry";
import type { EntrySuggestion } from "../features/person-preregistration/schemas/campusDriverSchemas";
import { DashboardPage } from "../pages/DashboardPage";
import { NewAccessPage } from "../pages/NewAccessPage";
import { api } from "../services/api";
import { campusToday, toCampusInput } from "./campusTime";

const none = vi.fn();
const record = {
  categoryName: "Visitante",
  createdById: 1,
  driverName: "Pessoa Fictícia",
  entryAtUtc: "2030-06-10T12:00:00Z",
  exitAtUtc: null,
  id: 1,
  objective: "Reunião",
  observation: null,
  personId: 1,
  plate: "DEM1A01",
  status: "Aberto",
  updatedById: null,
  vehicleId: 1,
  vehicleType: "Automóvel",
} as AccessRecord;

// Half past nine at the campus, on the tenth.
const server = "2030-06-10T12:30:00Z";

// In force for an hour, so either wrong clock would leave it out.
const event = {
  active: true,
  area: "Pátio Fictício",
  createdAtUtc: "2030-06-01T12:00:00Z",
  createdById: 1,
  endsAtUtc: "2030-06-10T13:00:00Z",
  id: 7,
  name: "Evento Fictício",
  notes: null,
  overnightAllowed: false,
  parkingLocation: "Interno",
  responsible: "Setor Fictício",
  responsibleContact: null,
  responsibleEmail: null,
  responsiblePhone: null,
  startsAtUtc: "2030-06-10T12:00:00Z",
  updatedAtUtc: null,
  updatedById: null,
  vehicleRules: [
    {
      id: 9,
      plate: null,
      presentQuantity: 0,
      quantity: 1,
      remainingQuantity: 1,
      totalEntries: 0,
      vehicleType: "Van",
    },
  ],
} satisfies EventAuthorization;
const eventPage = {
  items: [event],
  page: 1,
  pageSize: 100,
  totalCount: 1,
  totalPages: 1,
};
const summary = {
  accessCategories: [],
  eventAccess: { entries: 0, eventsWithEntries: 0 },
  generalAccess: { entries: 0, exits: 0, openAtEnd: 0, openAtStart: 0 },
  hourlyAccess: Array.from({ length: 24 }, (_, hour) => ({
    entries: 0,
    exits: 0,
    hour,
  })),
  institutionalUsages: {
    departures: 0,
    openAtEnd: 0,
    openAtStart: 0,
    returns: 0,
  },
  localDate: "2030-06-10",
  periodEndUtcExclusive: "2030-06-11T03:00:00Z",
  periodStartUtc: "2030-06-10T03:00:00Z",
  recentDailyAccess: Array.from({ length: 14 }, (_, index) => ({
    entries: 0,
    exits: 0,
    localDate: new Date(Date.UTC(2030, 4, 28 + index))
      .toISOString()
      .slice(0, 10),
  })),
  timeZoneId: "America/Recife",
  vehicleTypes: [],
};
const justEntered = { ...record, entryAtUtc: "2030-06-10T12:29:00Z" };

/** What the server answers. Without one, the connection is lost. */
let answers: Record<string, unknown>;
let asked: string[];
const adapter = api.defaults.adapter;
const hour = (instant: number | null | undefined) =>
  instant ? toCampusInput(instant) : null;

const signedIn = (page: React.ReactNode) => (
  <SessionContext.Provider
    value={
      {
        expiresAtUtc: "2030-06-10T13:00:00Z",
        sessionEndReason: null,
        status: "authenticated",
        user: {
          email: "operator@example.test",
          id: 1,
          profileName: "Porteiro",
          requiresPasswordChange: false,
        },
      } as SessionContextValue
    }
  >
    <MemoryRouter>{page}</MemoryRouter>
  </SessionContext.Provider>
);

describe.each([
  ["three days behind", "2030-06-07T12:30:00Z"],
  ["three days ahead", "2030-06-13T12:30:00Z"],
])("with the clock of the device %s", (_, device) => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(device));
    asked = [];
    answers = {
      "/access-records/entry-suggestions": [],
      "/access-records/open": [justEntered],
      "/event-authorizations": eventPage,
      "/operations/daily-summary": summary,
    };
    api.defaults.adapter = async (config) => {
      asked.push(config.url ?? "");
      const data = answers[config.url ?? ""];
      if (data === undefined)
        throw new AxiosError("offline", AxiosError.ERR_NETWORK, config);
      return {
        config,
        data,
        headers: { "x-server-time": server },
        status: 200,
        statusText: "OK",
      };
    };
    // Any answer that says the time is enough, whoever asked for it.
    await api.get("/access-records/open");
  });
  afterEach(() => {
    api.defaults.adapter = adapter;
    vi.useRealTimers();
  });

  it.each([
    [
      "the period of the history",
      () => useAccessHistory().draft.toDate,
      "2030-06-10",
    ],
    [
      "the period of the audit",
      () => useAuditTrail(false).draft.toUtc,
      "2030-06-10T09:30",
    ],
    [
      "when the open accesses were read",
      () => hour(useOpenAccessRecords().lastUpdatedAt?.getTime()),
      "2030-06-10T09:30",
    ],
    [
      "when the overview was read",
      () => hour(useOperationalSummary().readAt),
      "2030-06-10T09:30",
    ],
    [
      "when the free slots were read",
      () => hour(useCurrentEventAuthorizations(true).readAt),
      "2030-06-10T09:30",
    ],
    [
      "the events in force",
      () => useCurrentEventAuthorizations(true).events[0]?.name,
      "Evento Fictício",
    ],
    [
      "an entry of moments ago",
      () =>
        useForgottenExit({
          knownOpen: undefined,
          onReleased: none,
          plate: "DEM1A01",
          submitting: false,
        }).origin,
      "recent",
    ],
  ])("tells %s", async (_what, useValue, expected) => {
    const { result } = renderHook(useValue);
    await waitFor(() => expect(result.current).toBe(expected));
  });

  it("shows the event in force in the catalog", () => {
    render(
      <EventAuthorizationCatalog
        canManage={false}
        onCancel={none}
        onEdit={none}
        onPageChange={none}
        page={eventPage}
        pendingAction={null}
        status="ready"
      />,
    );
    expect(screen.getByText("Em vigor")).toBeInTheDocument();
  });

  it("shows the day on the overview", async () => {
    render(signedIn(<DashboardPage />));
    expect(await screen.findByText(/10 de junho/)).toBeInTheDocument();
  });

  // A sheet without an answer is kept for its person, so each one is new.
  it.each([
    ["09:20", false, 1],
    ["09:40", true, 2],
  ])("judges the end of an outage at %s", async (endTime, refused, person) => {
    render(
      <PaperIncidentForm onCancel={none} onRegistered={none} userId={person} />,
    );
    const type = (label: RegExp, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    type(/Identificação da folha/, "Folha fictícia");
    type(/Dia em que o sistema parou/, "2030-06-10");
    type(/Hora em que parou/, "08:00");
    type(/Dia em que voltou/, "2030-06-10");
    type(/Hora em que voltou/, endTime);
    fireEvent.submit(screen.getByRole("form", { name: "Cadastrar folha" }));
    const incidents = "/paper-reconciliation/incidents";
    if (refused) {
      await screen.findByText("O fim não pode ser no futuro.");
      expect(asked).not.toContain(incidents);
    } else await waitFor(() => expect(asked).toContain(incidents));
  });

  it("ends a daily suggestion on the time of the server", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(device));
    await api.get("/access-records/open");
    answers["/access-records/entry-suggestions"] = [
      {
        affiliation: null,
        driverName: "Pessoa Fictícia",
        expiresAtUtc: "2030-06-10T12:30:05Z",
        hasOpenAccess: false,
        personId: 1,
        plate: "DEM1A01",
        previousObjective: null,
        source: "SameDayVisit",
        vehicleId: 1,
        vehicleType: null,
      } satisfies EntrySuggestion,
    ];
    render(
      <EntryCandidateSearch
        onClear={none}
        onSelect={none}
        selectedCandidate={null}
      />,
    );
    fireEvent.change(screen.getByRole("combobox"), {
      target: { value: "DEM" },
    });
    await act(() => vi.advanceTimersByTimeAsync(3_000));
    expect(screen.getByRole("option")).toBeInTheDocument();
    expect(screen.queryByText(/sugestões diárias expiraram/)).toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(3_000));
    expect(screen.getByText(/sugestões diárias expiraram/)).toBeInTheDocument();
  });

  it("recognizes the entry that was sent and got no answer", async () => {
    // Nobody could check the plate before, so only the times can tell.
    delete answers["/access-records/open"];
    render(signedIn(<NewAccessPage />));
    fireEvent.change(screen.getByLabelText(/Placa do veículo/), {
      target: { value: "DEM1A01" },
    });
    fireEvent.change(screen.getByLabelText(/Nome do condutor/), {
      target: { value: record.driverName },
    });
    fireEvent.click(screen.getByRole("radio", { name: "Reunião" }));
    await act(async () => undefined);
    answers["/access-records/open"] = [justEntered];
    fireEvent.click(
      screen.getByRole("button", { name: "Registrar e continuar" }),
    );
    expect(
      await screen.findByText("A entrada já foi registrada às 09:29."),
    ).toBeInTheDocument();
  });

  it("shows how long the vehicle has been on campus", () => {
    const list = render(
      <OpenAccessList
        canExceptionallyClose={false}
        closingId={null}
        closingOperation={null}
        onExceptionalClosure={none}
        records={[record]}
        serverNow={null}
      />,
    );
    expect(
      within(screen.getByTestId("open-access-cards")).getByText("30 min"),
    ).toBeInTheDocument();
    list.unmount();

    render(
      <AccessDetailsDialog
        onClose={none}
        record={record}
        returnFocusTo={null}
      />,
    );
    expect(screen.getAllByText("Em andamento há 30 min")).not.toHaveLength(0);
  });

  it.each([
    ["2030-06-10T09:20", true],
    ["2030-06-10T09:40", false],
  ])("judges the exit time %s", (observedExitAtLocal, accepted) => {
    const result = exceptionalClosureFormSchema.safeParse({
      observation: "Saída percebida quando o veículo voltou.",
      observedExitAtLocal,
      reason: "RegistroDeSaidaOmitido",
    });
    expect(result.success).toBe(accepted);
  });

  it("starts the periods from the day of the campus", () => {
    expect(campusToday()).toBe("2030-06-10");
    expect(createInitialReportFilters()).toMatchObject({
      from: "2030-06-04",
      to: "2030-06-10",
    });
    expect(initialFilters().toUtc).toBe("2030-06-10T09:30");
  });

  it("offers the suggestions of the day until the server ends them", () => {
    const suggestion = (expiresAtUtc: string) =>
      ({ expiresAtUtc, source: "SameDayVisit" }) as EntrySuggestion;
    expect(isEntrySuggestionCurrent(suggestion("2030-06-11T03:00:00Z"))).toBe(
      true,
    );
    expect(isEntrySuggestionCurrent(suggestion("2030-06-10T12:00:00Z"))).toBe(
      false,
    );
  });
});
