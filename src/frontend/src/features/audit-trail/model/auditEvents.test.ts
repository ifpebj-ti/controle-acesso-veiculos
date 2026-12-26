/// <reference types="node" />

import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { describe, expect, it } from "vitest";

import type { AuditEntry } from "../types";
import { auditEvents, findAuditEvent } from "./auditEvents";
import { auditInventory, type AuditInventoryItem } from "./auditInventory";
import { auditStateRows, describeAuditEntry } from "./auditPresentation";

function entryOf(item: AuditInventoryItem): AuditEntry {
  return {
    action: item.action,
    actorName: "Conta Fictícia",
    actorProfile: "Porteiro",
    actorType: "Human",
    actorUserId: 1,
    details: null,
    entity: item.entity,
    id: 1,
    newState: item.newState ?? null,
    occurredAtUtc: "2030-06-10T11:00:00Z",
    previousState: item.previousState ?? null,
    recordId: 2,
    report: item.report ?? null,
    subject: null,
  };
}

/** Uses of the action type in each store that writes to the audit trail. */
const writers: Record<string, number> = {
  "AccessRecords/AccessCorrectionReviewStore.cs": 2,
  "AccessRecords/VehicleAccessStore.cs": 4,
  "AccessRecords/VehicleTypeAudit.cs": 1,
  "AdministrativeReports/AdministrativeReportStore.cs": 2,
  "Authentication/AuthenticatedPasswordChangeStore.cs": 1,
  "Authentication/AuthenticationUserStore.cs": 2,
  "Authentication/PasswordConfirmationAudit.cs": 1,
  "Authentication/UserAccountStore.cs": 4,
  "CampusDrivers/CampusDriverStore.cs": 2,
  "Contingency/PaperReconciliationStore.cs": 2,
  "EventAuthorizations/EventAuthorizationStore.cs": 3,
  "InstitutionalDrivers/InstitutionalDriverStore.cs": 6,
  "InstitutionalVehicleUsages/InstitutionalVehicleUsageStore.cs": 2,
  "InstitutionalVehicleUsages/MileageCorrectionStore.cs": 3,
  "InstitutionalVehicles/InstitutionalVehicleCatalogStore.cs": 4,
  "VehicleTypes/VehicleTypeCorrectionStore.cs": 1,
};

describe("audit events", () => {
  it.each(
    auditInventory.map((item) => [
      `${item.entity} ${item.action} ${JSON.stringify(item.report ?? item.newState)}`,
      item,
    ]),
  )("has a sentence of its own for %s", (_, item) => {
    const entry = entryOf(item as AuditInventoryItem);
    expect(findAuditEvent(entry)).toBeDefined();
    expect(describeAuditEntry(entry).sentence).toBe(
      (item as AuditInventoryItem).sentence,
    );
  });

  it("has no sentence that the server never produces", () => {
    const used = new Set(
      auditInventory.map((item) => findAuditEvent(entryOf(item))),
    );
    expect(auditEvents.filter((event) => !used.has(event))).toEqual([]);
  });

  it("names every field that the server stores", () => {
    for (const item of auditInventory) {
      for (const row of auditStateRows(
        item.previousState ?? null,
        item.newState ?? null,
      )) {
        expect(row.label, `${item.entity}: ${row.key}`).not.toBe(row.key);
      }
    }
  });

  // A failure here means that a store changed what it writes: review
  // auditInventory.ts and auditEvents.ts, then update the count. It counts the
  // actions only, so a renamed field needs a manual review.
  it("notices a store that changes how many audit actions it uses", () => {
    const root = resolve(
      process.cwd(),
      "../backend/ControleAcessoVeiculos.Infrastructure",
    );
    const found = Object.fromEntries(
      readdirSync(root, { encoding: "utf8", recursive: true })
        .map((file) => file.replaceAll("\\", "/"))
        .filter(
          (file) =>
            file.endsWith(".cs") && !/^(obj|bin|Auditing|Data)\//.test(file),
        )
        .map((file) => [
          file,
          (
            readFileSync(join(root, file), "utf8").match(
              /TipoAcaoAuditoria\.[A-Z]\w+/g,
            ) ?? []
          ).length,
        ])
        .filter(([, count]) => count !== 0),
    );
    expect(found).toEqual(writers);
  });
});
