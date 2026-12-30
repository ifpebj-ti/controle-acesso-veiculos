import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCampusDriverRegistry } from "./useCampusDriverRegistry";
import {
  addCampusDriverVehicle,
  CampusDriversContractError,
  deactivateCampusDriver,
  registerCampusDriver,
  searchCampusDrivers,
} from "../services/campusDriversService";
vi.mock("../services/campusDriversService", async () => {
  const actual = await vi.importActual<
    typeof import("../services/campusDriversService")
  >("../services/campusDriversService");
  return {
    ...actual,
    addCampusDriverVehicle: vi.fn(),
    deactivateCampusDriver: vi.fn(),
    registerCampusDriver: vi.fn(),
    searchCampusDrivers: vi.fn(),
  };
});
const person = {
  personId: 1,
  vehicleId: 2,
  name: "Pessoa Fictícia",
  affiliation: "Aluno" as const,
  plate: "ABC1D23",
  vehicleType: "Automóvel",
  active: true,
  verifiedAtUtc: "2026-11-12T12:00:00Z",
};
const page = { items: [person], totalCount: 1, page: 1, pageSize: 25 };
const input = {
  name: person.name,
  affiliation: "Aluno" as const,
  birthDate: "2000-01-01",
  birthDateConfirmed: true,
  plate: person.plate,
  vehicleType: person.vehicleType,
  confirmPossibleDuplicate: false,
};
const rejection = (status: number, errors = {}) => ({
  isAxiosError: true,
  response: { status, data: { errors } },
});
const sentKeys = () =>
  vi.mocked(registerCampusDriver).mock.calls.map(([body]) => body.requestKey);
describe("useCampusDriverRegistry", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(searchCampusDrivers).mockResolvedValue(page);
    vi.mocked(registerCampusDriver).mockResolvedValue(person);
    vi.mocked(addCampusDriverVehicle).mockResolvedValue(person);
    vi.mocked(deactivateCampusDriver).mockResolvedValue();
  });
  it("offers the duplicate confirmation only after the specific 409 and requires a separate explicit attempt", async () => {
    vi.mocked(registerCampusDriver).mockRejectedValueOnce(
      rejection(409, { possibleDuplicate: ["Possível homônimo fictício."] }),
    );
    const { result } = renderHook(() => useCampusDriverRegistry("actor1"));
    expect(result.current.possibleDuplicate).toBe(false);
    await act(async () => {
      expect(await result.current.register(input)).toBe(false);
    });
    expect(result.current.possibleDuplicate).toBe(true);
    expect(registerCampusDriver).toHaveBeenCalledOnce();
    await act(async () => {
      expect(
        await result.current.register({
          ...input,
          confirmPossibleDuplicate: true,
        }),
      ).toBe(true);
    });
    expect(registerCampusDriver).toHaveBeenLastCalledWith({
      ...input,
      confirmPossibleDuplicate: true,
      requestKey: expect.any(String),
    });
    expect(registerCampusDriver).toHaveBeenCalledTimes(2);
    // The confirmation changes the content, and the first one was refused.
    const [refused, confirmed] = sentKeys();
    expect(confirmed).not.toBe(refused);
  });
  it.each(["vehicle", "registration"])(
    "does not present a homonym override for another conflict: %s",
    async (field) => {
      vi.mocked(registerCampusDriver).mockRejectedValueOnce(
        rejection(409, { [field]: ["Conflito controlado"] }),
      );
      const { result } = renderHook(() => useCampusDriverRegistry("actor1"));
      await act(async () => {
        await result.current.register(input);
      });
      expect(result.current.possibleDuplicate).toBe(false);
    },
  );
  it.each(["CanceledError", "AbortError", "network", "contract", "server"])(
    "blocks a second mutation after an uncertain %s and reconciles only by reading",
    async (kind) => {
      const error =
        kind === "contract"
          ? new CampusDriversContractError()
          : kind === "network"
            ? { isAxiosError: true, code: "ERR_NETWORK" }
            : kind === "server"
              ? rejection(503)
              : Object.assign(new Error("controlled cancellation"), {
                  name: kind,
                });
      vi.mocked(registerCampusDriver).mockRejectedValueOnce(error);
      // Finding the registration would end the doubt (#1137).
      vi.mocked(searchCampusDrivers).mockResolvedValue({
        ...page,
        items: [],
        totalCount: 0,
      });
      const { result } = renderHook(() => useCampusDriverRegistry("actor1"));
      await act(async () => {
        await result.current.register(input);
      });
      expect(result.current.uncertain).toBe(true);
      await act(async () => {
        await result.current.register(input);
      });
      expect(registerCampusDriver).toHaveBeenCalledOnce();
      vi.mocked(searchCampusDrivers).mockResolvedValue({
        ...page,
        items: [],
        totalCount: 0,
      });
      act(() => result.current.refresh());
      await waitFor(() => expect(result.current.status).toBe("ready"));
      expect(result.current.uncertain).toBe(true);
      await act(async () => {
        await result.current.register(input);
      });
      expect(registerCampusDriver).toHaveBeenCalledOnce();
    },
  );
  it.each([400, 401, 403, 404, 429])(
    "preserves the rejection semantics for HTTP %s without automatic resubmission",
    async (status) => {
      vi.mocked(registerCampusDriver).mockRejectedValueOnce(
        rejection(status, {
          birthDate: ["Idade mínima de 18 anos na data institucional."],
        }),
      );
      const { result } = renderHook(() => useCampusDriverRegistry("actor1"));
      await act(async () => {
        await result.current.register({ ...input, birthDate: "2009-01-01" });
      });
      expect(result.current.uncertain).toBe(false);
      expect(registerCampusDriver).toHaveBeenCalledOnce();
      expect(result.current.mutationError).toBeTruthy();
      if (status === 400)
        expect(result.current.fieldErrors.birthDate).toMatch(/18 anos/);
      if (status === 403) expect(result.current.status).toBe("denied");
    },
  );
  it("associates another vehicle to the existing person and deactivates through their own endpoints", async () => {
    const { result } = renderHook(() => useCampusDriverRegistry("actor1"));
    await act(async () => {
      await result.current.addVehicle(1, {
        plate: "DEF4G56",
        vehicleType: "Motocicleta",
      });
    });
    expect(addCampusDriverVehicle).toHaveBeenCalledWith(1, {
      plate: "DEF4G56",
      vehicleType: "Motocicleta",
    });
    expect(registerCampusDriver).not.toHaveBeenCalled();
    await act(async () => {
      await result.current.deactivate(1);
    });
    expect(deactivateCampusDriver).toHaveBeenCalledWith(1);
  });
  it("ignores stale reads and preserves applied query/page filters", async () => {
    let complete!: (value: typeof page) => void;
    vi.mocked(searchCampusDrivers).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    );
    const { result } = renderHook(() => useCampusDriverRegistry("actor1"));
    act(() => result.current.search("DEF", true));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    await act(async () => {
      complete({
        ...page,
        items: [{ ...person, name: "Stale fictitious person" }],
      });
    });
    expect(result.current.result?.items[0].name).toBe(person.name);
    expect(result.current.filters).toMatchObject({
      query: "DEF",
      includeInactive: true,
      page: 1,
    });
  });
  it("clamps a page after deactivation while keeping the applied search", async () => {
    vi.mocked(searchCampusDrivers).mockImplementation(async (filters) => ({
      ...page,
      page: filters.page,
      totalCount: filters.page === 1 ? 26 : 1,
    }));
    const { result } = renderHook(() => useCampusDriverRegistry("actor1"));
    act(() => result.current.search("ABC", true));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    act(() => result.current.goToPage(2));
    await waitFor(() => expect(result.current.filters.page).toBe(1));
    expect(result.current.filters).toMatchObject({
      query: "ABC",
      includeInactive: true,
    });
  });
  it("does not apply an old actor's late mutation response to the new actor", async () => {
    let complete!: (value: typeof person) => void;
    vi.mocked(registerCampusDriver).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    );
    const { result, rerender } = renderHook(
      ({ scope }) => useCampusDriverRegistry(scope),
      { initialProps: { scope: "actor1" } },
    );
    let attempt!: Promise<boolean>;
    act(() => {
      attempt = result.current.register(input);
    });
    rerender({ scope: "actor2" });
    await act(async () => {
      complete(person);
      await attempt;
    });
    expect(result.current.notice).toBeNull();
    expect(result.current.pending).toBe(false);
    expect(registerCampusDriver).toHaveBeenCalledOnce();
  });

  it.each([
    ["A placa já está cadastrada com o tipo Van.", "vehicleType"],
    ["Veículo indisponível ou institucional.", "plate"],
  ])("shows the vehicle refusal %s at the %s field", async (text, field) => {
    vi.mocked(addCampusDriverVehicle).mockRejectedValueOnce(
      rejection(409, { vehicle: [text] }),
    );
    const { result } = renderHook(() => useCampusDriverRegistry("actor1"));
    await act(async () => {
      await result.current.addVehicle(1, {
        plate: "DEF4G56",
        vehicleType: "Motocicleta",
      });
    });
    expect(result.current.fieldErrors).toEqual({ [field]: text });
    expect(result.current.mutationError).toBe(
      "Confira o campo destacado e tente novamente.",
    );
    expect(result.current.uncertain).toBe(false);
  });

  it.each(["addVehicle", "deactivate"] as const)(
    "ends the doubt when the consultation finds the result of %s",
    async (action) => {
      const { result } = renderHook(() => useCampusDriverRegistry("actor1"));
      await waitFor(() => expect(result.current.status).toBe("ready"));
      const lost = rejection(504);
      vi.mocked(addCampusDriverVehicle).mockRejectedValueOnce(lost);
      vi.mocked(deactivateCampusDriver).mockRejectedValueOnce(lost);
      vi.mocked(searchCampusDrivers).mockResolvedValue({
        ...page,
        items: [{ ...person, active: action !== "deactivate" }],
      });
      await act(async () => {
        const done = {
          addVehicle: () => result.current.addVehicle(1, input),
          deactivate: () => result.current.deactivate(1),
        }[action]();
        expect(await done).toBe(true);
      });
      expect(result.current.uncertain).toBe(false);
      expect(result.current.notice).toMatch(/já (?:consta|está)/);
    },
  );

  it("asks to compare a registered namesake and stays locked", async () => {
    const { result } = renderHook(() => useCampusDriverRegistry("actor1"));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    vi.mocked(registerCampusDriver).mockRejectedValueOnce(rejection(504));
    vi.mocked(searchCampusDrivers).mockResolvedValue({
      ...page,
      items: [person],
    });
    await act(async () => {
      expect(await result.current.register(input)).toBe(false);
    });
    expect(result.current.uncertain).toBe(true);
    expect(result.current.notice).toBeNull();
    expect(result.current.mutationError).toMatch(/se é a mesma pessoa/);
  });

  /** A registration without an answer that the consultation does not find. */
  async function loseAnswer(body = input) {
    const { result } = renderHook(() => useCampusDriverRegistry("actor1"));
    vi.mocked(registerCampusDriver).mockRejectedValueOnce(rejection(504));
    vi.mocked(searchCampusDrivers).mockResolvedValue({
      ...page,
      items: [],
      totalCount: 0,
    });
    await act(async () => {
      await result.current.register(body);
    });
    expect(result.current.mutationError).toBe(
      "Não foi possível confirmar se o pré-cadastro foi gravado. Tente de novo: nada será gravado duas vezes.",
    );
    return result;
  }

  it("repeats the confirmed registration with the same key and values, once", async () => {
    const result = await loseAnswer({
      ...input,
      confirmPossibleDuplicate: true,
    });
    await act(async () => {
      const retry = result.current.retryRegistration!;
      expect(await Promise.all([retry(), retry()])).toEqual([true, false]);
    });
    const [[first], [second]] = vi.mocked(registerCampusDriver).mock.calls;
    expect(second).toEqual(first);
    expect(registerCampusDriver).toHaveBeenCalledTimes(2);
    expect(result.current).toMatchObject({
      mutationError: null,
      retryRegistration: undefined,
      uncertain: false,
    });
    expect(result.current.notice).toMatch(/Condutor pré-cadastrado/);
  });

  it.each([429, 504])(
    "stays uncertain when the repeated registration ends with HTTP %s",
    async (status) => {
      const result = await loseAnswer();
      vi.mocked(registerCampusDriver).mockRejectedValueOnce(rejection(status));
      await act(async () => {
        await result.current.retryRegistration!();
      });
      expect(result.current.uncertain).toBe(true);
      await act(async () => {
        await result.current.retryRegistration!();
      });
      expect(new Set(sentKeys()).size).toBe(1);
      expect(registerCampusDriver).toHaveBeenCalledTimes(3);
    },
  );

  it("releases the form when the repeated registration is refused", async () => {
    const result = await loseAnswer();
    vi.mocked(registerCampusDriver).mockRejectedValueOnce(
      rejection(409, { possibleDuplicate: ["Possível homônimo fictício."] }),
    );
    await act(async () => {
      await result.current.retryRegistration!();
    });
    expect(result.current).toMatchObject({
      possibleDuplicate: true,
      retryRegistration: undefined,
      uncertain: false,
    });
  });

  it("does not announce as registered a person deactivated meanwhile", async () => {
    const result = await loseAnswer();
    vi.mocked(registerCampusDriver).mockResolvedValueOnce({
      ...person,
      active: false,
    });
    await act(async () => {
      expect(await result.current.retryRegistration!()).toBe(false);
    });
    expect(result.current.notice).toBeNull();
    expect(result.current.uncertain).toBe(false);
    expect(result.current.mutationError).toMatch(
      /já tinha sido gravado e depois foi desativado\. Nada novo foi gravado\. Antes de enviar de novo, confira por que ele foi desativado: esta tela não reativa .*vai apontar este cadastro anterior/,
    );
  });

  it("tells that the first values were saved when they changed meanwhile", async () => {
    const { result } = renderHook(() => useCampusDriverRegistry("actor1"));
    vi.mocked(registerCampusDriver).mockRejectedValueOnce({
      isAxiosError: true,
      response: {
        data: { code: "campus_driver_request_key_reused" },
        status: 409,
      },
    });
    await act(async () => {
      await result.current.register(input);
    });
    expect(result.current.uncertain).toBe(false);
    expect(result.current.mutationError).toMatch(
      /O envio anterior foi salvo, com os dados de antes da alteração.*vai apontar o cadastro anterior/,
    );
  });

  it("does not say that nothing was saved when the first values were", async () => {
    const result = await loseAnswer();
    vi.mocked(registerCampusDriver).mockRejectedValueOnce({
      isAxiosError: true,
      response: {
        data: {
          code: "campus_driver_request_key_reused",
          errors: { requestKey: ["Esta chave já foi usada."] },
        },
        status: 409,
      },
    });
    await act(async () => {
      await result.current.retryRegistration!();
    });
    expect(result.current.retryRefusal).toBeNull();
    expect(result.current.mutationError).toMatch(/^O envio anterior foi salvo/);
  });

  it("offers no new attempt for a write without a key", async () => {
    const { result } = renderHook(() => useCampusDriverRegistry("actor1"));
    vi.mocked(addCampusDriverVehicle).mockRejectedValueOnce(rejection(504));
    vi.mocked(searchCampusDrivers).mockResolvedValue({
      ...page,
      items: [],
      totalCount: 0,
    });
    await act(async () => {
      await result.current.addVehicle(1, input);
    });
    expect(result.current.uncertain).toBe(true);
    expect(result.current.retryRegistration).toBeUndefined();
  });
});
