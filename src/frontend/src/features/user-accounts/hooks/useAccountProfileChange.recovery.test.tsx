import { act, renderHook } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { describeApiError } from "../../../services/api-errors";
import { changeAccountProfile } from "../services/userAccountsService";
import type { UserAccount } from "../types";
import { useAccountProfileChange } from "./useAccountProfileChange";
import { unsentRequest } from "../../../test/unsentRequest";

vi.mock("../../../services/api-errors", () => ({ describeApiError: vi.fn() }));
vi.mock("../services/userAccountsService", async (original) => ({
  ...(await original<typeof import("../services/userAccountsService")>()),
  changeAccountProfile: vi.fn(),
}));

const account: UserAccount = {
  id: 8,
  name: "Pessoa Fictícia",
  email: "pessoa@example.test",
  profileName: "Porteiro",
  active: true,
  authenticationMethod: "Google",
  externalIdentityLinked: true,
  createdAtUtc: "2026-12-08T12:00:00Z",
  updatedAtUtc: null,
  lockedUntilUtc: null,
  requiresPasswordChange: false,
  temporaryCredentialExpiresAtUtc: null,
};
const input = {
  profileName: "Vigilante" as const,
  reason: "Revisão administrativa fictícia.",
};

function openProfileChange() {
  const callbacks = {
    onSuccess: vi.fn(),
    onDenied: vi.fn(),
    onReload: vi.fn(),
  };
  const { result } = renderHook(() => {
    const [pendingAction, setPendingAction] = useState<string | null>(null);
    return useAccountProfileChange({
      ready: true,
      pendingAction,
      setPendingAction,
      ...callbacks,
    });
  });
  const trigger = document.createElement("button");
  act(() => result.current.open(account, trigger));
  return { result, trigger, ...callbacks };
}

describe("useAccountProfileChange recovery", () => {
  beforeEach(() => vi.resetAllMocks());

  it("requires reloading the list when the selected account no longer exists", async () => {
    vi.mocked(changeAccountProfile).mockRejectedValue(
      new Error("missing account"),
    );
    vi.mocked(describeApiError).mockReturnValue({
      kind: "unexpected",
      status: 404,
      message: "Conta ausente.",
    });
    const { result, onReload } = openProfileChange();

    await act(async () => result.current.confirm(input));
    expect(result.current.requiresReload).toBe(true);
    expect(result.current.error).toContain("A conta não foi encontrada");
    await act(async () => result.current.confirm(input));
    expect(changeAccountProfile).toHaveBeenCalledOnce();
    act(() => result.current.close());
    expect(onReload).toHaveBeenCalledOnce();
  });

  it.each([
    ["access-denied", 403],
    ["session-expired", 401],
  ] as const)(
    "clears the target and notifies the page after %s",
    async (kind, status) => {
      vi.mocked(changeAccountProfile).mockRejectedValueOnce(new Error(kind));
      vi.mocked(describeApiError).mockReturnValue({
        kind,
        status,
        message: "Operação indisponível.",
      });
      const { result, onDenied, onSuccess } = openProfileChange();

      await act(async () => result.current.confirm(input));

      expect(onDenied).toHaveBeenCalledWith("Operação indisponível.");
      expect(onSuccess).not.toHaveBeenCalled();
      expect(result.current.target).toBeNull();
      expect(result.current.returnFocusTo).toBeNull();
    },
  );

  it("allows an explicit retry after a conflict and forwards the original focus target", async () => {
    const saved = {
      previousProfileName: "Porteiro",
      currentProfileName: "Vigilante",
      authenticationMethod: "Google",
      temporaryCredential: null,
      temporaryCredentialExpiresAtUtc: null,
    } as const;
    vi.mocked(changeAccountProfile)
      .mockRejectedValueOnce(new Error("conflict"))
      .mockResolvedValueOnce(saved);
    vi.mocked(describeApiError).mockReturnValue({
      kind: "conflict",
      status: 409,
      message: "Revise a alteração.",
    });
    const { result, onSuccess, trigger } = openProfileChange();

    await act(async () => result.current.confirm(input));
    expect(result.current.requiresReload).toBe(false);
    expect(result.current.error).toBe("Revise a alteração.");
    expect(changeAccountProfile).toHaveBeenCalledOnce();

    await act(async () => result.current.confirm(input));
    expect(onSuccess).toHaveBeenCalledWith(account, saved, trigger);
    expect(result.current.target).toBeNull();
  });

  it("keeps the form open without sending an invalid reason or an unchanged profile", async () => {
    const { result } = openProfileChange();
    await act(async () => result.current.confirm({ ...input, reason: "" }));
    await act(async () =>
      result.current.confirm({ ...input, profileName: account.profileName }),
    );

    expect(changeAccountProfile).not.toHaveBeenCalled();
    expect(result.current.target).toEqual(account);
  });

  it("allows another confirmation when nothing was sent", async () => {
    vi.mocked(changeAccountProfile).mockRejectedValue(unsentRequest());
    vi.mocked(describeApiError).mockReturnValue({
      kind: "network",
      status: 401,
      message: "O pedido não foi feito.",
    });
    const { result } = openProfileChange();
    await act(async () => result.current.confirm(input));
    expect(result.current.error).toBe("O pedido não foi feito.");
    expect(result.current.requiresReload).toBe(false);
    await act(async () => result.current.confirm(input));
    expect(changeAccountProfile).toHaveBeenCalledTimes(2);
  });
});
