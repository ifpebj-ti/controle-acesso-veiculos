import { describe, expect, it, vi } from "vitest";

import type { AdministrativeReportFilters } from "../types";
import {
  createInitialReportFilters,
  fleetStatusOptions,
  formatReportDateTime,
  movementStatusOptions,
  validateReportPeriod,
} from "./reportPresentation";

const filters: AdministrativeReportFilters = {
  from: "2026-01-01",
  to: "2026-01-31",
  plate: "",
  driverName: "",
  categoryName: "",
  vehicleIdentification: "",
  status: "",
  page: 1,
  pageSize: 25,
};

describe("administrative report period", () => {
  it("starts with seven local calendar days across a month boundary", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(2026, 11, 3, 10));
      expect(createInitialReportFilters()).toEqual({
        ...filters,
        from: "2026-11-27",
        to: "2026-12-03",
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it.each(["from", "to"] as const)("requires the %s date", (field) => {
    expect(validateReportPeriod({ ...filters, [field]: "" })).toBe(
      "Informe as duas datas do período.",
    );
  });

  it.each([
    ["invalid", "2026-01-31"],
    ["2026-01-01", "invalid"],
    ["2026-01-31", "2026-01-01"],
  ])("rejects an invalid or reversed period from %s to %s", (from, to) => {
    expect(validateReportPeriod({ ...filters, from, to })).toBe(
      "A data final deve ser igual ou posterior à data inicial.",
    );
  });

  it.each(["2026-01-01", "2026-01-31"])(
    "accepts an inclusive period from 2026-01-01 to %s",
    (to) => {
      expect(validateReportPeriod({ ...filters, to })).toBeNull();
    },
  );

  it("rejects an inclusive period of 32 days", () => {
    expect(validateReportPeriod({ ...filters, to: "2026-02-01" })).toBe(
      "O período máximo permitido é de 31 dias.",
    );
  });
});

describe("administrative report status filters", () => {
  it("offers only the values the system records", () => {
    expect(movementStatusOptions.map(({ value }) => value)).toEqual([
      "",
      "Aberto",
      "Encerrado",
    ]);
    expect(fleetStatusOptions.map(({ value }) => value)).toEqual([
      "",
      "EmUso",
      "Concluido",
    ]);
  });
});

describe("administrative report dates", () => {
  it("shows the date and time in the API time zone", () => {
    const formatted = formatReportDateTime(
      "2026-12-01T01:05:00Z",
      "America/Recife",
    );
    expect(formatted).toContain("30/11/2026");
    expect(formatted).toContain("22:05");
  });

  it("labels an absent timestamp as unrecorded", () => {
    expect(formatReportDateTime(null, "America/Recife")).toBe("Não registrado");
  });
});
