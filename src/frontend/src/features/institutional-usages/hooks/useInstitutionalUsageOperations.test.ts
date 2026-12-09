import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useConfirmation } from "../../../components/ui/confirmationContext";
import {
  describeApiError,
  getApiValidationErrors,
} from "../../../services/api-errors";
import {
  listOpenInstitutionalUsages,
  registerInstitutionalDeparture,
  registerInstitutionalReturn,
} from "../services/institutionalUsagesService";
import type { InstitutionalVehicleUsage } from "../types";
import { useInstitutionalUsageOperations } from "./useInstitutionalUsageOperations";

vi.mock("../../../components/ui/confirmationContext", () => ({
  useConfirmation: vi.fn(),
}));
vi.mock("../../../services/api-errors", () => ({
  describeApiError: vi.fn(),
  getApiValidationErrors: vi.fn(),
}));
vi.mock("../services/institutionalUsagesService", () => ({
  listOpenInstitutionalUsages: vi.fn(),
  registerInstitutionalDeparture: vi.fn(),
  registerInstitutionalReturn: vi.fn(),
}));

const departure = {
  vehicleId: 1,
  driverId: 2,
  departureMileage: 300,
  itinerary: "Trajeto fictício",
};
const usage: InstitutionalVehicleUsage = {
  ...departure,
  id: 3,
  plate: null,
  vehicleIdentification: "FROTA-DEMO",
  driverName: "Condutor fictício",
  departureAtUtc: "2026-12-08T12:00:00Z",
  returnAtUtc: null,
  returnMileage: null,
  status: "EmUso",
  createdById: 4,
  updatedById: null,
};
const confirm = vi.fn<(options: unknown) => Promise<boolean>>();

describe("useInstitutionalUsageOperations", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(useConfirmation).mockReturnValue(confirm);
    confirm.mockResolvedValue(true);
    vi.mocked(listOpenInstitutionalUsages).mockResolvedValue([usage]);
    vi.mocked(describeApiError).mockReturnValue({
      kind: "network",
      message: "Serviço indisponível.",
    });
    vi.mocked(getApiValidationErrors).mockReturnValue({});
  });

  it("does not load open usages when the operation is disabled", async () => {
    const { result } = renderHook(() => useInstitutionalUsageOperations(false));
    await act(async () => {
      expect(await result.current.load()).toBe(false);
    });
    expect(result.current.status).toBe("idle");
    expect(listOpenInstitutionalUsages).not.toHaveBeenCalled();
  });

  it("preserves the access barrier when the initial query is denied", async () => {
    vi.mocked(listOpenInstitutionalUsages).mockRejectedValueOnce(
      new Error("denied"),
    );
    vi.mocked(describeApiError).mockReturnValue({
      kind: "access-denied",
      message: "Acesso negado.",
      status: 403,
    });
    const { result } = renderHook(() => useInstitutionalUsageOperations(true));

    await waitFor(() => expect(result.current.status).toBe("denied"));
    expect(result.current.errorMessage).toBe("Acesso negado.");
    expect(result.current.usages).toEqual([]);
  });

  it("leaves a canceled return available without submitting it", async () => {
    confirm.mockResolvedValueOnce(false);
    const { result } = renderHook(() => useInstitutionalUsageOperations(true));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    act(() => result.current.openReturn(usage));

    await act(async () => result.current.saveReturn({ returnMileage: 320 }));

    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        description: expect.stringContaining("FROTA-DEMO"),
      }),
    );
    expect(registerInstitutionalReturn).not.toHaveBeenCalled();
    expect(result.current.returningUsage).toEqual(usage);
    expect(result.current.pendingAction).toBeNull();
  });

  it("reports a denied departure without announcing or refreshing a save", async () => {
    vi.mocked(registerInstitutionalDeparture).mockRejectedValueOnce(
      new Error("denied"),
    );
    vi.mocked(describeApiError).mockReturnValue({
      kind: "access-denied",
      message: "Acesso negado.",
      status: 403,
    });
    const { result } = renderHook(() => useInstitutionalUsageOperations(true));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    act(() => result.current.openDeparture());

    await act(async () => result.current.saveDeparture(departure));

    expect(result.current.status).toBe("denied");
    expect(result.current.errorMessage).toBe("Acesso negado.");
    expect(result.current.notice).toBeNull();
    expect(listOpenInstitutionalUsages).toHaveBeenCalledOnce();
  });

  it("keeps the departure form recoverable after a transient failure", async () => {
    vi.mocked(registerInstitutionalDeparture).mockRejectedValueOnce(
      new Error("network"),
    );
    const { result } = renderHook(() => useInstitutionalUsageOperations(true));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    act(() => result.current.openDeparture());

    await act(async () => result.current.saveDeparture(departure));

    expect(result.current.departureOpen).toBe(true);
    expect(result.current.formError).toBe("Serviço indisponível.");
    expect(result.current.notice).toBeNull();
    expect(result.current.pendingAction).toBeNull();
  });

  it("keeps the selected return available after a transient failure", async () => {
    vi.mocked(registerInstitutionalReturn).mockRejectedValueOnce(
      new Error("network"),
    );
    const { result } = renderHook(() => useInstitutionalUsageOperations(true));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    act(() => result.current.openReturn(usage));

    await act(async () => result.current.saveReturn({ returnMileage: 320 }));

    expect(result.current.returningUsage).toEqual(usage);
    expect(result.current.formError).toBe("Serviço indisponível.");
    expect(result.current.notice).toBeNull();
    expect(result.current.pendingAction).toBeNull();
  });

  it("serializes departure submissions started in the same render", async () => {
    vi.mocked(registerInstitutionalDeparture).mockResolvedValueOnce(usage);
    const { result } = renderHook(() => useInstitutionalUsageOperations(true));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    act(() => result.current.openDeparture());

    await act(async () => {
      await Promise.all([
        result.current.saveDeparture(departure),
        result.current.saveDeparture(departure),
      ]);
    });

    expect(registerInstitutionalDeparture).toHaveBeenCalledOnce();
    expect(listOpenInstitutionalUsages).toHaveBeenCalledTimes(2);
    expect(result.current.departureOpen).toBe(false);
  });

  it("allows a fresh return confirmation after canceling and submits only once", async () => {
    let cancelConfirmation!: (allowed: boolean) => void;
    confirm.mockReturnValueOnce(
      new Promise<boolean>((resolve) => {
        cancelConfirmation = resolve;
      }),
    );
    vi.mocked(registerInstitutionalReturn).mockResolvedValueOnce(usage);
    const { result } = renderHook(() => useInstitutionalUsageOperations(true));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    act(() => result.current.openReturn(usage));

    const input = { returnMileage: 320 };
    let firstAttempt!: Promise<void>;
    await act(async () => {
      firstAttempt = result.current.saveReturn(input);
      await result.current.saveReturn(input);
    });
    expect(confirm).toHaveBeenCalledOnce();
    expect(registerInstitutionalReturn).not.toHaveBeenCalled();

    await act(async () => {
      cancelConfirmation(false);
      await firstAttempt;
    });
    expect(result.current.returningUsage).toEqual(usage);
    expect(result.current.pendingAction).toBeNull();

    await act(async () => result.current.saveReturn(input));
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(registerInstitutionalReturn).toHaveBeenCalledExactlyOnceWith(
      usage.id,
      input,
    );
    expect(result.current.returningUsage).toBeNull();
  });

  it("clears protected data and ignores a list response received after a denied return", async () => {
    let resolveList!: (items: InstitutionalVehicleUsage[]) => void;
    vi.mocked(registerInstitutionalReturn).mockRejectedValueOnce(
      new Error("denied"),
    );
    vi.mocked(describeApiError).mockReturnValue({
      kind: "access-denied",
      message: "Acesso negado.",
      status: 403,
    });
    const { result } = renderHook(() => useInstitutionalUsageOperations(true));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    act(() => result.current.openReturn(usage));

    vi.mocked(listOpenInstitutionalUsages).mockReturnValueOnce(
      new Promise((resolve) => {
        resolveList = resolve;
      }),
    );
    let refresh!: Promise<boolean>;
    await act(async () => {
      refresh = result.current.load();
      await result.current.saveReturn({ returnMileage: 320 });
      resolveList([usage]);
      expect(await refresh).toBe(false);
    });

    expect(result.current.status).toBe("denied");
    expect(result.current.usages).toEqual([]);
    expect(result.current.errorMessage).toBe("Acesso negado.");
    expect(result.current.notice).toBeNull();
  });
});
