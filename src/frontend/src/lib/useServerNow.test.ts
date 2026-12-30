import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { useServerNow } from "./useServerNow";

afterEach(() => vi.useRealTimers());

it.each([-1, 1])(
  "ignores the clock of the device moved by %i hour",
  (hours) => {
    vi.useFakeTimers();
    const answered = Date.parse("2030-06-10T12:00:00Z");
    const { result } = renderHook(() => useServerNow(answered));
    vi.setSystemTime(Date.now() + hours * 60 * 60_000);
    act(() => vi.advanceTimersByTime(30_000));
    expect(result.current).toBe(answered + 30_000);
  },
);
