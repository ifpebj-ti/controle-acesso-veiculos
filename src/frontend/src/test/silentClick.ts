import { act, fireEvent } from "@testing-library/react";
import { vi } from "vitest";

/** Clicks and lets `limit` pass, for an answer that never arrives. */
export async function clickAndWaitInVain(button: HTMLElement, limit: number) {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  try {
    fireEvent.click(button);
    await act(() => vi.advanceTimersByTimeAsync(limit));
    // jsdom schedules frames with setTimeout. One left on the fake clock would
    // stop requestAnimationFrame in the tests that follow.
    await act(() => vi.runOnlyPendingTimersAsync());
  } finally {
    vi.useRealTimers();
  }
}
