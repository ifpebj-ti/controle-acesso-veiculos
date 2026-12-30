import { AxiosError, type AxiosResponse } from "axios";
import { describe, expect, it, vi } from "vitest";

import { createRequestKeys } from "./requestKey";

const noAnswer = () => new AxiosError("no answer", AxiosError.ECONNABORTED);
const refusal = (status: number, code?: string) =>
  new AxiosError("refused", AxiosError.ERR_BAD_REQUEST, undefined, null, {
    data: { code },
    status,
  } as AxiosResponse);

const first = { name: "Primeira" };
const second = { name: "Segunda" };

function setup() {
  const keys = createRequestKeys();
  const post = vi.fn();
  return {
    keys,
    /** Answers what was sent. */
    async send(body: object, failure?: Error) {
      if (failure) post.mockRejectedValueOnce(failure);
      else post.mockResolvedValueOnce({});
      await keys.send(body, post).catch(() => undefined);
      return post.mock.lastCall![0] as {
        confirmPossibleDuplicate?: boolean;
        requestKey: string;
      };
    },
  };
}

describe("createRequestKeys", () => {
  it("sends a UUID and the untouched content", async () => {
    const { send } = setup();
    expect(await send(first)).toEqual({
      ...first,
      requestKey: expect.stringMatching(/^[\da-f]{8}(-[\da-f]{4}){3}-/),
    });
  });

  it.each([noAnswer(), refusal(503), refusal(408), new Error("unreadable")])(
    "repeats the key after an unknown result (%s)",
    async (failure) => {
      const { send } = setup();
      const sent = await send(first, failure);
      expect(await send(first)).toEqual(sent);
    },
  );

  it("uses a new key after a success, even for equal content", async () => {
    const { send } = setup();
    await send(first, noAnswer());
    const saved = await send(first);
    expect((await send(first)).requestKey).not.toBe(saved.requestKey);
  });

  it("uses a new key when the content changes after a refusal", async () => {
    const { send } = setup();
    const refused = await send(first, refusal(409, "name_matches"));
    const confirmed = await send({ ...first, confirmPossibleDuplicate: true });
    expect(confirmed.requestKey).not.toBe(refused.requestKey);
  });

  it("keeps the key when the content changes while the first result is unknown", async () => {
    const { send } = setup();
    const sent = await send(first, noAnswer());
    // Refused before the server looked for the key: the doubt goes on.
    expect((await send(second, refusal(429))).requestKey).toBe(sent.requestKey);
    expect((await send(second)).requestKey).toBe(sent.requestKey);
  });

  it("uses a new key after learning that the first content was saved", async () => {
    const { send } = setup();
    const sent = await send(first, noAnswer());
    await send(second, refusal(409, "campus_driver_request_key_reused"));
    expect((await send(second)).requestKey).not.toBe(sent.requestKey);
  });

  it("repeats a confirmation already given for the same content only", async () => {
    const { send } = setup();
    const sent = await send(
      { ...first, confirmPossibleDuplicate: true },
      noAnswer(),
    );
    expect(await send(second, refusal(400))).not.toHaveProperty(
      "confirmPossibleDuplicate",
    );
    expect(await send(first)).toEqual(sent);
  });

  it("starts another registration with a new key, unless it is the unanswered one", async () => {
    const { keys, send } = setup();
    const sent = await send(first, noAnswer());
    keys.startOver();
    expect((await send(second)).requestKey).not.toBe(sent.requestKey);
    keys.startOver();
    expect((await send(first)).requestKey).toBe(sent.requestKey);
  });

  it("prefers the key of the same content to the one of the form", async () => {
    const { keys, send } = setup();
    const sent = await send(first, noAnswer());
    keys.startOver();
    const other = await send(second, noAnswer());
    expect((await send(first, noAnswer())).requestKey).toBe(sent.requestKey);
    expect((await send(second)).requestKey).toBe(other.requestKey);
  });

  it("uses a new key for a content that a consultation found saved", async () => {
    const { keys, send } = setup();
    const sent = await send(first, noAnswer());
    keys.forgetSaved(first);
    expect((await send(first)).requestKey).not.toBe(sent.requestKey);
  });

  it("keeps the key of a deactivated record only for its content", async () => {
    const { send } = setup();
    const sent = await send(first, noAnswer());
    const deactivated = "institutional_driver_already_inactive";
    await send(first, refusal(409, deactivated));
    expect((await send(second)).requestKey).not.toBe(sent.requestKey);
    expect((await send(first, refusal(409, deactivated))).requestKey).toBe(
      sent.requestKey,
    );
  });

  it("writes the key to no storage, address or log", async () => {
    const store = vi.spyOn(Storage.prototype, "setItem");
    const logs = (["log", "info", "warn", "error", "debug"] as const).map(
      (level) => vi.spyOn(console, level),
    );
    const { send } = setup();
    const { requestKey } = await send(first, noAnswer());
    await send(first);
    for (const spy of [store, ...logs]) {
      expect(spy).not.toHaveBeenCalled();
      spy.mockRestore();
    }
    expect(location.href).not.toContain(requestKey);
  });
});
