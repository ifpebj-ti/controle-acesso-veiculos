import { describe, expect, it, vi } from "vitest";

import {
  createPlateSuggestion,
  type LocalPlateReader,
} from "./plateSuggestion";

function deferredRead() {
  let resolve!: (value: Awaited<ReturnType<LocalPlateReader>>) => void;
  const promise = new Promise<Awaited<ReturnType<LocalPlateReader>>>(
    (finish) => {
      resolve = finish;
    },
  );
  return { promise, resolve };
}

describe("local plate suggestion", () => {
  it("returns a canonical suggestion independently of manual entry", async () => {
    const suggest = createPlateSuggestion(
      async () => ({ kind: "read", plate: "dem-1234" }),
      500,
    );
    expect(await suggest.request()).toEqual({ kind: "read", plate: "DEM1234" });
  });

  it("abstains for an invalid read and handles unavailable readers", async () => {
    expect(
      await createPlateSuggestion(
        async () => ({ kind: "read", plate: "wrong" }),
        500,
      ).request(),
    ).toEqual({ kind: "abstained" });
    expect(
      await createPlateSuggestion(
        () => Promise.reject(new Error("offline")),
        500,
      ).request(),
    ).toEqual({ kind: "unavailable" });
  });

  it("invalidates a pending suggestion on a manual edit", async () => {
    const old = deferredRead();
    const reader = vi.fn<LocalPlateReader>().mockReturnValue(old.promise);
    const suggest = createPlateSuggestion(reader, 500);
    const pending = suggest.request();
    await Promise.resolve();
    suggest.invalidate();
    expect(await pending).toEqual({ kind: "superseded" });
    expect(reader.mock.calls[0][0].signal.aborted).toBe(true);
    old.resolve({ kind: "read", plate: "DEM1A23" });
  });

  it("gives successive visits distinct attempts and discards late responses", async () => {
    const old = deferredRead();
    const next = deferredRead();
    const reader = vi
      .fn<LocalPlateReader>()
      .mockReturnValueOnce(old.promise)
      .mockReturnValueOnce(next.promise);
    const suggest = createPlateSuggestion(reader, 500);
    const first = suggest.request();
    await Promise.resolve();
    const second = suggest.request();
    await Promise.resolve();
    old.resolve({ kind: "read", plate: "DEM1A23" });
    old.resolve({ kind: "read", plate: "DEM1A23" });
    next.resolve({ kind: "read", plate: "DEM2B34" });
    expect(await first).toEqual({ kind: "superseded" });
    expect(await second).toEqual({ kind: "read", plate: "DEM2B34" });
    expect(reader.mock.calls[0][0].attemptId).not.toBe(
      reader.mock.calls[1][0].attemptId,
    );
  });

  it("times out even when the reader ignores cancellation", async () => {
    vi.useFakeTimers();
    try {
      const reader = vi
        .fn<LocalPlateReader>()
        .mockReturnValue(deferredRead().promise);
      const suggest = createPlateSuggestion(reader, 500);
      const result = suggest.request();
      await vi.advanceTimersByTimeAsync(500);
      expect(await result).toEqual({ kind: "timed-out" });
      expect(reader.mock.calls[0][0].signal.aborted).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});
