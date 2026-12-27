import { describe, expect, it } from "vitest";

import { readServerTime } from "./serverTime";

describe("readServerTime", () => {
  it("reads the instant sent by the server", () => {
    expect(readServerTime({ "x-server-time": "2030-06-10T11:29:00Z" })).toBe(
      Date.parse("2030-06-10T11:29:00Z"),
    );
  });

  it.each([undefined, {}, { "x-server-time": "agora" }])(
    "is null for %j",
    (headers) => expect(readServerTime(headers)).toBeNull(),
  );
});
