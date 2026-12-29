import { act, render, screen } from "@testing-library/react";
import type { InternalAxiosRequestConfig } from "axios";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { AppLayout } from "../../components/layout/AppLayout";
import { DashboardPage } from "../../pages/DashboardPage";
import { ProtectedRoute } from "../../routes/ProtectedRoute";
import { api } from "../../services/api";
import { AppearanceProvider } from "../appearance";
import { SessionProvider } from "./session/SessionProvider";
import { writeSessionContinuity } from "./session/sessionContinuity";

const human = vi.hoisted(() => ({
  act: undefined as ((at: number) => void) | undefined,
}));
// The browser marks a real gesture as trusted, which a test cannot do.
vi.mock("./session/humanActivity", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("./session/humanActivity")>();
  return {
    ...actual,
    subscribeToHumanActivity: vi.fn((subscription) => {
      human.act = subscription.onActivity;
      return actual.subscribeToHumanActivity(subscription);
    }),
  };
});

const minute = 60_000;
const start = Date.parse("2030-06-10T12:00:00Z");
const iso = (time: number) => new Date(time).toISOString();
const wait = (milliseconds: number) =>
  act(() => vi.advanceTimersByTimeAsync(milliseconds));

const summary = {
  accessCategories: [],
  eventAccess: { entries: 0, eventsWithEntries: 0 },
  generalAccess: { entries: 8, exits: 5, openAtEnd: 4, openAtStart: 1 },
  hourlyAccess: Array.from({ length: 24 }, (_, hour) => ({
    entries: 0,
    exits: 0,
    hour,
  })),
  institutionalUsages: {
    departures: 0,
    openAtEnd: 0,
    openAtStart: 0,
    returns: 0,
  },
  localDate: "2030-06-10",
  periodEndUtcExclusive: "2030-06-11T03:00:00Z",
  periodStartUtc: "2030-06-10T03:00:00Z",
  recentDailyAccess: Array.from({ length: 14 }, (_, index) => ({
    entries: 0,
    exits: 0,
    localDate: iso(start - (13 - index) * 24 * 60 * minute).slice(0, 10),
  })),
  timeZoneId: "America/Recife",
  vehicleTypes: [],
};

let sent: { at: number; url: string }[];
const asked = (url: string) => sent.filter((item) => item.url === url);

/** The access token lasts five minutes, as in the server. */
async function server(config: InternalAxiosRequestConfig) {
  const url = config.url ?? "";
  sent.push({ at: Date.now(), url });
  const answers: Record<string, unknown> = {
    "/access-records/open": [],
    "/auth/csrf": { requestToken: "test-only-csrf-token" },
    "/auth/refresh": {
      accessToken: `test-only-token-${sent.length}`,
      expiresAtUtc: iso(Date.now() + 5 * minute),
      user: {
        email: "operator@example.test",
        id: 42,
        profileName: "Porteiro",
        requiresPasswordChange: false,
      },
    },
    "/operations/daily-summary": summary,
  };
  return {
    config,
    data: answers[url] ?? null,
    headers: {
      "x-server-time": iso(Date.now()),
      "x-session-absolute-expires-at": iso(start + 12 * 60 * minute),
      "x-session-inactivity-expires-at": iso(Date.now() + 15 * minute),
      "x-session-server-time": iso(Date.now()),
    },
    status: 200,
    statusText: "OK",
  };
}

function setVisibility(value: "hidden" | "visible") {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(value);
  vi.spyOn(document, "hidden", "get").mockReturnValue(value === "hidden");
  return act(async () => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

const adapter = api.defaults.adapter;

beforeEach(async () => {
  vi.useFakeTimers();
  vi.setSystemTime(start);
  localStorage.clear();
  sent = [];
  api.defaults.adapter = server;
  Object.defineProperty(navigator, "locks", {
    configurable: true,
    value: {
      request: async (_: string, __: object, operation: () => unknown) =>
        operation(),
    },
  });
  writeSessionContinuity({
    absoluteDeadlineEpochMilliseconds: start + 12 * 60 * minute,
    humanDeadlineEpochMilliseconds: start + 15 * minute,
    observedAtEpochMilliseconds: start,
  });
  render(
    <AppearanceProvider>
      <SessionProvider>
        <MemoryRouter initialEntries={["/visao-geral"]}>
          <Routes>
            <Route element={<ProtectedRoute />}>
              <Route element={<AppLayout />}>
                <Route element={<DashboardPage />} path="/visao-geral" />
              </Route>
            </Route>
            <Route element={<p>Entrada do sistema</p>} path="/login" />
          </Routes>
        </MemoryRouter>
      </SessionProvider>
    </AppearanceProvider>,
  );
  await wait(0);
  expect(
    screen.getByRole("heading", { name: "Acessos gerais" }),
  ).toBeInTheDocument();
});

afterEach(() => {
  api.defaults.adapter = adapter;
  vi.restoreAllMocks();
  vi.useRealTimers();
  localStorage.clear();
});

it("ends an idle session on time while the numbers refresh by themselves", async () => {
  await wait(15 * minute - 1_000);
  expect(asked("/operations/daily-summary").length).toBeGreaterThan(10);
  expect(
    screen.getByRole("heading", { name: "Acessos gerais" }),
  ).toBeInTheDocument();
  await wait(1_000);
  expect(screen.getByText("Entrada do sistema")).toBeInTheDocument();

  const before = sent.length;
  await wait(10 * minute);
  expect(
    sent.slice(before).filter(({ url }) => !url.startsWith("/auth/")),
  ).toEqual([]);
});

it("checks the deadlines right after the session is renewed", async () => {
  await setVisibility("hidden");
  await wait(6 * minute);
  await setVisibility("visible");
  await wait(0);
  // Nothing renews the session before somebody touches the tablet.
  expect(screen.getByText("Monitoramento indisponível")).toBeInTheDocument();
  expect(screen.getByText(/Não foi possível atualizar\. Os n/)).toBeVisible();
  expect(asked("/auth/refresh")).toHaveLength(1);

  await act(async () => human.act?.(Date.now()));
  await wait(0);
  expect(asked("/auth/refresh")).toHaveLength(2);
  expect(
    screen.queryByText("Monitoramento indisponível"),
  ).not.toBeInTheDocument();
  expect(screen.queryByText(/Não foi possível atualizar/)).toBeNull();
});
