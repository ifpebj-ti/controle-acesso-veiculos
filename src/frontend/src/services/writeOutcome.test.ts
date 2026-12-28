import { AxiosError, AxiosHeaders } from "axios";
import { afterEach, describe, expect, it, vi } from "vitest";

import { describeApiError } from "./api-errors";
import { startSessionEpoch } from "./sessionEpoch";
import {
  checkAfterWrite,
  checkTimeoutMs,
  mayHaveBeenSaved,
  withinCheckLimit,
} from "./writeOutcome";

const answer = (status: number) =>
  new AxiosError("fixture", undefined, undefined, undefined, {
    config: { headers: new AxiosHeaders() },
    data: {},
    headers: {},
    status,
    statusText: "",
  });

describe("mayHaveBeenSaved", () => {
  it.each([
    ["the time limit", new AxiosError("timeout", "ECONNABORTED"), true],
    ["a lost connection", new AxiosError("network", "ERR_NETWORK"), true],
    ["an unreadable answer", new Error("contract"), true],
    ["a gateway failure", answer(504), true],
    ["a conflict", answer(409), false],
    ["a refusal", answer(403), false],
  ])("after %s", (_, error, expected) => {
    expect(mayHaveBeenSaved(describeApiError(error))).toBe(expected);
  });
});

describe("consulting after a write", () => {
  afterEach(() => vi.useRealTimers());

  it("gives up on a consultation that never answers", async () => {
    vi.useFakeTimers();
    const silence = new Promise<string>(() => {});
    const unknown = checkAfterWrite(() => silence);
    const failure = expect(
      withinCheckLimit(() => silence),
    ).rejects.toMatchObject({
      code: "ECONNABORTED",
    });
    await vi.advanceTimersByTimeAsync(checkTimeoutMs);
    await failure;
    await expect(unknown).resolves.toBeNull();
  });

  it.each([
    ["after the limit", { code: "ECONNABORTED" }],
    ["in the session of somebody else", { code: "ERR_CANCELED" }],
  ])("does not let a longer read go on %s", async (when, reason) => {
    vi.useFakeTimers();
    let goOn = () => {};
    const reading = checkAfterWrite(async (ensureWanted) => {
      ensureWanted();
      goOn = ensureWanted;
      await new Promise(() => {});
    });
    expect(goOn).not.toThrow();
    if (when === "after the limit")
      await vi.advanceTimersByTimeAsync(checkTimeoutMs);
    else startSessionEpoch();
    expect(goOn).toThrow(expect.objectContaining(reason));
    await vi.advanceTimersByTimeAsync(checkTimeoutMs);
    await expect(reading).resolves.toBeNull();
  });

  it("tells an absence from a failure", async () => {
    await expect(
      checkAfterWrite(async () => undefined),
    ).resolves.toBeUndefined();
    await expect(
      checkAfterWrite(() => Promise.reject(answer(503))),
    ).resolves.toBeNull();
  });
});
