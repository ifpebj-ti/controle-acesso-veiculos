import { describe, expect, it } from "vitest";

import type { InstitutionalDriver } from "../types";
import { filterDriversByName } from "./driverSearch";

const driver = (id: number, name: string): InstitutionalDriver => ({
  authorizedAtUtc: "2026-09-04T12:00:00Z",
  authorizedById: 1,
  id,
  name,
  personId: id + 50,
  updatedAtUtc: null,
  updatedById: null,
});
const drivers = [driver(1, "Motorista  Fictício"), driver(2, "Outra Pessoa")];

describe("filterDriversByName", () => {
  it.each(["  MOTORISTA FICTICIO ", "motorista   fictício", "ficti"])(
    "finds the same name as the server for %j",
    (query) => {
      expect(filterDriversByName(drivers, query)).toEqual([drivers[0]]);
    },
  );

  it("keeps every driver without a query", () => {
    expect(filterDriversByName(drivers, "  ")).toBe(drivers);
  });
});
