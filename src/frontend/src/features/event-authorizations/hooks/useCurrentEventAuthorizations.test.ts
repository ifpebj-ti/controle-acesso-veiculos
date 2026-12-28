import { act, renderHook, waitFor } from "@testing-library/react";
import { AxiosError } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  EventAuthorizationsContractError,
  searchEventAuthorizations,
} from "../services/eventAuthorizationsService";
import type { EventAuthorization, EventAuthorizationPage } from "../types";
import { useCurrentEventAuthorizations } from "./useCurrentEventAuthorizations";

vi.mock("../services/eventAuthorizationsService", async () => {
  const actual = await vi.importActual<
    typeof import("../services/eventAuthorizationsService")
  >("../services/eventAuthorizationsService");
  return { ...actual, searchEventAuthorizations: vi.fn() };
});

const currentEvent: EventAuthorization = {
  active: true,
  area: "Pátio Fictício",
  createdAtUtc: "2026-01-01T12:00:00Z",
  createdById: 1,
  endsAtUtc: "2100-01-01T00:00:00Z",
  id: 7,
  name: "Evento Atual Fictício",
  notes: null,
  overnightAllowed: false,
  parkingLocation: "ADefinir",
  responsible: "Setor Fictício",
  responsibleContact: null,
  responsibleEmail: null,
  responsiblePhone: null,
  startsAtUtc: "2020-01-01T00:00:00Z",
  updatedAtUtc: null,
  updatedById: null,
  vehicleRules: [
    {
      presentQuantity: 0,
      id: 9,
      plate: "EVT1A23",
      quantity: 1,
      remainingQuantity: 1,
      totalEntries: 0,
      vehicleType: "AUTOMÓVEL",
    },
  ],
};

function page(items: EventAuthorization[]): EventAuthorizationPage {
  return {
    items,
    page: 1,
    pageSize: 100,
    totalCount: items.length,
    totalPages: items.length > 0 ? 1 : 0,
  };
}

describe("useCurrentEventAuthorizations", () => {
  beforeEach(() => vi.clearAllMocks());

  it("loads active authorizations that are effective at request time", async () => {
    vi.mocked(searchEventAuthorizations).mockResolvedValue(
      page([
        currentEvent,
        { ...currentEvent, active: false, id: 8, name: "Evento Cancelado" },
        {
          ...currentEvent,
          endsAtUtc: "2021-01-01T00:00:00Z",
          id: 9,
          name: "Evento Encerrado",
        },
      ]),
    );

    const { result } = renderHook(() => useCurrentEventAuthorizations(true));

    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.events).toEqual([currentEvent]);
    expect(searchEventAuthorizations).toHaveBeenCalledWith(
      expect.objectContaining({ active: "true", page: 1, pageSize: 100 }),
    );
    const filters = vi.mocked(searchEventAuthorizations).mock.calls[0][0];
    expect(Date.parse(filters.fromUtc)).toBeLessThan(Date.parse(filters.toUtc));
  });

  it("loads every page of current authorizations", async () => {
    vi.mocked(searchEventAuthorizations)
      .mockResolvedValueOnce({
        ...page([currentEvent]),
        totalCount: 2,
        totalPages: 2,
      })
      .mockResolvedValueOnce(
        page([{ ...currentEvent, id: 8, name: "Segundo Evento Fictício" }]),
      );

    const { result } = renderHook(() => useCurrentEventAuthorizations(true));

    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.events).toHaveLength(2);
    expect(searchEventAuthorizations).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ page: 2, pageSize: 100 }),
    );
  });

  it("does not query before the progressive section is opened", () => {
    const { result } = renderHook(() => useCurrentEventAuthorizations(false));

    expect(result.current.status).toBe("idle");
    expect(searchEventAuthorizations).not.toHaveBeenCalled();
  });

  it("distinguishes an empty response and retries only the query", async () => {
    vi.mocked(searchEventAuthorizations)
      .mockResolvedValueOnce(page([]))
      .mockResolvedValueOnce(page([currentEvent]));
    const { result } = renderHook(() => useCurrentEventAuthorizations(true));

    await waitFor(() => expect(result.current.status).toBe("empty"));
    await act(async () => result.current.retry());
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(searchEventAuthorizations).toHaveBeenCalledTimes(2);
  });

  it("keeps network and access-denied failures distinct without automatic retry", async () => {
    vi.mocked(searchEventAuthorizations).mockRejectedValueOnce(
      new AxiosError("network", "ERR_NETWORK"),
    );
    const network = renderHook(() => useCurrentEventAuthorizations(true));
    await waitFor(() => expect(network.result.current.status).toBe("error"));
    expect(searchEventAuthorizations).toHaveBeenCalledTimes(1);
    network.unmount();

    vi.mocked(searchEventAuthorizations).mockRejectedValueOnce({
      isAxiosError: true,
      response: { data: {}, status: 403 },
    });
    const denied = renderHook(() => useCurrentEventAuthorizations(true));
    await waitFor(() => expect(denied.result.current.status).toBe("denied"));
    expect(searchEventAuthorizations).toHaveBeenCalledTimes(2);
  });

  it("identifies a response contract failure", async () => {
    vi.mocked(searchEventAuthorizations).mockRejectedValue(
      new EventAuthorizationsContractError(),
    );
    const { result } = renderHook(() => useCurrentEventAuthorizations(true));

    await waitFor(() => expect(result.current.status).toBe("contract-error"));
    expect(result.current.errorMessage).toMatch(/resposta das autorizações/i);
  });

  it.each(["first", "next", "failed"] as const)(
    "keeps current authorizations when a superseded %s page completes",
    async (outcome) => {
      let resolve!: (value: EventAuthorizationPage) => void;
      let reject!: (reason: unknown) => void;
      const obsolete = new Promise<EventAuthorizationPage>(
        (accept, decline) => {
          resolve = accept;
          reject = decline;
        },
      );
      if (outcome === "next") {
        vi.mocked(searchEventAuthorizations).mockResolvedValueOnce({
          ...page([currentEvent]),
          totalPages: 2,
        });
      }
      const latest = { ...currentEvent, id: 81, name: "Evento mais recente" };
      vi.mocked(searchEventAuthorizations)
        .mockReturnValueOnce(obsolete)
        .mockResolvedValueOnce(page([latest]));
      const { result } = renderHook(() => useCurrentEventAuthorizations(true));
      await act(async () => {});
      expect(searchEventAuthorizations).toHaveBeenCalledTimes(
        outcome === "next" ? 2 : 1,
      );

      await act(async () => result.current.retry());
      await act(async () => {
        if (outcome === "failed")
          reject(new AxiosError("network", "ERR_NETWORK"));
        else resolve(page([currentEvent]));
      });

      expect(result.current).toMatchObject({
        errorMessage: null,
        events: [latest],
        status: "ready",
      });
    },
  );

  it("does not start a query if the section unmounts before its scheduled read", async () => {
    const { unmount } = renderHook(() => useCurrentEventAuthorizations(true));
    unmount();

    await act(async () => {});
    expect(searchEventAuthorizations).not.toHaveBeenCalled();
  });

  it("reads again each time the section is opened, with the list in place", async () => {
    let answer!: (value: EventAuthorizationPage) => void;
    const full = {
      ...currentEvent,
      vehicleRules: [{ ...currentEvent.vehicleRules[0], remainingQuantity: 0 }],
    };
    vi.mocked(searchEventAuthorizations)
      .mockResolvedValueOnce(page([currentEvent]))
      .mockReturnValueOnce(
        new Promise((resolve) => {
          answer = resolve;
        }),
      );
    const { rerender, result } = renderHook(useCurrentEventAuthorizations, {
      initialProps: true,
    });
    await waitFor(() => expect(result.current.status).toBe("ready"));

    rerender(false);
    rerender(true);
    await waitFor(() => expect(result.current.isRefreshing).toBe(true));
    expect(result.current).toMatchObject({
      events: [currentEvent],
      status: "ready",
    });
    await act(async () => answer(page([full])));
    expect(result.current.events).toEqual([full]);
    expect(result.current.isRefreshing).toBe(false);
    expect(searchEventAuthorizations).toHaveBeenCalledTimes(2);
  });

  it("keeps the last list and says so when it cannot be read again", async () => {
    vi.mocked(searchEventAuthorizations)
      .mockResolvedValueOnce(page([currentEvent]))
      .mockRejectedValueOnce(new AxiosError("network", "ERR_NETWORK"));
    const { result } = renderHook(() => useCurrentEventAuthorizations(true));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    await act(async () => result.current.retry());
    expect(result.current).toMatchObject({
      errorMessage: "Não foi possível atualizar as vagas.",
      events: [currentEvent],
      isRefreshing: false,
      status: "ready",
    });
  });
});
