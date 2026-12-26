import { AxiosError, AxiosHeaders } from "axios";
import { vi } from "vitest";

import type { useAuthenticatedSession } from "../features/authentication";
import type { ProfileName } from "../features/authentication";

/** Fictitious sheets, lines and answers of the paper reconciliation API. */
export const paperIncident = {
  incidentId: "11111111-1111-4111-8111-111111111111",
  paperReference: "Folha fictícia 12",
  startedAtUtc: "2026-12-24T10:00:00Z",
  endedAtUtc: "2026-12-24T12:00:00Z",
  createdById: 3,
  createdAtUtc: "2026-12-24T12:30:00Z",
  lastLineNumber: 2,
};
export const nightIncident = {
  ...paperIncident,
  incidentId: "33333333-3333-4333-8333-333333333333",
  paperReference: "Folha fictícia da noite",
  startedAtUtc: "2026-12-21T01:00:00Z",
  endedAtUtc: "2026-12-21T08:00:00Z",
  lastLineNumber: null,
};

export function apiFailure(status: number, data: unknown = {}) {
  const config = { headers: new AxiosHeaders() };
  return new AxiosError("refused", undefined, config, undefined, {
    config,
    data,
    headers: {},
    status,
    statusText: "",
  });
}

export const networkFailure = () => new AxiosError("offline", "ERR_NETWORK");

export function paperSession(
  profileName: ProfileName,
  id = 1,
): ReturnType<typeof useAuthenticatedSession> {
  return {
    completePasswordChange: vi.fn(),
    expiresAtUtc: null,
    login: vi.fn(),
    logout: vi.fn(),
    restoreExternalSession: vi.fn(),
    sessionEndReason: null,
    sessionNotice: null,
    status: "authenticated",
    user: {
      email: "fixture@example.test",
      id,
      profileName,
      requiresPasswordChange: false,
    },
  };
}
