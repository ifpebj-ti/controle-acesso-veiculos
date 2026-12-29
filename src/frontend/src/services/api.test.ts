import {
  AxiosError,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from "axios";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  api,
  resetApiSession,
  setApiAccessToken,
  setApiSessionRefreshHandler,
  setApiUnauthorizedHandler,
} from "./api";
import { describeApiError } from "./api-errors";
import { currentInstant } from "./serverTime";
import { mayHaveBeenSaved } from "./writeOutcome";

function unauthorized(config: InternalAxiosRequestConfig) {
  return {
    config,
    isAxiosError: true,
    response: { config, data: null, headers: {}, status: 401 },
  };
}

function success(
  config: InternalAxiosRequestConfig,
  data: unknown = { ok: true },
): AxiosResponse {
  return { config, data, headers: {}, status: 200, statusText: "OK" };
}

afterEach(() => {
  setApiAccessToken(null);
  setApiSessionRefreshHandler(null);
  setApiUnauthorizedHandler(null);
});

describe("the time of the server in an answer", () => {
  it("is not put back by a slow answer and is corrected by a quick one", async () => {
    vi.useFakeTimers({ now: Date.parse("2030-06-10T12:00:00Z") });
    /** The server writes its time as soon as the request is sent. */
    const consult = async (time: number, tookMs: number) => {
      const answer = api.get("/example", {
        adapter: async (config) => {
          await new Promise((resolve) => setTimeout(resolve, tookMs));
          return {
            ...success(config),
            headers: { "x-server-time": new Date(time).toISOString() },
          };
        },
      });
      await vi.advanceTimersByTimeAsync(tookMs);
      await answer;
    };
    try {
      const server = Date.parse("2030-06-10T11:00:00Z");
      await consult(server, 0);
      await consult(server, 8_000);
      expect(currentInstant()).toBe(server + 8_000);

      // The device was put forward: only the next answer tells it.
      vi.setSystemTime(Date.now() + 30_000);
      expect(currentInstant()).toBe(server + 38_000);
      await consult(server + 8_000, 50);
      expect(currentInstant()).toBe(server + 8_050);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("authenticated API requests", () => {
  it("shares one renewal between concurrent requests and retries each once", async () => {
    setApiAccessToken("expired-test-token");
    let releaseRefresh: ((token: string) => void) | undefined;
    const refresh = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          releaseRefresh = resolve;
        }),
    );
    setApiSessionRefreshHandler(refresh);
    const attempts = new Map<string, number>();
    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) => {
      const url = config.url ?? "";
      const attempt = (attempts.get(url) ?? 0) + 1;
      attempts.set(url, attempt);
      if (attempt === 1) throw unauthorized(config);
      return success(config);
    });

    const first = api.get("/first", { adapter });
    const second = api.get("/second", { adapter });
    await vi.waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    releaseRefresh?.("renewed-test-token");

    await expect(Promise.all([first, second])).resolves.toHaveLength(2);
    expect(refresh).toHaveBeenCalledOnce();
    expect(attempts).toEqual(
      new Map([
        ["/first", 2],
        ["/second", 2],
      ]),
    );
  });

  it("retries a mutation once without issuing duplicate renewals", async () => {
    setApiAccessToken("expired-test-token");
    const refresh = vi.fn().mockResolvedValue("renewed-test-token");
    setApiSessionRefreshHandler(refresh);
    let attempts = 0;

    await expect(
      api.post(
        "/access-records",
        { plate: "TST1A23" },
        {
          adapter: async (config) => {
            attempts += 1;
            if (attempts === 1) throw unauthorized(config);
            return success(config, { id: 10 });
          },
        },
      ),
    ).resolves.toMatchObject({ data: { id: 10 } });

    expect(refresh).toHaveBeenCalledOnce();
    expect(attempts).toBe(2);
  });

  it("stops after one retry and ends the rejected session", async () => {
    setApiAccessToken("expired-test-token");
    setApiSessionRefreshHandler(async () => "renewed-test-token");
    const unauthorizedHandler = vi.fn();
    setApiUnauthorizedHandler(unauthorizedHandler);
    let attempts = 0;

    await expect(
      api.get("/protected", {
        adapter: async (config) => {
          attempts += 1;
          throw unauthorized(config);
        },
      }),
    ).rejects.toMatchObject({ isAxiosError: true });

    expect(attempts).toBe(2);
    expect(unauthorizedHandler).toHaveBeenCalledOnce();
  });

  it("sends authentication but never repeats a protected sensitive mutation", async () => {
    setApiAccessToken("test-only-access-token");
    const refresh = vi.fn().mockResolvedValue("renewed-test-token");
    const unauthorizedHandler = vi.fn();
    setApiSessionRefreshHandler(refresh);
    setApiUnauthorizedHandler(unauthorizedHandler);
    let attempts = 0;
    let authorizationHeader: string | undefined;

    await expect(
      api.post(
        "/auth/password",
        {
          currentPassword: "current-test-value",
          newPassword: "new-test-value",
        },
        {
          adapter: async (config) => {
            attempts += 1;
            authorizationHeader = config.headers.Authorization as
              string | undefined;
            throw unauthorized(config);
          },
          skipSessionRetry: true,
        },
      ),
    ).rejects.toMatchObject({ isAxiosError: true });

    expect(authorizationHeader).toBe("Bearer test-only-access-token");
    expect(attempts).toBe(1);
    expect(refresh).not.toHaveBeenCalled();
    expect(unauthorizedHandler).toHaveBeenCalledOnce();
  });

  it.each(["/auth/login", "/auth/refresh", "/auth/logout", "/auth/csrf"])(
    "never renews or retries the session endpoint %s",
    async (url) => {
      setApiAccessToken("expired-test-token");
      const refresh = vi.fn().mockResolvedValue("renewed-test-token");
      setApiSessionRefreshHandler(refresh);
      let attempts = 0;

      await expect(
        api.post(url, null, {
          adapter: async (config) => {
            attempts += 1;
            throw unauthorized(config);
          },
        }),
      ).rejects.toMatchObject({ isAxiosError: true });

      expect(refresh).not.toHaveBeenCalled();
      expect(attempts).toBe(1);
    },
  );

  it("does not renew or repeat a network failure", async () => {
    setApiAccessToken("test-token");
    const refresh = vi.fn().mockResolvedValue("renewed-test-token");
    setApiSessionRefreshHandler(refresh);
    let attempts = 0;

    await expect(
      api.get("/protected", {
        adapter: async () => {
          attempts += 1;
          throw new Error("network unavailable");
        },
      }),
    ).rejects.toThrow("network unavailable");

    expect(refresh).not.toHaveBeenCalled();
    expect(attempts).toBe(1);
  });

  it.each([
    ["post", "/institutional-drivers", undefined, 30_000],
    ["put", "/users/7/profile", undefined, 30_000],
    ["delete", "/event-authorizations/7", undefined, 30_000],
    ["post", "/reports/vehicle-movements/pdf", 300_000, 300_000],
    ["get", "/institutional-drivers", undefined, 20_000],
    ["get", "/reports/vehicle-movements", undefined, 20_000],
    ["get", "/auth/providers", undefined, 20_000],
    ["post", "/auth/login", undefined, 30_000],
    ["get", "/access-records/open", 20_000, 20_000],
    ["get", "/auth/csrf", undefined, 10_000],
    ["get", "/auth/csrf", 4_000, 4_000],
    ["post", "/auth/refresh", undefined, 10_000],
  ])("waits the right time for %s %s (%s)", async (method, url, own, limit) => {
    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) =>
      success(config),
    );
    await api.request({ adapter, method, timeout: own, url });
    expect(adapter.mock.calls[0][0].timeout).toBe(limit);
  });

  it.each([
    [
      "had no answer",
      new AxiosError("timeout", "ECONNABORTED"),
      /renovar sua sessão agora e o pedido não foi feito/,
    ],
    ["was refused", unauthorized({} as never), /não é mais válida/],
  ])(
    "tells what happened to a write when the renewal %s",
    async (_case, failure, message) => {
      setApiAccessToken("expired-test-token");
      const unauthorizedHandler = vi.fn();
      setApiUnauthorizedHandler(unauthorizedHandler);
      setApiSessionRefreshHandler(() => Promise.reject(failure));
      const adapter = vi.fn(async (config: InternalAxiosRequestConfig) => {
        throw new AxiosError("401", undefined, config, null, {
          ...success(config),
          status: 401,
        });
      });

      const error = await api
        .post("/access-records/10/exit", undefined, { adapter })
        .catch((reason: unknown) => reason);

      const description = describeApiError(error);
      expect(description.message).toMatch(message);
      expect(mayHaveBeenSaved(description)).toBe(false);
      expect(adapter).toHaveBeenCalledOnce();
      expect(unauthorizedHandler).not.toHaveBeenCalled();
    },
  );

  it.each([false, true])(
    "waits for the renewal before sending without a token (sensitive: %s)",
    async (skipSessionRetry) => {
      const unauthorizedHandler = vi.fn();
      setApiUnauthorizedHandler(unauthorizedHandler);
      setApiSessionRefreshHandler(async () => {
        setApiAccessToken("renewed-test-token");
        return "renewed-test-token";
      });
      const adapter = vi.fn(async (config: InternalAxiosRequestConfig) => {
        if (!config.headers.Authorization) throw unauthorized(config);
        return success(config);
      });

      await expect(
        api.post("/access-records/10/exit", undefined, {
          adapter,
          skipSessionRetry,
        }),
      ).resolves.toMatchObject({ status: 200 });
      expect(adapter).toHaveBeenCalledOnce();
      expect(unauthorizedHandler).not.toHaveBeenCalled();
    },
  );

  it.each([false, true])(
    "does not send or end the session when that renewal has no answer (sensitive: %s)",
    async (skipSessionRetry) => {
      const unauthorizedHandler = vi.fn();
      setApiUnauthorizedHandler(unauthorizedHandler);
      setApiSessionRefreshHandler(() =>
        Promise.reject(new AxiosError("offline", "ERR_NETWORK")),
      );
      const adapter = vi.fn();
      const error = await api
        .post("/auth/password", {}, { adapter, skipSessionRetry })
        .catch((reason: unknown) => reason);

      expect(describeApiError(error).message).toMatch(/o pedido não foi feito/);
      expect(mayHaveBeenSaved(describeApiError(error))).toBe(false);
      expect(adapter).not.toHaveBeenCalled();
      expect(unauthorizedHandler).not.toHaveBeenCalled();
    },
  );

  it("renews instead of reusing a token that expired during the request", async () => {
    setApiAccessToken("expired-test-token");
    const refresh = vi.fn(async () => {
      setApiAccessToken("renewed-test-token");
      return "renewed-test-token";
    });
    setApiSessionRefreshHandler(refresh);
    const unauthorizedHandler = vi.fn();
    setApiUnauthorizedHandler(unauthorizedHandler);
    const sent: unknown[] = [];
    const adapter = async (config: InternalAxiosRequestConfig) => {
      sent.push(config.headers.Authorization);
      if (sent.length > 1) return success(config);
      setApiAccessToken(null);
      throw unauthorized(config);
    };

    await api.post("/access-records/10/exit", undefined, { adapter });
    expect(sent).toEqual([
      "Bearer expired-test-token",
      "Bearer renewed-test-token",
    ]);
    expect(refresh).toHaveBeenCalledOnce();
    expect(unauthorizedHandler).not.toHaveBeenCalled();
  });

  it.each([false, true])(
    "never repeats a write as the person who signed in after it (sensitive: %s)",
    async (skipSessionRetry) => {
      setApiAccessToken("first-account-token");
      const refresh = vi.fn();
      setApiSessionRefreshHandler(refresh);
      const unauthorizedHandler = vi.fn();
      setApiUnauthorizedHandler(unauthorizedHandler);
      const adapter = vi.fn(async (config: InternalAxiosRequestConfig) => {
        resetApiSession();
        setApiAccessToken("second-account-token");
        throw unauthorized(config);
      });

      await expect(
        api.post("/access-records/10/exit", undefined, {
          adapter,
          skipSessionRetry,
        }),
      ).rejects.toBeDefined();
      expect(adapter).toHaveBeenCalledOnce();
      expect(refresh).not.toHaveBeenCalled();
      expect(unauthorizedHandler).not.toHaveBeenCalled();
    },
  );

  it("does not send what was waiting when the renewal ends the session", async () => {
    setApiSessionRefreshHandler(async () => {
      resetApiSession();
      throw new Error("another account");
    });
    const adapter = vi.fn();
    const error = await api
      .post("/access-records/10/exit", undefined, { adapter })
      .catch((reason: unknown) => reason);
    expect(adapter).not.toHaveBeenCalled();
    expect(describeApiError(error).kind).toBe("session-expired");
  });
});
