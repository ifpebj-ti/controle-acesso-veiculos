import { AxiosError, AxiosHeaders } from "axios";
import { describe, expect, it } from "vitest";

import { describeApiError } from "./api-errors";
import { mayHaveBeenSaved } from "./writeOutcome";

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
