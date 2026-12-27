import { describe, expect, it } from "vitest";

import { classifyOpenAccess } from "./openAccessOrigin";

const now = Date.parse("2026-12-26T12:00:00Z");
const minutesAgo = (value: number, driverName = "Pessoa Fictícia") => ({
  driverName,
  entryAtUtc: new Date(now - value * 60_000).toISOString(),
});
const attempt = {
  driverNames: ["  pessoa  FICTÍCIA "],
  knownClosed: false,
  plate: "DEM1A23",
  startedAt: now - 60_000,
};
const context = { answeredAt: now, attempt: undefined, seenClosed: false };

describe("classifyOpenAccess", () => {
  it.each([
    ["an old entry", minutesAgo(600), context, "forgotten"],
    ["an entry of moments ago", minutesAgo(3), context, "recent"],
    [
      "an entry that appeared after a free plate, with a wrong clock",
      minutesAgo(600),
      { ...context, seenClosed: true },
      "recent",
    ],
    ["the sent entry", minutesAgo(1), { ...context, attempt }, "own"],
    [
      "the sent entry on a free plate, with a wrong clock",
      minutesAgo(600),
      { ...context, attempt: { ...attempt, knownClosed: true } },
      "own",
    ],
    [
      "the same driver, with an unknown plate and a doubtful time",
      minutesAgo(180),
      { ...context, attempt },
      "recent",
    ],
    [
      "the same driver on the day before",
      minutesAgo(1_440),
      { ...context, attempt },
      "forgotten",
    ],
    [
      "another driver",
      minutesAgo(1, "Outra Pessoa"),
      { ...context, attempt: { ...attempt, knownClosed: true } },
      "recent",
    ],
    [
      "an attempt of long ago",
      minutesAgo(60),
      { ...context, attempt: { ...attempt, startedAt: now - 3_600_000 } },
      "forgotten",
    ],
  ])("reads %s", (_, record, facts, expected) => {
    expect(classifyOpenAccess(record, facts)).toBe(expected);
  });
});
