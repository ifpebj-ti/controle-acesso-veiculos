import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import {
  SessionContext,
  type SessionContextValue,
} from "../session/SessionContext";
import { useAutomaticRefresh } from "./useAutomaticRefresh";

const interval = 60_000;
const nextDelay = () => interval;
const refresh = vi.fn<() => Promise<unknown>>();
const wait = (milliseconds: number) =>
  act(() => vi.advanceTimersByTimeAsync(milliseconds));
const show = () =>
  act(() => document.dispatchEvent(new Event("visibilitychange")));

function Reader({ paused }: { paused: boolean }) {
  useAutomaticRefresh({ nextDelay, paused, refresh });
  return null;
}

const reader = (session = "first", paused = false) => (
  <SessionContext.Provider
    value={{ expiresAtUtc: session } as SessionContextValue}
  >
    <Reader paused={paused} />
  </SessionContext.Provider>
);

beforeEach(() => {
  vi.useFakeTimers();
  refresh.mockReset().mockResolvedValue(undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it("goes on after a consultation that changed nothing on screen", async () => {
  render(reader());
  await wait(3 * interval);
  expect(refresh).toHaveBeenCalledTimes(3);
});

function pendingAnswer() {
  let answer!: () => void;
  refresh.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      answer = resolve;
    }),
  );
  return () => act(async () => answer());
}

it("waits for the pending answer when the session is renewed", async () => {
  const answer = pendingAnswer();
  const view = render(reader());
  await wait(interval);
  view.rerender(reader("second"));
  await wait(2 * interval);
  await show();
  expect(refresh).toHaveBeenCalledOnce();
  await answer();
  await wait(0);
  expect(refresh).toHaveBeenCalledTimes(2);
  await wait(interval);
  expect(refresh).toHaveBeenCalledTimes(3);
});

it("does not wait for an answer that something newer replaced", async () => {
  const answerReplaced = pendingAnswer();
  const view = render(reader());
  await wait(interval);
  view.rerender(reader("first", true));
  view.rerender(reader());
  const answerCurrent = pendingAnswer();
  await wait(interval);
  expect(refresh).toHaveBeenCalledTimes(2);
  // The replaced answer does not free the way for a third one.
  await answerReplaced();
  await show();
  expect(refresh).toHaveBeenCalledTimes(2);
  await answerCurrent();
  await wait(interval);
  expect(refresh).toHaveBeenCalledTimes(3);
});

it("asks nothing else when the screen is left before the answer", async () => {
  const answer = pendingAnswer();
  const view = render(reader());
  await wait(interval);
  view.unmount();
  await answer();
  await wait(2 * interval);
  await show();
  expect(refresh).toHaveBeenCalledOnce();
});

it("waits for the answer before asking again", async () => {
  let answer!: () => void;
  refresh.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      answer = resolve;
    }),
  );
  render(reader());
  await wait(5 * interval);
  await show();
  expect(refresh).toHaveBeenCalledOnce();
  answer();
  await wait(interval);
  expect(refresh).toHaveBeenCalledTimes(2);
});

it("does not ask while hidden and asks once on return", async () => {
  const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
  render(reader());
  await show();
  await wait(5 * interval);
  expect(refresh).not.toHaveBeenCalled();
  hidden.mockReturnValue(false);
  await show();
  expect(refresh).toHaveBeenCalledOnce();
});

it("asks as soon as the session is renewed, even after a pause", async () => {
  const view = render(reader());
  await wait(1_000);
  view.rerender(reader("second"));
  await wait(0);
  expect(refresh).toHaveBeenCalledOnce();
  view.rerender(reader("third", true));
  await wait(interval);
  expect(refresh).toHaveBeenCalledOnce();
  view.rerender(reader("third"));
  await wait(0);
  expect(refresh).toHaveBeenCalledTimes(2);
  await wait(interval - 1);
  expect(refresh).toHaveBeenCalledTimes(2);
});

it("stops when the screen is left", async () => {
  const view = render(reader());
  view.unmount();
  await wait(interval);
  await show();
  expect(refresh).not.toHaveBeenCalled();
});
