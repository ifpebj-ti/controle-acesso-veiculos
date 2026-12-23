import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { selectFieldOption } from "../../../test/selectField";
import type { TemporaryCredential, UserAccount } from "../types";
import { CredentialResetDialog } from "./CredentialResetDialog";
import { TemporaryCredentialDialog } from "./TemporaryCredentialDialog";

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
const credential: TemporaryCredential = {
  temporaryCredential: "test-only-credential",
  temporaryCredentialExpiresAtUtc: "2026-12-11T12:00:00Z",
};

function renderReset({
  busy = false,
  errorMessage = null,
  returnFocusTo = null,
}: {
  busy?: boolean;
  errorMessage?: string | null;
  returnFocusTo?: HTMLElement | null;
} = {}) {
  const onCancel = vi.fn();
  const onConfirm = vi.fn();
  const view = render(
    <CredentialResetDialog
      account={account}
      busy={busy}
      errorMessage={errorMessage}
      onCancel={onCancel}
      onConfirm={onConfirm}
      returnFocusTo={returnFocusTo}
    />,
  );
  const dialog = within(
    screen.getByRole("dialog", { name: "Redefinir credencial?" }),
  );
  return { ...view, dialog, onCancel, onConfirm };
}

function renderTemporary({
  accountId,
  returnFocusTo = null,
}: {
  accountId?: number;
  returnFocusTo?: HTMLElement | null;
} = {}) {
  const onClose = vi.fn();
  const view = render(
    <TemporaryCredentialDialog
      accountId={accountId}
      accountName={account.name}
      credential={credential}
      onClose={onClose}
      returnFocusTo={returnFocusTo}
    />,
  );
  const dialog = within(
    screen.getByRole("dialog", { name: "Credencial temporária criada" }),
  );
  return { ...view, dialog, onClose };
}

describe("CredentialResetDialog", () => {
  it("requires a reason, clears its field error after selection and preserves the domain value", async () => {
    const user = userEvent.setup();
    const { dialog, onConfirm } = renderReset();
    const confirm = dialog.getByRole("button", {
      name: "Confirmar redefinição",
    });
    const reason = dialog.getByRole("combobox", {
      name: "Motivo da redefinição",
    });

    await user.click(confirm);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(reason).toBeInvalid();
    expect(reason).toHaveAccessibleDescription(
      "Selecione o motivo da redefinição.",
    );

    await selectFieldOption(user, reason, "SuspeitaComprometimento");
    expect(reason).toBeValid();
    expect(reason).not.toHaveAttribute("aria-describedby");
    await user.click(confirm);
    expect(onConfirm).toHaveBeenCalledExactlyOnceWith(
      "SuspeitaComprometimento",
    );
  });

  it("shows the API error and returns focus to the trigger when the operator closes it", async () => {
    const user = userEvent.setup();
    render(<button type="button">Redefinir</button>);
    const trigger = screen.getByRole("button", { name: "Redefinir" });
    const { dialog, onCancel, unmount } = renderReset({
      errorMessage: "A redefinição não foi confirmada.",
      returnFocusTo: trigger,
    });
    const cancel = dialog.getByRole("button", { name: "Cancelar" });
    const confirm = dialog.getByRole("button", {
      name: "Confirmar redefinição",
    });

    expect(dialog.getByRole("alert")).toHaveTextContent(
      "A redefinição não foi confirmada.",
    );
    const reason = dialog.getByRole("combobox", {
      name: "Motivo da redefinição",
    });
    expect(cancel).toHaveFocus();
    await user.tab({ shift: true });
    expect(reason).toHaveFocus();
    await user.tab({ shift: true });
    expect(confirm).toHaveFocus();
    await user.tab();
    expect(reason).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(onCancel).toHaveBeenCalledOnce();

    unmount();
    await waitFor(() => expect(trigger).toHaveFocus());
    await user.keyboard("{Escape}");
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it("blocks keyboard dismissal and controls while the request is pending", async () => {
    const user = userEvent.setup();
    const { dialog, onCancel, onConfirm } = renderReset({ busy: true });
    expect(
      dialog.getByRole("combobox", { name: "Motivo da redefinição" }),
    ).toBeDisabled();
    expect(dialog.getByRole("button", { name: "Cancelar" })).toBeDisabled();
    expect(dialog.getByRole("button", { name: "Redefinindo…" })).toBeDisabled();

    await user.tab();
    await user.keyboard("{Escape}");
    expect(onCancel).not.toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
  });
});

describe("TemporaryCredentialDialog", () => {
  it("copies only the displayed credential after explicit activation", async () => {
    const user = userEvent.setup();
    const copy = vi
      .spyOn(navigator.clipboard, "writeText")
      .mockResolvedValue(undefined);
    const { dialog } = renderTemporary();

    expect(dialog.getByText(credential.temporaryCredential)).toBeVisible();
    expect(copy).not.toHaveBeenCalled();
    await user.click(dialog.getByRole("button", { name: "Copiar credencial" }));
    expect(copy).toHaveBeenCalledExactlyOnceWith(
      credential.temporaryCredential,
    );
    expect(dialog.getByText("Credencial copiada.")).toBeVisible();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it.each(["unavailable", "rejected"] as const)(
    "keeps the credential selectable and explains manual copying when the clipboard is %s",
    async (clipboardState) => {
      const user = userEvent.setup();
      if (clipboardState === "unavailable") {
        vi.spyOn(navigator, "clipboard", "get").mockReturnValue(
          undefined as unknown as Clipboard,
        );
      } else {
        vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(
          new Error("test-only clipboard failure"),
        );
      }
      const { dialog } = renderTemporary();
      await user.click(
        dialog.getByRole("button", { name: "Copiar credencial" }),
      );

      expect(
        dialog.getByText(/Selecione a credencial e copie manualmente/),
      ).toBeVisible();
      expect(dialog.getByText(credential.temporaryCredential)).toBeVisible();
      expect(dialog.queryByText("Credencial copiada.")).not.toBeInTheDocument();
    },
  );

  it.each(["original", "replacement"] as const)(
    "wraps focus and restores it to the %s reset button after removing the credential",
    async (triggerState) => {
      const user = userEvent.setup();
      const opener = render(
        <button type="button">Redefinir credencial</button>,
      );
      const trigger = screen.getByRole("button", {
        name: "Redefinir credencial",
      });
      const { dialog, onClose, unmount } = renderTemporary({
        accountId: account.id,
        returnFocusTo: trigger,
      });
      const close = dialog.getByRole("button", {
        name: "Fechar e apagar da tela",
      });
      const copy = dialog.getByRole("button", { name: "Copiar credencial" });

      expect(close).toHaveFocus();
      await user.tab({ shift: true });
      expect(copy).toHaveFocus();
      await user.tab();
      expect(close).toHaveFocus();
      if (triggerState === "replacement") {
        opener.rerender(
          <button data-reset-account-id={account.id} key="new" type="button">
            Redefinir credencial
          </button>,
        );
      }
      await user.keyboard("{Escape}");
      expect(onClose).toHaveBeenCalledOnce();

      unmount();
      expect(
        screen.queryByText(credential.temporaryCredential),
      ).not.toBeInTheDocument();
      const target = screen.getByRole("button", {
        name: "Redefinir credencial",
      });
      await waitFor(() => expect(target).toHaveFocus());
    },
  );
});
