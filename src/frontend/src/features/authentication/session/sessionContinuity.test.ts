import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  clearSessionContinuity,
  readSessionContinuity,
  sessionContinuityStorageKey,
  writeSessionContinuity,
} from "./sessionContinuity";

const now = Date.parse("2030-06-10T12:00:00Z");
const snapshot = {
  absoluteDeadlineEpochMilliseconds: now + 12 * 60 * 60_000,
  humanDeadlineEpochMilliseconds: now + 15 * 60_000,
  observedAtEpochMilliseconds: now,
};

describe("session continuity metadata", () => {
  beforeEach(clearSessionContinuity);
  afterEach(() => {
    vi.restoreAllMocks();
    clearSessionContinuity();
  });

  it("persists only versioned non-sensitive temporal metadata", () => {
    expect(writeSessionContinuity(snapshot)).toBe(true);
    const serialized = localStorage.getItem(sessionContinuityStorageKey);

    expect(serialized).not.toBeNull();
    expect(serialized).not.toMatch(
      /access.?token|refresh.?token|email|profile|password|user/i,
    );
    expect(readSessionContinuity(now)).toEqual(snapshot);
  });

  it.each([
    null,
    "not-json",
    JSON.stringify({ version: 1 }),
    JSON.stringify({
      ...snapshot,
      humanDeadlineEpochMilliseconds: now - 1,
      version: 1,
    }),
  ])(
    "fails closed for absent, corrupt, incomplete, or expired metadata",
    (value) => {
      if (value !== null)
        localStorage.setItem(sessionContinuityStorageKey, value);
      expect(readSessionContinuity(now)).toBeNull();
      expect(localStorage.getItem(sessionContinuityStorageKey)).toBeNull();
    },
  );

  it.each([
    [
      "absolute deadline precedes inactivity deadline",
      {
        ...snapshot,
        absoluteDeadlineEpochMilliseconds: now + 1,
      },
    ],
    [
      "inactivity window exceeds its bound",
      {
        ...snapshot,
        humanDeadlineEpochMilliseconds: now + 15 * 60_000 + 1,
      },
    ],
    [
      "maximum lifetime exceeds its bound",
      {
        ...snapshot,
        absoluteDeadlineEpochMilliseconds: now + 12 * 60 * 60_000 + 1,
      },
    ],
  ])("discards continuity when %s", (_reason, invalidSnapshot) => {
    expect(writeSessionContinuity(snapshot)).toBe(true);

    expect(writeSessionContinuity(invalidSnapshot)).toBe(false);
    expect(readSessionContinuity(now)).toBeNull();
  });

  it("clears stale continuity when the browser denies a storage write", () => {
    expect(writeSessionContinuity(snapshot)).toBe(true);
    vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
      throw new DOMException("Storage write denied", "QuotaExceededError");
    });

    expect(writeSessionContinuity(snapshot)).toBe(false);
    expect(readSessionContinuity(now)).toBeNull();
  });

  it("fails closed when access to browser storage is denied", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("Storage read denied", "SecurityError");
    });
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new DOMException("Storage removal denied", "SecurityError");
    });

    expect(readSessionContinuity(now)).toBeNull();
  });

  it("fails closed after a gross local clock regression", () => {
    writeSessionContinuity(snapshot);
    expect(readSessionContinuity(now - 6_000)).toBeNull();
  });
});
