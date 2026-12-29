import { act, renderHook } from "@testing-library/react";
import { AxiosError } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  setApiAccessToken,
  setApiSessionRefreshHandler,
} from "../../../services/api";
import {
  AuthenticationContractError,
  authenticate,
  logoutAuthentication,
  refreshAuthentication,
} from "../services/authenticationService";
import type { AuthenticatedSession } from "../types";
import {
  readSessionContinuity,
  writeSessionContinuity,
} from "./sessionContinuity";
import {
  broadcastHumanActivity,
  broadcastSessionEnded,
  runWithSessionRefreshLock,
  subscribeToSessionEvents,
} from "./sessionCoordination";
import { SessionProvider } from "./SessionProvider";
import { useSession } from "./useSession";

vi.mock("../../../services/api", () => {
  const setApiAccessToken = vi.fn();
  return {
    resetApiSession: vi.fn(() => setApiAccessToken(null)),
    setApiAccessToken,
    setApiSessionRefreshHandler: vi.fn(),
    setApiUnauthorizedHandler: vi.fn(),
  };
});

vi.mock("../services/authenticationService", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("../services/authenticationService")
  >()),
  authenticate: vi.fn(),
  logoutAuthentication: vi.fn(),
  refreshAuthentication: vi.fn(),
}));

vi.mock("./sessionCoordination", () => ({
  broadcastHumanActivity: vi.fn(),
  broadcastSessionEnded: vi.fn(),
  runWithSessionRefreshLock: vi.fn(),
  subscribeToSessionEvents: vi.fn(() => vi.fn()),
}));

const now = Date.parse("2026-12-10T13:00:00Z");
const credentials = { email: "operator@example.test", password: "test-only" };
const session: AuthenticatedSession = {
  accessToken: "test-only-token",
  serverTimeUtc: new Date(now).toISOString(),
  expiresAtUtc: new Date(now + 5 * 60_000).toISOString(),
  inactivityExpiresAtUtc: new Date(now + 15 * 60_000).toISOString(),
  absoluteExpiresAtUtc: new Date(now + 12 * 60 * 60_000).toISOString(),
  user: {
    email: credentials.email,
    id: 1,
    profileName: "Porteiro",
    requiresPasswordChange: false,
  },
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((accept, decline) => {
    resolve = accept;
    reject = decline;
  });
  return { promise, resolve, reject };
}

async function mountSession() {
  const view = renderHook(useSession, { wrapper: SessionProvider });
  await act(async () => {});
  return view;
}

async function signIn() {
  const view = await mountSession();
  await act(async () => {
    await view.result.current.login(credentials);
  });
  expect(view.result.current.status).toBe("authenticated");
  return view;
}

function seedContinuity() {
  expect(
    writeSessionContinuity({
      absoluteDeadlineEpochMilliseconds: now + 12 * 60 * 60_000,
      humanDeadlineEpochMilliseconds: now + 15 * 60_000,
      observedAtEpochMilliseconds: now,
    }),
  ).toBe(true);
}

describe("SessionProvider continuity outcomes", () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ["Date", "performance", "setTimeout", "clearTimeout"],
    });
    vi.setSystemTime(now);
    localStorage.clear();
    vi.mocked(runWithSessionRefreshLock).mockImplementation((operation) =>
      operation(),
    );
    vi.mocked(authenticate).mockResolvedValue(session);
    vi.mocked(logoutAuthentication).mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
    vi.resetAllMocks();
  });

  it("records recent activity from another tab without renewing or echoing it", async () => {
    const view = await signIn();
    const listener = vi.mocked(subscribeToSessionEvents).mock.calls[0][0];

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2 * 60_000);
      listener({
        occurredAtEpochMilliseconds: Date.now(),
        type: "human-activity",
      });
    });

    expect(readSessionContinuity()?.humanDeadlineEpochMilliseconds).toBe(
      now + 17 * 60_000,
    );
    act(() => {
      listener({
        occurredAtEpochMilliseconds: now - 60 * 60_000,
        type: "human-activity",
      });
    });
    expect(readSessionContinuity()?.humanDeadlineEpochMilliseconds).toBe(
      now + 17 * 60_000,
    );
    expect(refreshAuthentication).not.toHaveBeenCalled();
    expect(broadcastHumanActivity).not.toHaveBeenCalled();
    expect(view.result.current.status).toBe("authenticated");
  });

  it("tells the other tabs that the person chose to leave", async () => {
    const view = await signIn();
    await act(() => view.result.current.logout());
    expect(broadcastSessionEnded).toHaveBeenCalledExactlyOnceWith("logout");
  });

  it.each([
    [{ reason: "inactivity" }, "inactive"],
    [{ byChoice: true }, null],
    [{}, "unauthorized"],
  ] as const)(
    "ends the local session after a sibling tab reports %j",
    async (event, sessionEndReason) => {
      const view = await signIn();
      const listener = vi.mocked(subscribeToSessionEvents).mock.calls[0][0];
      act(() => listener({ ...event, type: "session-ended" }));
      expect(view.result.current).toMatchObject({
        sessionEndReason,
        status: "unauthenticated",
        user: null,
      });
      expect(setApiAccessToken).toHaveBeenLastCalledWith(null);
      expect(readSessionContinuity()).toBeNull();
      expect(broadcastSessionEnded).not.toHaveBeenCalled();
      expect(logoutAuthentication).not.toHaveBeenCalled();
    },
  );

  it.each([
    [401, null],
    [503, "restoration-unavailable"],
  ] as const)(
    "clears old continuity when restoration returns HTTP %s",
    async (status, sessionEndReason) => {
      seedContinuity();
      vi.mocked(refreshAuthentication).mockRejectedValue({
        isAxiosError: true,
        response: { status },
      });

      const view = await mountSession();

      expect(view.result.current).toMatchObject({
        sessionEndReason,
        status: "unauthenticated",
        user: null,
      });
      expect(refreshAuthentication).toHaveBeenCalledOnce();
      expect(readSessionContinuity()).toBeNull();
      expect(setApiAccessToken).toHaveBeenLastCalledWith(null);
    },
  );

  it("ignores a restoration failure after the provider has unmounted", async () => {
    seedContinuity();
    const pending = deferred<AuthenticatedSession>();
    vi.mocked(refreshAuthentication).mockReturnValue(pending.promise);
    const view = await mountSession();
    expect(refreshAuthentication).toHaveBeenCalledOnce();

    view.unmount();
    await act(async () => {
      pending.reject(new Error("test-only network failure"));
    });

    expect(readSessionContinuity()?.humanDeadlineEpochMilliseconds).toBe(
      now + 15 * 60_000,
    );
    expect(setApiAccessToken).toHaveBeenLastCalledWith(null);
  });

  it("rejects an external restoration that finishes after signing out", async () => {
    const view = await mountSession();
    const pending = deferred<AuthenticatedSession>();
    vi.mocked(refreshAuthentication).mockReturnValue(pending.promise);

    await act(async () => {
      const stale = expect(
        view.result.current.restoreExternalSession(),
      ).rejects.toThrow("Session changed while restoration was in progress.");
      await view.result.current.logout();
      pending.resolve(session);
      await stale;
    });

    expect(view.result.current.status).toBe("unauthenticated");
    expect(setApiAccessToken).not.toHaveBeenCalledWith(session.accessToken);
    expect(readSessionContinuity()).toBeNull();
  });

  it("returns to signed out when the external restoration fails", async () => {
    const view = await mountSession();
    const failure = new Error("test-only network failure");
    vi.mocked(refreshAuthentication).mockRejectedValue(failure);

    await act(async () => {
      await expect(view.result.current.restoreExternalSession()).rejects.toBe(
        failure,
      );
    });

    expect(view.result.current.status).toBe("unauthenticated");
    expect(setApiAccessToken).toHaveBeenLastCalledWith(null);
    expect(readSessionContinuity()).toBeNull();
  });

  it("keeps the new session when a logout acknowledgement from the old one fails", async () => {
    const view = await signIn();
    const pending = deferred<void>();
    vi.mocked(logoutAuthentication).mockReturnValue(pending.promise);
    const next = {
      ...session,
      accessToken: "test-only-token-for-next-user",
      user: { ...session.user, id: 2, email: "operator2@example.test" },
    };
    vi.mocked(authenticate).mockResolvedValue(next);

    await act(async () => {
      const previousLogout = view.result.current.logout();
      await view.result.current.login({
        ...credentials,
        email: next.user.email,
      });
      pending.reject(new Error("test-only network failure"));
      await previousLogout;
    });

    expect(view.result.current).toMatchObject({
      sessionEndReason: null,
      status: "authenticated",
      user: next.user,
    });
    expect(setApiAccessToken).toHaveBeenLastCalledWith(next.accessToken);
  });

  it("does not accept an authenticated response with an invalid server clock", async () => {
    const view = await mountSession();
    vi.mocked(authenticate).mockResolvedValue({
      ...session,
      serverTimeUtc: "unavailable",
    });

    await act(async () => {
      await expect(
        view.result.current.login(credentials),
      ).rejects.toBeInstanceOf(AuthenticationContractError);
    });

    expect(view.result.current.status).toBe("unauthenticated");
    expect(setApiAccessToken).not.toHaveBeenCalledWith(session.accessToken);
  });

  it("rechecks visibility after obtaining the refresh coordination lock", async () => {
    const view = await signIn();
    const lock = deferred<void>();
    vi.mocked(runWithSessionRefreshLock).mockImplementation(
      async (operation) => {
        await lock.promise;
        return operation();
      },
    );
    const visibility = vi.spyOn(document, "visibilityState", "get");
    const refresh = vi.mocked(setApiSessionRefreshHandler).mock.calls[0][0]!;

    await act(async () => {
      const waiting = expect(refresh()).rejects.toBeInstanceOf(Error);
      visibility.mockReturnValue("hidden");
      lock.resolve(undefined);
      await waiting;
    });

    expect(refreshAuthentication).not.toHaveBeenCalled();
    expect(view.result.current).toMatchObject({
      status: "authenticated",
      sessionNotice: null,
    });
  });

  it("keeps renewal pending when the browser resumes at the renewal boundary", async () => {
    const view = await signIn();
    const refresh = vi.mocked(setApiSessionRefreshHandler).mock.calls[0][0]!;

    // Simulate wall time advancing before the suspended renewal timer can run.
    vi.setSystemTime(now + 4 * 60_000);
    act(() => window.dispatchEvent(new Event("pageshow")));

    await act(async () => {
      await expect(refresh()).rejects.toBeInstanceOf(Error);
    });
    expect(refreshAuthentication).not.toHaveBeenCalled();
    expect(view.result.current.status).toBe("authenticated");
    expect(readSessionContinuity()).not.toBeNull();
  });

  it("locks the resumed session if continuity can no longer be stored", async () => {
    const view = await signIn();
    vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
      throw new DOMException("test-only storage failure", "QuotaExceededError");
    });

    act(() => window.dispatchEvent(new Event("pageshow")));

    expect(view.result.current).toMatchObject({
      sessionEndReason: "inactive",
      status: "unauthenticated",
    });
    expect(readSessionContinuity()).toBeNull();
    expect(setApiAccessToken).toHaveBeenLastCalledWith(null);
    expect(broadcastSessionEnded).toHaveBeenCalledWith("inactivity");
  });

  it("does not schedule an automatic retry when the token is about to expire", async () => {
    vi.mocked(authenticate).mockResolvedValue({
      ...session,
      expiresAtUtc: new Date(now + 1_500).toISOString(),
    });
    vi.mocked(refreshAuthentication).mockRejectedValue(
      new Error("test-only network failure"),
    );
    const view = await signIn();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });

    expect(refreshAuthentication).toHaveBeenCalledOnce();
    expect(view.result.current).toMatchObject({
      sessionNotice: "renewal-unavailable",
      status: "authenticated",
    });
    expect(setApiAccessToken).toHaveBeenLastCalledWith(null);
  });

  const noAnswer = new AxiosError("timeout", "ECONNABORTED");

  it("repeats a restoration without an answer and recovers the session", async () => {
    seedContinuity();
    vi.mocked(refreshAuthentication)
      .mockRejectedValueOnce(noAnswer)
      .mockResolvedValueOnce(session);
    const view = await mountSession();

    expect(refreshAuthentication).toHaveBeenCalledTimes(2);
    expect(view.result.current.status).toBe("authenticated");
  });

  it("lets the page be loaded again when no restoration is answered", async () => {
    seedContinuity();
    vi.mocked(refreshAuthentication).mockRejectedValue(noAnswer);
    const view = await mountSession();

    expect(refreshAuthentication).toHaveBeenCalledTimes(2);
    expect(view.result.current).toMatchObject({
      sessionEndReason: "restoration-unanswered",
      status: "unauthenticated",
    });
    expect(readSessionContinuity()).not.toBeNull();
    expect(broadcastSessionEnded).not.toHaveBeenCalled();
  });

  it("keeps the restoration possible when the network is down", async () => {
    seedContinuity();
    vi.mocked(refreshAuthentication).mockRejectedValue(
      new AxiosError("offline", "ERR_NETWORK"),
    );
    const view = await mountSession();

    expect(refreshAuthentication).toHaveBeenCalledOnce();
    expect(view.result.current).toMatchObject({
      sessionEndReason: "restoration-unanswered",
      status: "unauthenticated",
    });
    expect(readSessionContinuity()).not.toBeNull();
  });

  it("ends the restoration when the repeated attempt is refused", async () => {
    seedContinuity();
    vi.mocked(refreshAuthentication)
      .mockRejectedValueOnce(noAnswer)
      .mockRejectedValueOnce({ isAxiosError: true, response: { status: 401 } });
    const view = await mountSession();

    expect(view.result.current).toMatchObject({
      sessionEndReason: null,
      status: "unauthenticated",
    });
    expect(readSessionContinuity()).toBeNull();
  });

  it("keeps the session after a renewal without an answer and tries again in time", async () => {
    const view = await signIn();
    vi.mocked(refreshAuthentication)
      .mockRejectedValueOnce(noAnswer)
      .mockResolvedValueOnce(session);
    // One minute before the end of the access token.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4 * 60_000);
    });
    expect(refreshAuthentication).toHaveBeenCalledOnce();
    expect(view.result.current).toMatchObject({
      sessionNotice: "renewal-unavailable",
      status: "authenticated",
    });
    expect(broadcastSessionEnded).not.toHaveBeenCalled();

    // The server accepts the replaced token for 30 seconds only.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
    });
    expect(refreshAuthentication).toHaveBeenCalledTimes(2);
    expect(view.result.current).toMatchObject({
      sessionNotice: null,
      status: "authenticated",
    });
  });

  it.each([
    ["network", new AxiosError("offline", "ERR_NETWORK")],
    ["503", { isAxiosError: true, response: { status: 503 } }],
  ])(
    "keeps the restoration possible when the repeated attempt fails by %s",
    async (_case, failure) => {
      seedContinuity();
      vi.mocked(refreshAuthentication)
        .mockRejectedValueOnce(noAnswer)
        .mockRejectedValueOnce(failure);
      const view = await mountSession();
      expect(view.result.current.sessionEndReason).toBe(
        "restoration-unanswered",
      );
      expect(readSessionContinuity()).not.toBeNull();
    },
  );

  it("keeps the short wait until a lost renewal is answered", async () => {
    const view = await signIn();
    vi.mocked(refreshAuthentication)
      .mockRejectedValueOnce(noAnswer)
      .mockRejectedValueOnce(new AxiosError("offline", "ERR_NETWORK"))
      .mockResolvedValueOnce(session);
    await act(() => vi.advanceTimersByTimeAsync(4 * 60_000));
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(refreshAuthentication).toHaveBeenCalledTimes(2);
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(refreshAuthentication).toHaveBeenCalledTimes(3);
    expect(view.result.current.status).toBe("authenticated");
  });

  const otherSession = {
    ...session,
    accessToken: "other-account-token",
    user: { ...session.user, email: "other@example.test", id: 2 },
  };
  const renew = () =>
    vi.mocked(setApiSessionRefreshHandler).mock.lastCall![0]!();
  const refusal = { isAxiosError: true, response: { status: 401 } };

  it("leaves a renewed session of another account to the tab that opened it", async () => {
    const view = await signIn();
    vi.mocked(refreshAuthentication).mockResolvedValueOnce(otherSession);
    await act(async () => {
      await expect(renew()).rejects.toThrow("another account");
    });
    expect(view.result.current).toMatchObject({
      sessionEndReason: "unauthorized",
      status: "unauthenticated",
      user: null,
    });
    expect(setApiAccessToken).not.toHaveBeenCalledWith(
      otherSession.accessToken,
    );
    expect(broadcastSessionEnded).not.toHaveBeenCalled();
    expect(readSessionContinuity()).not.toBeNull();
  });

  it("does not share or obey a renewal of the previous account", async () => {
    const view = await signIn();
    const old = deferred<AuthenticatedSession>();
    vi.mocked(refreshAuthentication)
      .mockReturnValueOnce(old.promise)
      .mockResolvedValueOnce(otherSession);
    const oldRenewal = renew().catch(() => undefined);
    vi.mocked(authenticate).mockResolvedValueOnce(otherSession);
    await act(async () => {
      await view.result.current.login(credentials);
    });
    await act(async () => {
      await expect(renew()).resolves.toBe(otherSession.accessToken);
    });
    await act(async () => {
      old.reject(refusal);
      await oldRenewal;
    });
    expect(view.result.current).toMatchObject({
      sessionNotice: null,
      status: "authenticated",
      user: { id: 2 },
    });
  });

  it("keeps a new sign-in when the old restoration fails late", async () => {
    seedContinuity();
    const old = deferred<AuthenticatedSession>();
    vi.mocked(refreshAuthentication).mockReturnValueOnce(old.promise);
    const view = await signIn();
    await act(async () => old.reject(refusal));
    expect(view.result.current.status).toBe("authenticated");
    expect(readSessionContinuity()).not.toBeNull();
    expect(setApiAccessToken).toHaveBeenLastCalledWith(session.accessToken);
  });

  it("schedules a single new attempt after two failed renewals", async () => {
    await signIn();
    vi.mocked(refreshAuthentication).mockRejectedValue(
      new AxiosError("offline", "ERR_NETWORK"),
    );
    await act(async () => void (await renew().catch(() => undefined)));
    await act(() => vi.advanceTimersByTimeAsync(1_000));
    await act(async () => void (await renew().catch(() => undefined)));
    await act(() => vi.advanceTimersByTimeAsync(15_000));
    expect(refreshAuthentication).toHaveBeenCalledTimes(3);
  });
});
