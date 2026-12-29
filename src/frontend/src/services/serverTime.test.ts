import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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

describe("the time of the server", () => {
  const minute = 60_000;
  const day = 24 * 60 * minute;
  const device = Date.parse("2030-06-01T08:00:00Z");
  const server = Date.parse("2030-06-10T11:29:00Z");
  const says = (time: number) => ({
    "x-server-time": new Date(time).toISOString(),
  });
  let clock: typeof import("./serverTime");

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(device);
    vi.resetModules();
    clock = await import("./serverTime");
  });
  afterEach(() => vi.useRealTimers());

  it("is the one of the device until the server says it", () => {
    clock.noteServerTime({ "content-type": "application/json" });
    expect(clock.currentInstant()).toBe(device);
  });

  it.each(["x-server-time", "x-session-server-time"])(
    "goes on from what %s said",
    (name) => {
      clock.noteServerTime({ [name]: new Date(server).toISOString() });
      vi.advanceTimersByTime(5 * minute);
      expect(clock.currentInstant()).toBe(server + 5 * minute);
    },
  );

  it("ignores an answer overtaken by a newer one", () => {
    clock.noteServerTime(says(server));
    clock.noteServerTime(says(server - 15_000), 16_000);
    expect(clock.currentInstant()).toBe(server);
  });

  it("is not put back by an answer that took longer to arrive", () => {
    clock.noteServerTime(says(server));
    vi.advanceTimersByTime(10_000);
    // Newer than the first answer, and already 50 ms old.
    clock.noteServerTime(says(server + 9_950), 80);
    expect(clock.currentInstant()).toBe(server + 10_000);
  });

  it("is corrected by the next answer after the device is put forward", () => {
    clock.noteServerTime(says(server));
    vi.setSystemTime(device + 60 * minute);
    clock.noteServerTime(says(server + 1_000));
    expect(clock.currentInstant()).toBe(server + 1_000);
  });

  it("is corrected by a quick answer even when it is only seconds ahead", () => {
    clock.noteServerTime(says(server));
    vi.setSystemTime(device + 5_000);
    expect(clock.currentInstant()).toBe(server + 5_000);
    // The latest that it can be is the time said plus the whole request.
    clock.noteServerTime(says(server + 100), 40);
    expect(clock.currentInstant()).toBe(server + 140);
  });

  it.each([50_000, day])("follows a server put back by %d ms", (difference) => {
    clock.noteServerTime(says(server + difference));
    clock.noteServerTime(says(server));
    expect(clock.currentInstant()).toBe(server);
  });

  it("counts the time a tablet slept and survives a clock put back", () => {
    clock.noteServerTime(says(server));
    // Only the wall clock goes on during the sleep.
    vi.setSystemTime(device + 60 * minute);
    expect(clock.currentInstant()).toBe(server + 60 * minute);
    clock.noteServerTime(says(server + 60 * minute));
    vi.setSystemTime(device - day);
    vi.advanceTimersByTime(minute);
    expect(clock.currentInstant()).toBe(server + 61 * minute);
  });
});
