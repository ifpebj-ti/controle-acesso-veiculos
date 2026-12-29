import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { noteServerTime } from "../../../services/serverTime";
import {
  nextInstitutionalMidnight,
  useInstitutionalDay,
} from "./institutionalDay";

describe("next institutional midnight", () => {
  it.each([
    ["2026-11-13T02:59:00Z", "2026-11-13T03:00:00Z"],
    ["2026-11-13T03:00:00Z", "2026-11-14T03:00:00Z"],
    ["2026-12-31T20:00:00Z", "2027-01-01T03:00:00Z"],
  ])("comes after %s at %s", (now, midnight) => {
    expect(nextInstitutionalMidnight(Date.parse(now))).toBe(
      Date.parse(midnight),
    );
  });
});

describe("institutional day on screen", () => {
  const answer = (time: string) => noteServerTime({ "x-server-time": time });
  const wait = (milliseconds: number) =>
    act(() => vi.advanceTimersByTimeAsync(milliseconds));

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-13T02:59:00Z"));
    answer("2026-11-13T02:59:00Z");
  });
  afterEach(() => vi.useRealTimers());

  it("changes at midnight even when the second answer is slower", async () => {
    const { result } = renderHook(useInstitutionalDay);
    await wait(30_000);
    answer("2026-11-13T02:59:29.950Z");
    await wait(31_000);
    expect(result.current).toBe("2026-11-13");
  });

  it("still changes when an answer puts the clock back", async () => {
    const { result } = renderHook(useInstitutionalDay);
    answer("2026-11-13T02:57:30Z");
    await wait(61_000);
    expect(result.current).toBe("2026-11-12");
    await wait(90_000);
    expect(result.current).toBe("2026-11-13");
  });
});
