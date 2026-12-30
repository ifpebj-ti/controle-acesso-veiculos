import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useConfirmation } from "../../../components/ui/confirmationContext";
import { startSessionEpoch } from "../../../services/sessionEpoch";
import { checkTimeoutMs } from "../../../services/writeOutcome";
import {
  cancelEventAuthorization,
  createEventAuthorization,
  searchEventAuthorizations,
  updateEventAuthorization,
} from "../services/eventAuthorizationsService";
import type {
  EventAuthorization,
  EventAuthorizationInput,
  EventAuthorizationPage,
} from "../types";
import { useEventAuthorizations } from "./useEventAuthorizations";

vi.mock("../../../components/ui/confirmationContext", () => ({
  useConfirmation: vi.fn(),
}));
vi.mock("../services/eventAuthorizationsService", () => ({
  cancelEventAuthorization: vi.fn(),
  createEventAuthorization: vi.fn(),
  searchEventAuthorizations: vi.fn(),
  updateEventAuthorization: vi.fn(),
}));

const input: EventAuthorizationInput = {
  area: "Pátio fictício",
  endsAtUtc: "2026-12-10T18:00:00.000Z",
  name: "Feira fictícia",
  notes: null,
  overnightAllowed: false,
  parkingLocation: "Interno",
  responsible: "Equipe fictícia",
  responsibleEmail: "eventos@example.test",
  responsiblePhone: null,
  startsAtUtc: "2026-12-10T13:00:00.000Z",
  vehicleRules: [{ plate: null, quantity: 1, vehicleType: "AUTOMÓVEL" }],
};
const event: EventAuthorization = {
  ...input,
  active: true,
  createdAtUtc: "2026-12-09T13:00:00.000Z",
  createdById: 1,
  id: 7,
  responsibleContact: "eventos@example.test",
  updatedAtUtc: null,
  updatedById: null,
  vehicleRules: [
    {
      ...input.vehicleRules[0],
      presentQuantity: 0,
      id: 1,
      remainingQuantity: 1,
      totalEntries: 0,
    },
  ],
};
const page: EventAuthorizationPage = {
  items: [event],
  page: 1,
  pageSize: 10,
  totalCount: 1,
  totalPages: 1,
};

function errorFrom(status: number) {
  return { isAxiosError: true, response: { data: {}, status } };
}

function apiConflict(errors: Record<string, string[]>) {
  return {
    isAxiosError: true,
    response: { data: { errors, message: "Conflito." }, status: 409 },
  };
}

function pendingPage() {
  let resolve!: (value: EventAuthorizationPage) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<EventAuthorizationPage>((accept, decline) => {
    resolve = accept;
    reject = decline;
  });
  return { promise, resolve, reject };
}

async function setup() {
  const view = renderHook(useEventAuthorizations);
  await act(async () => {});
  expect(view.result.current.status).toBe("ready");
  return view;
}

describe("useEventAuthorizations outcomes", () => {
  const confirm = vi.fn();

  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(useConfirmation).mockReturnValue(confirm);
    confirm.mockResolvedValue(true);
    vi.mocked(searchEventAuthorizations).mockResolvedValue(page);
    vi.mocked(createEventAuthorization).mockResolvedValue(event);
    vi.mocked(updateEventAuthorization).mockResolvedValue(event);
    vi.mocked(cancelEventAuthorization).mockResolvedValue(undefined);
  });

  it("distinguishes an initial denial from an empty result and allows a query retry", async () => {
    vi.mocked(searchEventAuthorizations).mockRejectedValueOnce(errorFrom(403));
    const { result } = renderHook(useEventAuthorizations);

    await act(async () => {});
    expect(result.current).toMatchObject({ page: null, status: "denied" });
    expect(result.current.errorMessage).toMatch(/permissão/i);

    await act(async () => result.current.retry());
    expect(result.current).toMatchObject({
      errorMessage: null,
      page,
      status: "ready",
    });
    expect(searchEventAuthorizations).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["initial", "success"],
    ["initial", "failure"],
    ["pagination", "success"],
    ["pagination", "failure"],
  ] as const)(
    "ignores stale %s query %s after a newer query finishes",
    async (phase, outcome) => {
      const old = pendingPage();
      if (phase === "initial")
        vi.mocked(searchEventAuthorizations).mockReturnValueOnce(old.promise);
      const { result } = renderHook(useEventAuthorizations);
      if (phase === "pagination") {
        await act(async () => {});
        vi.mocked(searchEventAuthorizations).mockReturnValueOnce(old.promise);
        act(() => result.current.goToPage(2));
      }
      const newPage = { ...page, items: [], totalCount: 0, totalPages: 0 };
      vi.mocked(searchEventAuthorizations).mockResolvedValueOnce(newPage);
      await act(async () => result.current.retry());
      await act(async () => {
        if (outcome === "success") old.resolve(page);
        else old.reject(errorFrom(403));
      });
      expect(result.current).toMatchObject({
        errorMessage: null,
        page: newPage,
        status: "ready",
      });
    },
  );

  it("blocks duplicate or competing actions while a save is pending", async () => {
    const { result } = await setup();
    const update = pendingPage();
    vi.mocked(updateEventAuthorization).mockReturnValue(
      update.promise.then((saved) => saved.items[0]),
    );

    await act(async () => result.current.saveEvent(input));
    expect(createEventAuthorization).not.toHaveBeenCalled();
    act(() => result.current.openForm(event));

    let saving: Promise<void>;
    act(() => {
      saving = result.current.saveEvent(input);
    });
    expect(result.current.pendingAction).toBe("update-7");

    await act(async () => {
      result.current.closeForm();
      result.current.openForm();
      await result.current.saveEvent(input);
      await result.current.cancelAuthorization(event);
    });
    expect(result.current).toMatchObject({
      formOpen: true,
      selectedEvent: event,
    });
    expect(updateEventAuthorization).toHaveBeenCalledOnce();
    expect(createEventAuthorization).not.toHaveBeenCalled();
    expect(cancelEventAuthorization).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();

    await act(async () => {
      update.resolve(page);
      await saving;
    });
    expect(result.current).toMatchObject({
      formOpen: false,
      pendingAction: null,
      selectedEvent: null,
    });
  });

  it("reports a saved edit and retries only the query when its refresh fails", async () => {
    const { result } = await setup();
    act(() => result.current.openForm(event));
    vi.mocked(searchEventAuthorizations).mockRejectedValueOnce(errorFrom(503));

    await act(async () => result.current.saveEvent(input));
    expect(result.current).toMatchObject({
      formOpen: false,
      notice: null,
      status: "error",
    });
    expect(result.current.errorMessage).toMatch(
      /atualizada.*não repita a alteração/i,
    );

    await act(async () => result.current.retry());
    expect(result.current).toMatchObject({
      errorMessage: null,
      status: "ready",
    });
    expect(updateEventAuthorization).toHaveBeenCalledExactlyOnceWith(
      event.id,
      input,
    );
    expect(searchEventAuthorizations).toHaveBeenCalledTimes(3);
  });

  it("clears results when refreshed permissions deny a query", async () => {
    const { result } = await setup();
    vi.mocked(searchEventAuthorizations).mockRejectedValueOnce(errorFrom(403));
    await act(async () => result.current.retry());

    expect(result.current).toMatchObject({ page: null, status: "denied" });
    expect(result.current.errorMessage).toMatch(/permissão/i);
  });

  it("keeps the edit unsaved when the API denies the mutation", async () => {
    const { result } = await setup();
    act(() => result.current.openForm(event));
    vi.mocked(updateEventAuthorization).mockRejectedValueOnce(errorFrom(403));

    await act(async () => result.current.saveEvent(input));
    expect(result.current).toMatchObject({
      formOpen: true,
      notice: null,
      pendingAction: null,
      status: "denied",
    });
    expect(result.current.errorMessage).toMatch(/permissão/i);
    expect(searchEventAuthorizations).toHaveBeenCalledOnce();

    act(() => result.current.closeForm());
    expect(result.current).toMatchObject({
      formOpen: false,
      selectedEvent: null,
    });
  });

  it("keeps an outdated edit open until the person asks for the current version", async () => {
    const { result } = await setup();
    act(() => result.current.openForm(event));
    vi.mocked(updateEventAuthorization).mockRejectedValueOnce(
      apiConflict({ version: ["Outra pessoa alterou este evento."] }),
    );
    await act(async () => result.current.saveEvent(input));
    expect(result.current).toMatchObject({
      formError: "Outra pessoa alterou este evento.",
      formOpen: true,
      formRevision: 0,
      selectedEvent: event,
    });
    expect(searchEventAuthorizations).toHaveBeenCalledOnce();

    const current = { ...event, updatedAtUtc: "2026-12-09T14:00:00.123456Z" };
    vi.mocked(searchEventAuthorizations)
      .mockResolvedValueOnce({ ...page, items: [], totalPages: 2 })
      .mockResolvedValueOnce({ ...page, items: [current], totalPages: 2 });
    await act(async () => result.current.reloadSelectedEvent());

    expect(searchEventAuthorizations).toHaveBeenNthCalledWith(
      3,
      expect.objectContaining({ active: "all", name: "", page: 2 }),
    );
    expect(result.current).toMatchObject({
      formError: null,
      formRevision: 1,
      pendingAction: null,
      selectedEvent: current,
      serverErrors: {},
    });
  });

  it.each([
    ["missing", "Não foi possível localizar a versão atual."],
    ["failure", "Não foi possível conectar"],
    ["cancelled", "Esta autorização foi cancelada"],
  ] as const)(
    "explains a reload that ends with %s",
    async (outcome, message) => {
      const { result } = await setup();
      await act(async () => result.current.reloadSelectedEvent());
      expect(searchEventAuthorizations).toHaveBeenCalledOnce();
      act(() => result.current.openForm(event));
      if (outcome === "failure")
        vi.mocked(searchEventAuthorizations).mockRejectedValueOnce({
          code: "ERR_NETWORK",
          isAxiosError: true,
        });
      else
        vi.mocked(searchEventAuthorizations).mockResolvedValueOnce({
          ...page,
          items: outcome === "missing" ? [] : [{ ...event, active: false }],
        });
      await act(async () => result.current.reloadSelectedEvent());
      expect(result.current.formError).toContain(message);
      expect(result.current).toMatchObject({
        formOpen: true,
        pendingAction: null,
      });
    },
  );

  it("does not change the event when the user declines cancellation", async () => {
    const { result } = await setup();
    confirm.mockResolvedValueOnce(false);
    await act(async () => result.current.cancelAuthorization(event));

    expect(confirm).toHaveBeenCalledOnce();
    expect(cancelEventAuthorization).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({
      notice: null,
      page,
      pendingAction: null,
      status: "ready",
    });
  });

  it.each([
    [403, "denied", 1],
    // The second search finds out whether the cancellation happened.
    [503, "ready", 2],
  ] as const)(
    "reports an unsuccessful cancellation with HTTP %s without repeating it",
    async (code, status, searches) => {
      const { result } = await setup();
      vi.mocked(cancelEventAuthorization).mockRejectedValueOnce(
        errorFrom(code),
      );
      await act(async () => result.current.cancelAuthorization(event));

      expect(result.current).toMatchObject({
        notice: null,
        pendingAction: null,
        status,
      });
      expect(result.current.errorMessage).not.toBeNull();
      expect(cancelEventAuthorization).toHaveBeenCalledExactlyOnceWith(
        event.id,
      );
      expect(searchEventAuthorizations).toHaveBeenCalledTimes(searches);
    },
  );

  const changedEvent = { ...event, updatedAtUtc: "2026-12-09T14:00:00.000Z" };
  const absent = { ...page, items: [], totalCount: 0 };
  const unknown = errorFrom(503);

  it.each([
    ["created", null, page, "já está cadastrada", false],
    [
      "absent",
      null,
      absent,
      "ainda não consta no sistema, mas pode demorar",
      true,
    ],
    ["unknown", null, unknown, "não foi possível conferir", true],
    [
      "edited",
      event,
      { ...page, items: [changedEvent] },
      "estão salvas",
      false,
    ],
    ["not edited", event, page, "não foi salva", true],
    [
      "edited by others",
      event,
      { ...page, items: [{ ...changedEvent, area: "Outra área" }] },
      "Carregue a versão atual",
      true,
    ],
    ["unknown edition", event, unknown, "não foi possível conferir", true],
  ])(
    "consults once instead of sending again (%s)",
    async (_case, opened, answer, message, formOpen) => {
      const { result } = await setup();
      const write = opened
        ? updateEventAuthorization
        : createEventAuthorization;
      vi.mocked(write).mockRejectedValueOnce(errorFrom(504));
      if ("items" in answer)
        vi.mocked(searchEventAuthorizations).mockResolvedValue(answer);
      else vi.mocked(searchEventAuthorizations).mockRejectedValue(answer);
      act(() => result.current.openForm(opened));
      await act(async () => result.current.saveEvent(input));

      expect(write).toHaveBeenCalledOnce();
      expect(result.current).toMatchObject({ formOpen, pendingAction: null });
      expect(
        formOpen ? result.current.formError : result.current.notice,
      ).toContain(message);
    },
  );

  const sentBodies = () =>
    vi.mocked(createEventAuthorization).mock.calls.map(([body]) => body);

  it("creates the same event again with the same key, and another one with a new key", async () => {
    const { result } = await setup();
    vi.mocked(createEventAuthorization).mockRejectedValueOnce(errorFrom(504));
    vi.mocked(searchEventAuthorizations).mockResolvedValue(absent);
    act(() => result.current.openForm());
    await act(async () => result.current.saveEvent(input));
    expect(result.current.formError).toContain(
      "Crie de novo para confirmar: não haverá duas.",
    );
    await act(async () => result.current.saveEvent(input));
    expect(result.current).toMatchObject({
      formOpen: false,
      notice: "Autorização criada com sucesso.",
    });
    act(() => result.current.openForm());
    await act(async () => result.current.saveEvent(input));

    const [first, second, third] = sentBodies();
    expect(first).toEqual({ ...input, requestKey: expect.any(String) });
    expect(second).toEqual(first);
    expect(third.requestKey).not.toBe(first.requestKey);
  });

  it("does not announce as created an event that was cancelled meanwhile", async () => {
    const { result } = await setup();
    vi.mocked(createEventAuthorization).mockResolvedValueOnce({
      ...event,
      active: false,
    });
    act(() => result.current.openForm());
    await act(async () => result.current.saveEvent(input));
    expect(result.current).toMatchObject({
      formOpen: true,
      notice: null,
      pendingAction: null,
    });
    expect(result.current.formError).toContain(
      "já tinha sido criada e depois foi cancelada. Nada novo foi criado.",
    );
    expect(result.current.serverErrors).toHaveProperty("event");
    // The initial list and the one that shows the change.
    expect(searchEventAuthorizations).toHaveBeenCalledTimes(2);

    await act(async () => result.current.saveEvent(input));
    const [first, second] = sentBodies();
    expect(second.requestKey).not.toBe(first.requestKey);
  });

  it("tells that the first values were saved when they changed meanwhile", async () => {
    const { result } = await setup();
    vi.mocked(createEventAuthorization)
      .mockRejectedValueOnce(errorFrom(504))
      .mockRejectedValueOnce({
        isAxiosError: true,
        response: {
          data: {
            code: "event_authorization_request_key_reused",
            errors: { requestKey: ["Texto do servidor."] },
          },
          status: 409,
        },
      });
    vi.mocked(searchEventAuthorizations).mockResolvedValue(absent);
    act(() => result.current.openForm());
    await act(async () => result.current.saveEvent(input));
    vi.mocked(searchEventAuthorizations).mockResolvedValue(page);
    await act(async () =>
      result.current.saveEvent({ ...input, area: "Outra área" }),
    );
    const [first, second] = sentBodies();
    expect(second).toMatchObject({
      area: "Outra área",
      requestKey: first.requestKey,
    });
    expect(result.current).toMatchObject({
      formOpen: true,
      notice: null,
      page,
    });
    expect(result.current.formError).toContain(
      "O envio anterior foi salvo, com os dados de antes da alteração. Procure a autorização na lista e edite.",
    );
    expect(result.current.serverErrors).toHaveProperty("event");
  });

  it("creates another event when the same data is typed after the first one was found", async () => {
    const { result } = await setup();
    vi.mocked(createEventAuthorization).mockRejectedValueOnce(errorFrom(504));
    act(() => result.current.openForm());
    await act(async () => result.current.saveEvent(input));
    expect(result.current.notice).toContain("já está cadastrada");
    act(() => result.current.openForm(event));
    await act(async () =>
      result.current.saveEvent({ ...input, area: "Outra área" }),
    );
    act(() => result.current.openForm());
    await act(async () => result.current.saveEvent(input));
    const [first, second] = sentBodies();
    expect(second.requestKey).not.toBe(first.requestKey);
  });

  it("does not announce as created an event that somebody else edited meanwhile", async () => {
    const { result } = await setup();
    vi.mocked(createEventAuthorization)
      .mockRejectedValueOnce(errorFrom(504))
      .mockResolvedValueOnce({
        ...event,
        area: "Outra área",
        existedBefore: true,
      });
    vi.mocked(searchEventAuthorizations).mockResolvedValue(absent);
    act(() => result.current.openForm());
    await act(async () => result.current.saveEvent(input));
    await act(async () => result.current.saveEvent(input));
    expect(result.current).toMatchObject({
      formOpen: true,
      notice: null,
      pendingAction: null,
    });
    expect(result.current.formError).toBe(
      "A autorização “Feira fictícia” já existia e foi alterada depois. Nada novo foi criado. Procure na lista e confira. Se este for outro evento, crie de novo.",
    );
    await act(async () => result.current.saveEvent(input));
    const [first, second, third] = sentBodies();
    expect(second.requestKey).toBe(first.requestKey);
    expect(third.requestKey).not.toBe(first.requestKey);
  });

  it("announces the repeated event that nobody edited", async () => {
    const { result } = await setup();
    vi.mocked(createEventAuthorization).mockResolvedValueOnce({
      ...event,
      existedBefore: true,
      name: "FEIRA fictícia",
    });
    act(() => result.current.openForm());
    await act(async () => result.current.saveEvent(input));
    expect(result.current.notice).toBe("Autorização criada com sucesso.");
  });

  it("uses another key for another event after the form is closed", async () => {
    const { result } = await setup();
    vi.mocked(createEventAuthorization).mockRejectedValueOnce(errorFrom(504));
    vi.mocked(searchEventAuthorizations).mockResolvedValue(absent);
    act(() => result.current.openForm());
    await act(async () => result.current.saveEvent(input));
    act(() => result.current.closeForm());
    act(() => result.current.openForm());
    await act(async () =>
      result.current.saveEvent({ ...input, name: "Outro evento fictício" }),
    );
    const [first, second] = sentBodies();
    expect(second.requestKey).not.toBe(first.requestKey);
  });

  it("sends no key when it edits", async () => {
    const { result } = await setup();
    act(() => result.current.openForm(event));
    await act(async () => result.current.saveEvent(input));
    expect(updateEventAuthorization).toHaveBeenCalledExactlyOnceWith(
      event.id,
      input,
    );
  });

  it("finds out that the cancellation without an answer happened", async () => {
    const { result } = await setup();
    vi.mocked(cancelEventAuthorization).mockRejectedValueOnce(errorFrom(504));
    vi.mocked(searchEventAuthorizations).mockResolvedValue({
      ...page,
      items: [{ ...event, active: false }],
    });
    await act(async () => result.current.cancelAuthorization(event));
    expect(result.current.notice).toContain("já está cancelada");
    expect(result.current.errorMessage).toBeNull();
    expect(cancelEventAuthorization).toHaveBeenCalledOnce();
  });

  /** Runs `action` and lets the limit pass before `late` is answered. */
  async function waitInVain(action: () => Promise<void>) {
    const late = pendingPage();
    vi.mocked(searchEventAuthorizations).mockReturnValueOnce(late.promise);
    vi.useFakeTimers();
    try {
      let done!: Promise<void>;
      act(() => {
        done = action();
      });
      await act(() => vi.advanceTimersByTimeAsync(checkTimeoutMs));
      await act(() => vi.runOnlyPendingTimersAsync());
      return { done, late };
    } finally {
      vi.useRealTimers();
    }
  }

  it("releases the buttons when the list after a saved edit never answers", async () => {
    const { result } = await setup();
    act(() => result.current.openForm(event));
    await waitInVain(() => result.current.saveEvent(input));
    expect(result.current).toMatchObject({
      pendingAction: null,
      status: "error",
    });
    expect(result.current.errorMessage).toContain("não repita a alteração");
  });

  it("releases the form when the current version never arrives", async () => {
    const { result } = await setup();
    act(() => result.current.openForm(event));
    await waitInVain(() => result.current.reloadSelectedEvent());
    expect(result.current).toMatchObject({
      formOpen: true,
      pendingAction: null,
    });
    expect(result.current.formError).toContain("Não foi possível conectar");
  });

  const firstOfMany = { ...absent, totalPages: 3 };

  it("asks for no other page after the limit of the consultation", async () => {
    const { result } = await setup();
    act(() => result.current.openForm());
    vi.mocked(createEventAuthorization).mockRejectedValueOnce(errorFrom(504));
    const { late } = await waitInVain(() => result.current.saveEvent(input));
    expect(result.current.formError).toContain("não foi possível conferir");
    await act(async () => late.resolve(firstOfMany));
    // The list of the page and the first page of the consultation.
    expect(searchEventAuthorizations).toHaveBeenCalledTimes(2);
  });

  it("asks for no other page in the session of who signed in meanwhile", async () => {
    const { result } = await setup();
    act(() => result.current.openForm());
    vi.mocked(createEventAuthorization).mockRejectedValueOnce(errorFrom(504));
    const first = pendingPage();
    vi.mocked(searchEventAuthorizations).mockReturnValueOnce(first.promise);
    let saving!: Promise<void>;
    await act(async () => {
      saving = result.current.saveEvent(input);
    });
    startSessionEpoch();
    await act(async () => {
      first.resolve(firstOfMany);
      await saving;
    });
    expect(searchEventAuthorizations).toHaveBeenCalledTimes(2);
  });

  it("finds an event that was moved to a far date", async () => {
    const { result } = await setup();
    const moved = {
      ...input,
      endsAtUtc: "2027-12-10T18:00:00.000Z",
      startsAtUtc: "2027-12-10T12:00:00.000Z",
    };
    vi.mocked(updateEventAuthorization).mockRejectedValueOnce(errorFrom(504));
    vi.mocked(searchEventAuthorizations).mockImplementation(
      async ({ fromUtc, toUtc }) =>
        fromUtc! < moved.startsAtUtc && moved.startsAtUtc < toUtc!
          ? {
              ...page,
              items: [
                { ...changedEvent, ...moved, vehicleRules: event.vehicleRules },
              ],
            }
          : absent,
    );
    act(() => result.current.openForm(event));
    await act(async () => result.current.saveEvent(moved));
    expect(result.current.formOpen).toBe(false);
    expect(result.current.notice).toContain("estão salvas");
  });
});
