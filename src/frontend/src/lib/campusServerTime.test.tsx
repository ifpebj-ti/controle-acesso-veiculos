import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AccessDetailsDialog } from "../features/access-records/components/AccessDetailsDialog";
import { OpenAccessList } from "../features/access-records/components/OpenAccessList";
import { exceptionalClosureFormSchema } from "../features/access-records/schemas/accessRecordSchemas";
import type { AccessRecord } from "../features/access-records/types";
import { createInitialReportFilters } from "../features/administrative-reports/model/reportPresentation";
import { initialFilters } from "../features/institutional-usages/model/usageHistoryFilters";
import { isEntrySuggestionCurrent } from "../features/person-preregistration/model/entrySuggestionExpiry";
import type { EntrySuggestion } from "../features/person-preregistration/schemas/campusDriverSchemas";
import { api } from "../services/api";
import { campusToday } from "./campusTime";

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

describe.each([
  ["three days behind", "2030-06-07T12:30:00Z"],
  ["three days ahead", "2030-06-13T12:30:00Z"],
])("with the clock of the device %s", (_, device) => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(device));
    // Any answer that says the time is enough, whoever asked for it.
    await api.get("/access-records/open", {
      adapter: async (config) => ({
        config,
        data: [],
        headers: { "x-server-time": server },
        status: 200,
        statusText: "OK",
      }),
    });
  });
  afterEach(() => vi.useRealTimers());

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
