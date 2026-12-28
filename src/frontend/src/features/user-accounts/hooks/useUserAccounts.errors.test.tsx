import { act, renderHook, waitFor } from "@testing-library/react";
import { AxiosError, CanceledError } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { api } from "../../../services/api";
import { checkTimeoutMs } from "../../../services/writeOutcome";
import type { UserAccount } from "../types";
import { useUserAccounts } from "./useUserAccounts";

vi.mock("../../../services/api", () => ({
  api: { delete: vi.fn(), get: vi.fn(), post: vi.fn() },
}));
const confirm = vi.hoisted(() => vi.fn());
vi.mock("../../../components/ui/confirmationContext", () => ({
  useConfirmation: () => confirm,
}));

const emptyPage = {
  items: [],
  page: 1,
  pageSize: 25,
  totalCount: 0,
  totalPages: 0,
};

describe("account query error feedback", () => {
  beforeEach(() => vi.clearAllMocks());

  it("rejects an invalid HTTP response without blaming the network or accepting invalid items", async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: { ...emptyPage, items: [{ id: "invalid-fixture" }] },
    });
    const { result } = renderHook(() => useUserAccounts());
    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(result.current.page).toBeNull();
    expect(result.current.errorMessage).not.toMatch(
      /Verifique a rede|invalid-fixture/,
    );
    expect(result.current.errorMessage).toBeTruthy();
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  it("keeps genuine transport feedback distinct", async () => {
    vi.mocked(api.get).mockRejectedValue(
      new AxiosError("fixture", "ERR_NETWORK"),
    );
    const { result } = renderHook(() => useUserAccounts());
    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(result.current.errorMessage).toContain("Verifique a rede");
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  it("does not turn a deliberate cancellation into a connection error", async () => {
    vi.mocked(api.get).mockRejectedValue(
      new CanceledError("private-fixture-reason"),
    );
    const { result } = renderHook(() => useUserAccounts());
    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(result.current.errorMessage).toBe("A solicitação foi cancelada.");
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  it("ignores an obsolete cancellation after a newer filter result without repeating queries", async () => {
    let cancelFirst!: (reason: unknown) => void;
    vi.mocked(api.get)
      .mockReturnValueOnce(
        new Promise((_resolve, reject) => {
          cancelFirst = reject;
        }),
      )
      .mockResolvedValueOnce({ data: emptyPage });
    const { result } = renderHook(() => useUserAccounts());
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(1));
    act(() =>
      result.current.setDraft({
        ...result.current.draft,
        search: "filtro fictício",
      }),
    );
    act(() => result.current.applyFilters());
    await waitFor(() => expect(result.current.status).toBe("ready"));
    await act(async () => cancelFirst(new CanceledError("obsolete-fixture")));
    expect(result.current.status).toBe("ready");
    expect(result.current.page).toEqual({ ...emptyPage, serverTime: null });
    expect(result.current.errorMessage).toBeNull();
    expect(result.current.draft.search).toBe("filtro fictício");
    expect(api.get).toHaveBeenCalledTimes(2);
    expect(api.post).not.toHaveBeenCalled();
  });
});

const account: UserAccount = {
  active: true,
  authenticationMethod: "Local",
  createdAtUtc: "2026-12-01T13:00:00Z",
  email: "conta@example.test",
  externalIdentityLinked: false,
  id: 7,
  lockedUntilUtc: null,
  name: "Conta fictícia",
  profileName: "Administrador",
  requiresPasswordChange: false,
  temporaryCredentialExpiresAtUtc: null,
  updatedAtUtc: null,
};

function httpError(status: number, data: object = {}) {
  return { isAxiosError: true, response: { status, data } };
}

async function readyAccounts() {
  const view = renderHook(useUserAccounts);
  await waitFor(() => expect(view.result.current.status).toBe("ready"));
  return view;
}

describe("account administration feedback", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(api.get).mockResolvedValue({ data: emptyPage });
  });

  it("reports HTTP 403 on a list refresh without showing the previous result", async () => {
    const { result } = await readyAccounts();
    vi.mocked(api.get).mockRejectedValueOnce(httpError(403));
    await act(async () => result.current.retry());
    expect(result.current).toMatchObject({
      page: null,
      status: "denied",
    });
    expect(result.current.errorMessage).toMatch(/permissão/i);
  });

  it("reports search-specific validation and keeps the entered search for correction", async () => {
    const { result } = await readyAccounts();
    const search = "conta fictícia";
    const validation = "Revise o termo da busca.";
    vi.mocked(api.get).mockRejectedValueOnce(
      httpError(400, { errors: { search: [validation] } }),
    );
    act(() => result.current.setDraft({ ...result.current.draft, search }));
    await act(async () => result.current.applyFilters());

    expect(result.current).toMatchObject({
      draft: { search },
      errorMessage: null,
      filterError: validation,
      status: "filter-error",
    });
    act(() =>
      result.current.setDraft({ ...result.current.draft, search: "revisado" }),
    );
    expect(result.current.filterError).toBeNull();
    expect(api.get).toHaveBeenCalledTimes(2);
  });

  it("keeps the current result when a draft exceeds the search limit", async () => {
    const { result } = await readyAccounts();
    act(() =>
      result.current.setDraft({
        ...result.current.draft,
        search: "x".repeat(255),
      }),
    );
    await act(async () => result.current.applyFilters());

    expect(result.current).toMatchObject({
      filterError: "A busca deve possuir até 254 caracteres.",
      page: emptyPage,
      status: "ready",
    });
    expect(api.get).toHaveBeenCalledOnce();
  });

  it("does not deactivate the account when confirmation is declined", async () => {
    const { result } = await readyAccounts();
    confirm.mockResolvedValueOnce(false);
    await act(async () => result.current.changeAccountState(account));

    expect(confirm).toHaveBeenCalledOnce();
    expect(api.delete).not.toHaveBeenCalled();
    expect(api.get).toHaveBeenCalledOnce();
    expect(result.current).toMatchObject({
      pendingAction: null,
      status: "ready",
    });
  });

  it.each([
    [403, "denied", 1],
    // The second search finds out whether the deactivation happened.
    [503, "ready", 2],
  ] as const)(
    "surfaces HTTP %s on deactivation and avoids duplicate or competing mutations",
    async (code, status, searches) => {
      const { result } = await readyAccounts();
      confirm.mockResolvedValue(true);
      let reject!: (error: unknown) => void;
      vi.mocked(api.delete).mockReturnValueOnce(
        new Promise((_resolve, decline) => {
          reject = decline;
        }),
      );
      act(() => result.current.openCredentialReset(account));
      let deactivation: Promise<void>;
      await act(async () => {
        deactivation = result.current.changeAccountState(account);
      });
      expect(result.current.pendingAction).toBe("desativar-7");

      await act(async () => {
        await result.current.changeAccountState(account);
        await result.current.confirmCredentialReset("Esquecimento");
        result.current.closeCredentialReset();
      });
      expect(api.delete).toHaveBeenCalledExactlyOnceWith("/users/7");
      expect(api.post).not.toHaveBeenCalled();
      expect(confirm).toHaveBeenCalledOnce();
      expect(result.current.resetTarget).toBe(account);

      await act(async () => {
        reject(httpError(code));
        await deactivation;
      });
      expect(result.current).toMatchObject({ pendingAction: null, status });
      expect(result.current.errorMessage).not.toBeNull();
      expect(api.get).toHaveBeenCalledTimes(searches);
      if (code === 403) expect(result.current.resetTarget).toBeNull();
      else expect(result.current.resetTarget).toBe(account);
    },
  );

  it("does not start credential reset for inactive or Google accounts", async () => {
    const { result } = await readyAccounts();
    act(() =>
      result.current.openCredentialReset({ ...account, active: false }),
    );
    expect(result.current.resetTarget).toBeNull();
    act(() =>
      result.current.openCredentialReset({
        ...account,
        authenticationMethod: "Google",
      }),
    );
    expect(result.current.resetTarget).toBeNull();
    await act(async () =>
      result.current.confirmCredentialReset("Esquecimento"),
    );
    expect(api.post).not.toHaveBeenCalled();
  });

  const serverTime = "2026-12-28T12:00:00Z";
  const listing = (...items: UserAccount[]) => ({
    data: { ...emptyPage, items, totalCount: items.length, totalPages: 1 },
    headers: { "x-server-time": serverTime },
  });
  const createdAtUtc = "2026-12-28T11:59:20Z";
  const noAnswer = new AxiosError("timeout", "ECONNABORTED");
  const newAccount = {
    email: account.email,
    name: account.name,
    profileName: account.profileName,
  };

  it.each([
    ["Local", /credencial temporária não chegou.*Redefinir credencial/],
    ["Google", /acesso será pelo Google/],
  ] as const)(
    "explains a created %s account whose answer was lost",
    async (authenticationMethod, message) => {
      const { result } = await readyAccounts();
      act(() =>
        result.current.setDraft({ ...result.current.draft, active: false }),
      );
      act(() => result.current.applyFilters());
      await waitFor(() => expect(result.current.status).toBe("ready"));
      act(() => result.current.openForm());
      vi.mocked(api.post).mockRejectedValueOnce(noAnswer);
      vi.mocked(api.get).mockResolvedValue(
        listing({ ...account, authenticationMethod, createdAtUtc }),
      );
      await act(async () => result.current.saveAccount(newAccount));

      expect(result.current.notice).toMatch(message);
      expect(result.current).toMatchObject({
        credentialDisclosure: null,
        draft: { search: account.email },
        formOpen: false,
        pendingAction: null,
      });
      // An inactive filter would hide the account and its way out.
      expect(result.current.draft.active).toBeUndefined();
      expect(api.post).toHaveBeenCalledOnce();
    },
  );

  it.each([
    ["older", { createdAtUtc: "2026-12-28T11:00:00Z" }],
    ["of another person", { createdAtUtc, name: "Outra Pessoa Fictícia" }],
    ["with another profile", { createdAtUtc, profileName: "Vigilante" }],
  ] as const)(
    "does not take an account that is %s for the new one",
    async (_case, change) => {
      const { result } = await readyAccounts();
      act(() => result.current.openForm());
      vi.mocked(api.post).mockRejectedValueOnce(noAnswer);
      vi.mocked(api.get).mockResolvedValue(listing({ ...account, ...change }));
      await act(async () =>
        result.current.saveAccount({ ...newAccount, profileName: "Porteiro" }),
      );
      expect(result.current.formOpen).toBe(true);
      expect(result.current.formError).toMatch(/Já existe uma conta/);
      expect(result.current.formError).not.toMatch(/Redefinir/);
    },
  );

  it("keeps the form when nobody can tell if the account was created", async () => {
    const { result } = await readyAccounts();
    act(() => result.current.openForm());
    vi.mocked(api.post).mockRejectedValueOnce(noAnswer);
    vi.mocked(api.get).mockRejectedValue(noAnswer);
    await act(async () => result.current.saveAccount(newAccount));
    expect(result.current).toMatchObject({
      formErrorTakesFocus: true,
      formOpen: true,
      pendingAction: null,
    });
    expect(result.current.formError).toMatch(/não foi possível conferir/);
    expect(api.post).toHaveBeenCalledOnce();
  });

  it.each([
    ["replaced", "2026-12-28T13:00:00Z", /A anterior não vale mais/],
    ["kept", null, /não foi trocada\. Confirme de novo/],
    ["unknown", undefined, /pode não valer mais.*Não foi possível conferir/],
  ])(
    "guides a credential reset without an answer (%s)",
    async (_case, temporaryCredentialExpiresAtUtc, message) => {
      const { result } = await readyAccounts();
      act(() => result.current.openCredentialReset(account));
      vi.mocked(api.post).mockRejectedValueOnce(noAnswer);
      if (temporaryCredentialExpiresAtUtc === undefined)
        vi.mocked(api.get).mockRejectedValue(noAnswer);
      else
        vi.mocked(api.get).mockResolvedValue(
          listing({ ...account, temporaryCredentialExpiresAtUtc }),
        );
      await act(async () =>
        result.current.confirmCredentialReset("Esquecimento"),
      );
      expect(result.current.resetError).toMatch(message);
      expect(result.current.resetTarget?.id).toBe(account.id);
      expect(api.post).toHaveBeenCalledOnce();
    },
  );

  it("finds out that the deactivation without an answer happened", async () => {
    const { result } = await readyAccounts();
    confirm.mockResolvedValue(true);
    vi.mocked(api.delete).mockRejectedValueOnce(noAnswer);
    vi.mocked(api.get).mockResolvedValue(
      listing({ ...account, active: false }),
    );
    await act(async () => result.current.changeAccountState(account));
    expect(result.current.notice).toMatch(/já está desativada/);
    expect(api.delete).toHaveBeenCalledOnce();
  });

  it("says that a credential still within its term keeps working", async () => {
    const { result } = await readyAccounts();
    const valid = {
      ...account,
      temporaryCredentialExpiresAtUtc: "2026-12-28T13:00:00Z",
    };
    act(() => result.current.openCredentialReset(valid));
    vi.mocked(api.post).mockRejectedValueOnce(noAnswer);
    vi.mocked(api.get).mockResolvedValue(listing(valid));
    await act(async () =>
      result.current.confirmCredentialReset("Esquecimento"),
    );
    expect(result.current.resetError).toMatch(/a anterior continua valendo/);
  });

  it("does not say that an expired credential still works", async () => {
    const { result } = await readyAccounts();
    const expired = {
      ...account,
      temporaryCredentialExpiresAtUtc: "2026-12-28T11:00:00Z",
    };
    act(() => result.current.openCredentialReset(expired));
    vi.mocked(api.post).mockRejectedValueOnce(noAnswer);
    vi.mocked(api.get).mockResolvedValue(listing(expired));
    await act(async () =>
      result.current.confirmCredentialReset("Esquecimento"),
    );
    expect(result.current.resetError).toMatch(/validade da anterior já/);
    expect(result.current.resetError).not.toMatch(/continua valendo/);
  });

  it.each([
    ["first", "uncertain", 0],
    ["second", "uncertain", 1],
    ["second", "confirmed", 1],
  ] as const)(
    "gives up on the %s reading after a reactivation that was %s",
    async (_case, outcome, answered) => {
      const { result } = await readyAccounts();
      act(() => result.current.goToPage(2));
      await waitFor(() => expect(result.current.status).toBe("ready"));
      act(() =>
        result.current.reactivation.open({ ...account, active: false }),
      );
      if (answered) vi.mocked(api.get).mockResolvedValueOnce(listing(account));
      vi.mocked(api.get).mockReturnValueOnce(new Promise(() => {}));
      vi.useFakeTimers();
      try {
        act(() => result.current.reactivation.close(outcome));
        expect(result.current.pendingAction).not.toBeNull();
        await act(() => vi.advanceTimersByTimeAsync(checkTimeoutMs));
      } finally {
        vi.useRealTimers();
      }
      expect(result.current.status).toBe("error");
      expect(result.current.pendingAction).toBeNull();
    },
  );
});
