import { beforeEach, describe, expect, it, vi } from "vitest";
import axios from "axios";

import { api } from "../../../services/api";
import {
  cancelEventAuthorization,
  createEventAuthorization,
  searchEventAuthorizations,
  updateEventAuthorization,
} from "./eventAuthorizationsService";

vi.mock("../../../services/api", () => ({
  api: { delete: vi.fn(), get: vi.fn(), post: vi.fn(), put: vi.fn() },
}));

const event = {
  active: true,
  area: "Pátio de Teste",
  createdAtUtc: "2030-05-01T12:00:00Z",
  createdById: 1,
  endsAtUtc: "2030-05-10T20:00:00Z",
  id: 7,
  name: "Evento Fictício",
  notes: null,
  overnightAllowed: false,
  parkingLocation: "Interno" as const,
  responsible: "Setor Fictício",
  responsibleContact: "eventos@example.test",
  responsibleEmail: "eventos@example.test",
  responsiblePhone: "+5581999990000",
  startsAtUtc: "2030-05-10T12:00:00Z",
  updatedAtUtc: null,
  updatedById: null,
  vehicleRules: [
    {
      presentQuantity: 1,
      id: 9,
      plate: null,
      quantity: 3,
      remainingQuantity: 2,
      totalEntries: 4,
      vehicleType: "AUTOMÓVEL",
    },
  ],
};

const input = {
  area: event.area,
  endsAtUtc: event.endsAtUtc,
  name: event.name,
  notes: null,
  overnightAllowed: false,
  parkingLocation: event.parkingLocation,
  responsible: event.responsible,
  responsibleEmail: event.responsibleEmail,
  requestKey: "0d6f2f7e-3f6c-4a52-8a57-2b1f6c9d7e10",
  responsiblePhone: event.responsiblePhone,
  startsAtUtc: event.startsAtUtc,
  vehicleRules: [{ plate: null, quantity: 3, vehicleType: "Automóvel" }],
};

describe("eventAuthorizationsService", () => {
  beforeEach(() => vi.clearAllMocks());

  it("uses the documented query and mutation endpoints", async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: {
        items: [event],
        page: 1,
        pageSize: 10,
        totalCount: 1,
        totalPages: 1,
      },
    });
    vi.mocked(api.post).mockResolvedValue({ data: event });
    vi.mocked(api.put).mockResolvedValue({ data: event });
    vi.mocked(api.delete).mockResolvedValue({ data: undefined });
    const filters = {
      active: "true" as const,
      fromUtc: "2030-05-01T00:00:00Z",
      name: " Evento ",
      page: 1,
      pageSize: 10,
      toUtc: "2030-06-01T00:00:00Z",
    };

    await searchEventAuthorizations(filters);
    await createEventAuthorization(input);
    await updateEventAuthorization(7, input);
    await cancelEventAuthorization(7);

    expect(api.get).toHaveBeenCalledWith("/event-authorizations", {
      params: {
        active: "true",
        fromUtc: filters.fromUtc,
        name: "Evento",
        page: 1,
        pageSize: 10,
        toUtc: filters.toUtc,
      },
    });
    expect(api.post).toHaveBeenCalledWith("/event-authorizations", input);
    expect(api.put).toHaveBeenCalledWith("/event-authorizations/7", input);
    expect(api.delete).toHaveBeenCalledWith("/event-authorizations/7");
  });

  it.each([
    [200, { existedBefore: true }],
    [201, {}],
  ])(
    "tells an event that already existed from a new one (HTTP %s)",
    async (status, extra) => {
      vi.mocked(api.post).mockResolvedValueOnce({ data: event, status });
      await expect(createEventAuthorization(input)).resolves.toEqual({
        ...event,
        ...extra,
      });
    },
  );

  it("omits optional query parameters and rejects invalid responses", async () => {
    vi.mocked(api.get).mockResolvedValueOnce({
      data: { items: [], page: 1, pageSize: 10, totalCount: 0, totalPages: 0 },
    });
    await searchEventAuthorizations({
      active: "all",
      fromUtc: "",
      name: "",
      page: 1,
      pageSize: 10,
      toUtc: "",
    });
    expect(api.get).toHaveBeenCalledWith("/event-authorizations", {
      params: {
        status: "all",
        fromUtc: undefined,
        name: undefined,
        page: 1,
        pageSize: 10,
        toUtc: undefined,
      },
    });

    vi.mocked(api.get).mockResolvedValueOnce({
      data: { items: [{ id: "invalid" }] },
    });
    vi.mocked(api.post).mockResolvedValueOnce({ data: { id: 7 } });
    await expect(
      searchEventAuthorizations({
        active: "true",
        fromUtc: "",
        name: "",
        page: 1,
        pageSize: 10,
        toUtc: "",
      }),
    ).rejects.toMatchObject({ name: "EventAuthorizationsContractError" });
    await expect(createEventAuthorization(input)).rejects.toMatchObject({
      name: "EventAuthorizationsContractError",
    });
  });

  it.each(["all", "true", "false"] as const)(
    "serializes %s without ambiguous state parameters and keeps the server page",
    async (active) => {
      const cancelled = { ...event, active: false, id: 8 };
      const serverPage = {
        items:
          active === "all"
            ? [event, cancelled]
            : [active === "true" ? event : cancelled],
        page: 2,
        pageSize: 10,
        totalCount: active === "all" ? 12 : 11,
        totalPages: 2,
      };
      vi.mocked(api.get).mockResolvedValue({ data: serverPage });

      const result = await searchEventAuthorizations({
        active,
        fromUtc: "2030-05-01T00:00:00Z",
        toUtc: "2030-06-01T00:00:00Z",
        name: " Evento ",
        page: 2,
        pageSize: 10,
      });
      const [url, config] = vi.mocked(api.get).mock.calls[0];
      const query = new URL(
        axios.getUri({ ...config, url }),
        "https://example.test",
      ).searchParams;

      expect(query.get(active === "all" ? "status" : "active")).toBe(active);
      expect(query.has(active === "all" ? "active" : "status")).toBe(false);
      expect(query.get("name")).toBe("Evento");
      expect(query.get("fromUtc")).toBe("2030-05-01T00:00:00Z");
      expect(query.get("toUtc")).toBe("2030-06-01T00:00:00Z");
      expect(query.get("page")).toBe("2");
      expect(query.get("pageSize")).toBe("10");
      expect(api.get).toHaveBeenCalledTimes(1);
      expect(result).toEqual(serverPage);
    },
  );

  it("accepts the documented defaults returned for a legacy event", async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: {
        items: [
          {
            ...event,
            parkingLocation: "ADefinir",
            responsibleContact: null,
            responsibleEmail: null,
            responsiblePhone: null,
          },
        ],
        page: 1,
        pageSize: 10,
        totalCount: 1,
        totalPages: 1,
      },
    });

    const result = await searchEventAuthorizations({
      active: "true",
      fromUtc: "",
      name: "",
      page: 1,
      pageSize: 10,
      toUtc: "",
    });

    expect(result.items[0]).toMatchObject({
      parkingLocation: "ADefinir",
      responsibleContact: null,
    });
  });
});
