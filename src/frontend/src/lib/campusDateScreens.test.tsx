import { render, screen } from "@testing-library/react";
import { afterAll, describe, expect, it, vi } from "vitest";

import { InstitutionalDriverCatalog } from "../features/institutional-drivers/components/InstitutionalDriverCatalog";
import { InstitutionalVehicleCatalog } from "../features/institutional-vehicles/components/InstitutionalVehicleCatalog";
import { TemporaryCredentialDialog } from "../features/user-accounts/components/TemporaryCredentialDialog";
import { UserAccountCatalog } from "../features/user-accounts/components/UserAccountCatalog";

// Formatters are created on import, so the device is elsewhere before that.
vi.hoisted(() => vi.stubEnv("TZ", "Asia/Tokyo"));
afterAll(() => vi.unstubAllEnvs());

// 23:30 on the last day of the year at the campus.
const instant = "2027-01-01T02:30:00Z";
const none = vi.fn();

describe("dates on a device in Asia/Tokyo", () => {
  it("shows the campus day of a driver authorization", () => {
    const drivers = [
      {
        authorizedAtUtc: instant,
        authorizedById: 1,
        id: 1,
        name: "Motorista Fictício",
        personId: 2,
        updatedAtUtc: null,
        updatedById: null,
      },
    ];
    render(
      <InstitutionalDriverCatalog
        canManage={false}
        canViewInactive={false}
        drivers={drivers}
        filteredDrivers={drivers}
        focusRequest={0}
        onDeactivate={none}
        onQueryChange={none}
        onReactivate={none}
        onRetryInactive={none}
        onViewChange={none}
        pendingAction={null}
        query=""
        status="ready"
        view="active"
      />,
    );
    expect(screen.getByText("31/12/2026")).toBeInTheDocument();
  });

  it("shows the campus day of a fleet vehicle", () => {
    const vehicles = [
      {
        brand: null,
        color: null,
        createdAtUtc: instant,
        id: 1,
        identification: null,
        model: null,
        plate: "DEM1A23",
        vehicleType: "Van",
        year: null,
      },
    ];
    render(
      <InstitutionalVehicleCatalog
        canManage={false}
        canViewInactive={false}
        filteredVehicles={vehicles}
        focusRequest={0}
        onDeactivate={none}
        onEdit={none}
        onQueryChange={none}
        onReactivate={none}
        onRetryInactive={none}
        onViewChange={none}
        pendingAction={null}
        query=""
        status="ready"
        vehicles={vehicles}
        view="active"
      />,
    );
    expect(screen.getByText(/31\/12\/2026/)).toBeInTheDocument();
  });

  it("shows the campus time of a new temporary credential", () => {
    render(
      <TemporaryCredentialDialog
        accountName="Conta fictícia"
        credential={{
          temporaryCredential: "test-only-credential",
          temporaryCredentialExpiresAtUtc: instant,
        }}
        onClose={none}
        returnFocusTo={null}
      />,
    );
    expect(screen.getByText(/31\/12\/2026, 23:30/)).toBeInTheDocument();
  });

  it("shows the campus dates of an account", () => {
    render(
      <UserAccountCatalog
        currentUserId={9}
        onChangeProfile={none}
        onPageChange={none}
        onResetCredential={none}
        onToggle={none}
        page={{
          items: [
            {
              active: true,
              authenticationMethod: "Local",
              createdAtUtc: instant,
              email: "conta@example.test",
              externalIdentityLinked: false,
              id: 1,
              lockedUntilUtc: null,
              name: "Conta fictícia",
              profileName: "Administrador",
              requiresPasswordChange: true,
              temporaryCredentialExpiresAtUtc: instant,
              updatedAtUtc: null,
            },
          ],
          page: 1,
          pageSize: 25,
          totalCount: 1,
          totalPages: 1,
        }}
        pendingAction={null}
        status="ready"
      />,
    );
    expect(screen.getAllByText(/31\/12\/2026, 23:30/)).not.toHaveLength(0);
    expect(screen.getAllByText("31/12/2026")).not.toHaveLength(0);
  });
});
