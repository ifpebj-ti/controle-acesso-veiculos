import { vi } from "vitest";

/**
 * Runs every frame at once, before React renders what was just set. It is the
 * order that loses the focus. Vitest restores the original after the test.
 */
export function runFramesBeforeRender() {
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
    callback(0);
    return 0;
  });
}
