import { afterEach, describe, expect, it, vi } from "vitest";

import { withViewTransition } from "./viewTransition";

function allowMotion(allowed: boolean) {
  vi.spyOn(window, "matchMedia").mockReturnValue({
    matches: !allowed,
  } as MediaQueryList);
}

describe("withViewTransition", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    Reflect.deleteProperty(document, "startViewTransition");
  });

  it("updates at once in a browser without view transitions", () => {
    const update = vi.fn();
    withViewTransition(update);
    expect(update).toHaveBeenCalledOnce();
  });

  it("skips the animation for people who asked for less motion", () => {
    const start = vi.fn();
    Object.assign(document, { startViewTransition: start });
    allowMotion(false);
    const update = vi.fn();
    withViewTransition(update);
    expect(update).toHaveBeenCalledOnce();
    expect(start).not.toHaveBeenCalled();
  });

  it("applies the change inside the transition", () => {
    const start = vi.fn((run: () => void) => run());
    Object.assign(document, { startViewTransition: start });
    allowMotion(true);
    const update = vi.fn();
    withViewTransition(update);
    expect(start).toHaveBeenCalledOnce();
    expect(update).toHaveBeenCalledOnce();
  });
});
