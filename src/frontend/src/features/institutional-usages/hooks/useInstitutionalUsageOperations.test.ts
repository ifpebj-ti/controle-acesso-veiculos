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
    expect(listOpenInstitutionalUsages).toHaveBeenCalledTimes(2);

    await act(async () => result.current.saveDeparture(departure));

    expect(result.current.status).toBe("denied");
    expect(result.current.errorMessage).toBe("Acesso negado.");
    expect(result.current.notice).toBeNull();
    expect(listOpenInstitutionalUsages).toHaveBeenCalledTimes(2);
  });

  it("keeps the departure form recoverable after a transient failure", async () => {
    vi.mocked(registerInstitutionalDeparture).mockRejectedValueOnce(
      new Error("network"),
    );
    vi.mocked(listOpenInstitutionalUsages).mockResolvedValue([]);
    const { result } = renderHook(() => useInstitutionalUsageOperations(true));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    act(() => result.current.openDeparture());

    await act(async () => result.current.saveDeparture(departure));

    expect(result.current.departureOpen).toBe(true);
    expect(result.current.formError).toMatch(/não consta em “Veículos em uso”/);
    expect(result.current.notice).toBeNull();
    expect(result.current.pendingAction).toBeNull();
  });

  it.each(["updates", "keeps"] as const)(
    "%s who is away after another gatehouse caused a conflict",
    async (outcome) => {
      vi.mocked(registerInstitutionalDeparture).mockRejectedValueOnce(
        new Error("conflict"),
      );
      vi.mocked(describeApiError).mockReturnValue({
        kind: "conflict",
        message: "Conflito fictício.",
        status: 409,
      });
      vi.mocked(getApiValidationErrors).mockReturnValue({
        driverId: "Este motorista já está em viagem.",
      });
      const { result } = renderHook(() =>
        useInstitutionalUsageOperations(true),
      );
      await waitFor(() => expect(result.current.status).toBe("ready"));
      await act(async () => result.current.openDeparture());
      expect(listOpenInstitutionalUsages).toHaveBeenCalledTimes(2);
      const current = [usage, { ...usage, id: 8, driverId: 9 }];
      if (outcome === "updates")
        vi.mocked(listOpenInstitutionalUsages).mockResolvedValueOnce(current);
      else
        vi.mocked(listOpenInstitutionalUsages).mockRejectedValueOnce(
          new Error("offline"),
        );

      await act(async () => result.current.saveDeparture(departure));

      expect(listOpenInstitutionalUsages).toHaveBeenCalledTimes(3);
      expect(result.current).toMatchObject({
        departureOpen: true,
        serverErrors: { driverId: "Este motorista já está em viagem." },
        status: "ready",
        usages: outcome === "updates" ? current : [usage],
      });
    },
  );

  it("reads the open trips again when the departure form opens, without hiding the current list", async () => {
    let resolveList!: (items: InstitutionalVehicleUsage[]) => void;
    const { result } = renderHook(() => useInstitutionalUsageOperations(true));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(listOpenInstitutionalUsages).toHaveBeenCalledTimes(1);
    vi.mocked(listOpenInstitutionalUsages).mockReturnValueOnce(
      new Promise((resolve) => {
        resolveList = resolve;
      }),
    );

    act(() => result.current.openDeparture());

    expect(listOpenInstitutionalUsages).toHaveBeenCalledTimes(2);
    const usable = {
      departureOpen: true,
      pendingAction: null,
      status: "ready",
    };
    expect(result.current).toMatchObject({ ...usable, usages: [usage] });
    await act(async () => resolveList([]));
    expect(result.current).toMatchObject({ ...usable, usages: [] });
  });

  it("ignores a slow list requested before a saved departure", async () => {
    let resolveOld!: (items: InstitutionalVehicleUsage[]) => void;
    vi.mocked(registerInstitutionalDeparture).mockResolvedValueOnce(usage);
    const { result } = renderHook(() => useInstitutionalUsageOperations(true));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    vi.mocked(listOpenInstitutionalUsages).mockReturnValueOnce(
      new Promise((resolve) => {
        resolveOld = resolve;
      }),
    );
    act(() => result.current.openDeparture());
    await act(async () => result.current.saveDeparture(departure));
    await act(async () => resolveOld([]));

    expect(result.current.usages).toEqual([usage]);
  });

  it("names the vehicle and driver of a saved return and reports the movement", async () => {
    const onMovement = vi.fn();
    vi.mocked(registerInstitutionalReturn).mockResolvedValue(usage);
    const { result } = renderHook(() =>
      useInstitutionalUsageOperations(true, onMovement),
    );
    await waitFor(() => expect(result.current.status).toBe("ready"));

    for (const [identity, label] of [
      [{ plate: "TST1234" }, "TST-1234"],
      [{ vehicleIdentification: "FROTA-DEMO" }, "FROTA-DEMO"],
      [{ vehicleIdentification: null }, "veículo 1"],
    ] as const) {
      act(() => result.current.openReturn({ ...usage, ...identity }));
      await act(async () => result.current.saveReturn({ returnMileage: 320 }));
      expect(result.current.notice).toBe(
        `Retorno de ${label} registrado, com Condutor fictício. A viagem ficou salva no histórico da frota.`,
      );
    }
    expect(onMovement).toHaveBeenCalledTimes(3);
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
    expect(result.current.formError).toMatch(/continua em aberto/);
    expect(result.current.notice).toBeNull();
    expect(result.current.pendingAction).toBeNull();
  });

  it("serializes departure submissions started in the same render", async () => {
    vi.mocked(registerInstitutionalDeparture).mockResolvedValueOnce(usage);
    const { result } = renderHook(() => useInstitutionalUsageOperations(true));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    act(() => result.current.openDeparture());
    expect(listOpenInstitutionalUsages).toHaveBeenCalledTimes(2);

    await act(async () => {
      await Promise.all([
        result.current.saveDeparture(departure),
        result.current.saveDeparture(departure),
      ]);
    });

    expect(registerInstitutionalDeparture).toHaveBeenCalledOnce();
    expect(listOpenInstitutionalUsages).toHaveBeenCalledTimes(3);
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

  it.each(["departure", "return"] as const)(
    "preserves the form and field feedback after a rejected %s",
    async (operation) => {
      vi.mocked(describeApiError).mockReturnValue({
        kind: "validation",
        message: "Quilometragem inválida.",
        status: 400,
      });
      const field =
        operation === "departure" ? "departureMileage" : "returnMileage";
      vi.mocked(getApiValidationErrors).mockReturnValue({
        [field]: "Quilometragem inválida.",
      });
      const mutation =
        operation === "departure"
          ? registerInstitutionalDeparture
          : registerInstitutionalReturn;
      vi.mocked(mutation).mockRejectedValueOnce(
        new Error("controlled validation failure"),
      );
      const { result } = renderHook(() =>
        useInstitutionalUsageOperations(true),
      );
      await waitFor(() => expect(result.current.status).toBe("ready"));

      if (operation === "departure") {
        act(() => result.current.openDeparture());
        await act(async () => result.current.saveDeparture(departure));
        expect(result.current.departureOpen).toBe(true);
        expect(result.current.formError).toMatch(/campos destacados/);
        act(() => result.current.closeDeparture());
        expect(result.current.departureOpen).toBe(false);
      } else {
        act(() =>
          result.current.openReturn({ ...usage, vehicleIdentification: null }),
        );
        await act(async () =>
          result.current.saveReturn({ returnMileage: 299 }),
        );
        expect(result.current.returningUsage?.id).toBe(usage.id);
        expect(result.current.formError).toMatch(/quilometragem destacada/);
        expect(confirm).toHaveBeenCalledWith(
          expect.objectContaining({
            description: expect.stringContaining("saída do veículo"),
          }),
        );
        act(() => result.current.closeReturn());
        expect(result.current.returningUsage).toBeNull();
      }
      expect(result.current.serverErrors).toEqual({
        [field]: "Quilometragem inválida.",
      });
      expect(mutation).toHaveBeenCalledOnce();
      // Once more when the departure form opens, and when a return is refused:
      // an approved correction may have changed the departure mileage.
      expect(listOpenInstitutionalUsages).toHaveBeenCalledTimes(2);
    },
  );

  it("keeps all operation controls locked while a submitted return is pending", async () => {
    let resolveReturn!: (result: InstitutionalVehicleUsage) => void;
    vi.mocked(registerInstitutionalReturn).mockReturnValueOnce(
      new Promise((resolve) => {
        resolveReturn = resolve;
      }),
    );
    const { result } = renderHook(() => useInstitutionalUsageOperations(true));
    await waitFor(() => expect(result.current.status).toBe("ready"));

    await act(async () => {
      await result.current.saveDeparture(departure);
      await result.current.saveReturn({ returnMileage: 320 });
    });
    expect(confirm).not.toHaveBeenCalled();
    expect(registerInstitutionalDeparture).not.toHaveBeenCalled();

    act(() => result.current.openReturn({ ...usage, plate: "DEM1A23" }));
    let pending!: Promise<void>;
    await act(async () => {
      pending = result.current.saveReturn({ returnMileage: 320 });
    });
    expect(result.current.pendingAction).toBe("return-3");
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        description: expect.stringContaining("DEM1A23"),
      }),
    );
    act(() => {
      result.current.closeReturn();
      result.current.openReturn({ ...usage, id: 90 });
      result.current.openDeparture();
      result.current.closeDeparture();
    });
    expect(result.current.returningUsage?.id).toBe(usage.id);
    expect(result.current.departureOpen).toBe(false);
    await act(async () => {
      resolveReturn(usage);
      await pending;
    });
    expect(result.current.returningUsage).toBeNull();
    expect(registerInstitutionalReturn).toHaveBeenCalledExactlyOnceWith(3, {
      returnMileage: 320,
    });
  });

  it.each(["initial success", "initial failure", "retry failure"] as const)(
    "ignores a stale %s after a newer response lists available vehicles",
    async (outcome) => {
      let resolveOld!: (items: InstitutionalVehicleUsage[]) => void;
      let rejectOld!: (error: unknown) => void;
      const old = new Promise<InstitutionalVehicleUsage[]>(
        (resolve, reject) => {
          resolveOld = resolve;
          rejectOld = reject;
        },
      );
      if (outcome !== "retry failure")
        vi.mocked(listOpenInstitutionalUsages).mockReturnValueOnce(old);
      const { result } = renderHook(() =>
        useInstitutionalUsageOperations(true),
      );
      let retry: Promise<boolean> | undefined;
      if (outcome === "retry failure") {
        await waitFor(() => expect(result.current.status).toBe("ready"));
        vi.mocked(listOpenInstitutionalUsages).mockReturnValueOnce(old);
        act(() => {
          retry = result.current.load();
        });
      }
      const newer = [{ ...usage, id: 12 }];
      vi.mocked(listOpenInstitutionalUsages).mockResolvedValueOnce(newer);
      await act(async () => result.current.load());
      await act(async () => {
        if (outcome === "initial success") resolveOld([usage]);
        else rejectOld(new Error("obsolete query"));
        await retry;
      });
      expect(result.current).toMatchObject({
        errorMessage: null,
        status: "ready",
        usages: newer,
      });
    },
  );

  it("does not repeat a saved return after the refresh is denied", async () => {
    const { result } = renderHook(() => useInstitutionalUsageOperations(true));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    act(() => result.current.openReturn(usage));
    vi.mocked(listOpenInstitutionalUsages).mockRejectedValueOnce(
      new Error("controlled denial"),
    );
    vi.mocked(describeApiError).mockReturnValue({
      kind: "access-denied",
      message: "Acesso negado.",
      status: 403,
    });

    await act(async () => result.current.saveReturn({ returnMileage: 320 }));
    expect(result.current).toMatchObject({
      errorMessage: "Acesso negado.",
      notice: null,
      returningUsage: null,
      status: "denied",
      usages: [],
    });
    await act(async () => result.current.load());
    expect(registerInstitutionalReturn).toHaveBeenCalledOnce();
    expect(result.current.status).toBe("ready");
  });

  it.each([
    ["the same trip", [usage], null, /FROTA-DEMO com Condutor fictício está/],
    [
      "another trip of the vehicle",
      [{ ...usage, driverId: 9, driverName: "Outra pessoa fictícia" }],
      /outra saída em aberto: FROTA-DEMO com Outra pessoa fictícia/,
      null,
    ],
    ["no trip", [], /não consta em “Veículos em uso”/, null],
    ["no answer", null, /não foi possível conferir/, null],
  ] as const)(
    "after a departure without an answer, finds %s and tells it",
    async (_, open, formError, notice) => {
      const onMovement = vi.fn();
      vi.mocked(listOpenInstitutionalUsages).mockResolvedValue([]);
      vi.mocked(registerInstitutionalDeparture).mockRejectedValue(
        new Error("network"),
      );
      const { result } = renderHook(() =>
        useInstitutionalUsageOperations(true, onMovement),
      );
      await waitFor(() => expect(result.current.status).toBe("ready"));
      await act(async () => result.current.openDeparture());
      if (open)
        vi.mocked(listOpenInstitutionalUsages).mockResolvedValue([...open]);
      else
        vi.mocked(listOpenInstitutionalUsages).mockRejectedValue(
          new Error("network"),
        );

      await act(async () => result.current.saveDeparture(departure));

      expect(result.current.departureOpen).toBe(notice === null);
      expect(result.current.formError ?? "").toMatch(formError ?? /^$/);
      expect(result.current.notice ?? "").toMatch(notice ?? /^$/);
      expect(onMovement).toHaveBeenCalledTimes(notice ? 1 : 0);
      expect(registerInstitutionalDeparture).toHaveBeenCalledOnce();
    },
  );

  it.each([
    ["a lost answer", undefined, "closed", /já está registrado, por você ou/],
    ["a lost answer", undefined, "unreadable", /não foi possível conferir/],
    ["a server failure", 502, "open", /continua em aberto/],
    ["a conflict", 409, "closed", /já está registrado, por você ou/],
    ["a conflict", 409, "unreadable", /^Mensagem fictícia\.$/],
  ] as const)(
    "after %s (%s) to a return, with the trip %s, tells only what was found",
    async (_, status, trip, message) => {
      vi.mocked(registerInstitutionalReturn).mockRejectedValue(
        new Error("fixture"),
      );
      vi.mocked(describeApiError).mockReturnValue({
        kind: status === 409 ? "conflict" : "unexpected",
        message: "Mensagem fictícia.",
        status,
      });
      const { result } = renderHook(() =>
        useInstitutionalUsageOperations(true),
      );
      await waitFor(() => expect(result.current.status).toBe("ready"));
      act(() => result.current.openReturn(usage));
      if (trip === "closed")
        vi.mocked(listOpenInstitutionalUsages).mockResolvedValue([]);
      if (trip === "unreadable")
        vi.mocked(listOpenInstitutionalUsages).mockRejectedValue(
          new Error("fixture"),
        );

      await act(async () => result.current.saveReturn({ returnMileage: 320 }));

      const closed = trip === "closed";
      expect(result.current.returningUsage).toEqual(closed ? null : usage);
      expect(result.current.usages).toEqual(closed ? [] : [usage]);
      expect(closed ? result.current.notice : result.current.formError).toMatch(
        message,
      );
      expect(
        closed ? result.current.formError : result.current.notice,
      ).toBeNull();
      expect(registerInstitutionalReturn).toHaveBeenCalledOnce();
    },
  );
});
