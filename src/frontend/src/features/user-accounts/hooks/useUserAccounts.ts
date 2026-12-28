import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useManagedAccountReactivation } from "../reactivation/useManagedAccountReactivation";
import { useAccountProfileChange } from "./useAccountProfileChange";
import { profileLabels } from "../../authentication";

import { useConfirmation } from "../../../components/ui/confirmationContext";
import {
  describeApiError,
  getApiValidationErrors,
  type ApiErrorDescription,
} from "../../../services/api-errors";
import { returnFocus } from "../../../lib/focus";
import { plainText } from "../../../lib/plainText";
import {
  checkAfterWrite,
  mayHaveBeenSaved,
  withinCheckLimit,
} from "../../../services/writeOutcome";
import {
  createUserAccount,
  deactivateUserAccount,
  resetTemporaryCredential,
  searchUserAccounts,
  UserAccountsContractError,
} from "../services/userAccountsService";
import type {
  CredentialResetReason,
  CreateUserAccountInput,
  TemporaryCredential,
  UserAccount,
  UserAccountFilters,
  UserAccountPage,
  UserAccountServerErrors,
} from "../types";

type AccountStatus =
  "idle" | "loading" | "ready" | "error" | "denied" | "filter-error";

const initialFilters: UserAccountFilters = {
  page: 1,
  pageSize: 25,
  search: "",
};

const createFields = ["email", "name", "profileName"] as const;

function describeAccountError(error: unknown): ApiErrorDescription {
  if (error instanceof UserAccountsContractError) {
    return {
      kind: "unexpected",
      message:
        "Não foi possível confirmar os dados recebidos. Atualize a lista antes de tentar novamente.",
    };
  }
  return describeApiError(error);
}

/** Without `account` it is not there. Null when nobody could tell. */
const findAccount = (
  email: string,
  matches: (account: UserAccount) => boolean,
) =>
  checkAfterWrite(async () => {
    const { items, serverTime = null } = await searchUserAccounts({
      page: 1,
      pageSize: 100,
      search: email,
    });
    return { account: items.find(matches), serverTime };
  });

/** More than the wait for the write and for the consultation together. */
const justCreatedMs = 2 * 60_000;

interface CredentialDisclosure {
  accountId?: number;
  accountName: string;
  credential: TemporaryCredential;
  returnFocusTo: HTMLElement | null;
}

function createFieldErrors(error: unknown) {
  const errors = getApiValidationErrors(error);
  return Object.fromEntries(
    createFields.flatMap((field) =>
      errors[field] ? [[field, errors[field]]] : [],
    ),
  ) as UserAccountServerErrors;
}

export function useUserAccounts() {
  const confirmAction = useConfirmation();
  const requestId = useRef(0);
  const [draft, setDraft] = useState<UserAccountFilters>(initialFilters);
  const [applied, setApplied] = useState<UserAccountFilters>(initialFilters);
  const [page, setPage] = useState<UserAccountPage | null>(null);
  const [status, setStatus] = useState<AccountStatus>("loading");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [filterError, setFilterError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [formReturnFocusTo, setFormReturnFocusTo] =
    useState<HTMLElement | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [formErrorTakesFocus, setFormErrorTakesFocus] = useState(false);
  const [serverErrors, setServerErrors] = useState<UserAccountServerErrors>({});
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [credentialDisclosure, setCredentialDisclosure] =
    useState<CredentialDisclosure | null>(null);
  const [resetTarget, setResetTarget] = useState<UserAccount | null>(null);
  const [resetReturnFocusTo, setResetReturnFocusTo] =
    useState<HTMLElement | null>(null);
  const [resetError, setResetError] = useState<string | null>(null);

  function clearSensitiveTransientState() {
    setCredentialDisclosure(null);
    setResetTarget(null);
    setResetError(null);
    setResetReturnFocusTo(null);
    setFormOpen(false);
    setFormError(null);
    setServerErrors({});
    setFormReturnFocusTo(null);
  }

  const load = useCallback(
    async (
      filters: UserAccountFilters,
      persistedMessage?: string,
      reconcilePage = false,
    ) => {
      const currentRequest = ++requestId.current;
      setStatus("loading");
      setPage(null);
      setErrorMessage(null);
      setFilterError(null);
      if (!persistedMessage) setNotice(null);
      try {
        // After a write, the buttons stay locked until the last read ends.
        const read = (wanted: UserAccountFilters) =>
          persistedMessage || reconcilePage
            ? withinCheckLimit(searchUserAccounts(wanted))
            : searchUserAccounts(wanted);
        let result = await read(filters);
        if (requestId.current !== currentRequest) return;
        const lastPage = Math.max(1, result.totalPages);
        if (reconcilePage && filters.page > lastPage) {
          const corrected = { ...filters, page: lastPage };
          setApplied(corrected);
          setDraft((current) => ({ ...current, page: lastPage }));
          result = await read(corrected);
          if (requestId.current !== currentRequest) return;
        }
        setPage(result);
        setStatus("ready");
        if (persistedMessage) setNotice(persistedMessage);
      } catch (error) {
        if (requestId.current !== currentRequest) return;
        const description = describeAccountError(error);
        const validationErrors = getApiValidationErrors(error);
        if (description.kind === "validation" && validationErrors.search) {
          setFilterError(validationErrors.search);
          setStatus("filter-error");
          return;
        }
        setStatus(description.kind === "access-denied" ? "denied" : "error");
        setErrorMessage(
          persistedMessage
            ? `${persistedMessage} Porém, não foi possível atualizar a lista. Tente recarregar sem repetir a operação.`
            : description.message,
        );
        setNotice(null);
      }
    },
    [],
  );

  useEffect(() => {
    const currentRequest = ++requestId.current;
    void searchUserAccounts(initialFilters)
      .then((result) => {
        if (requestId.current !== currentRequest) return;
        setPage(result);
        setStatus("ready");
      })
      .catch((error: unknown) => {
        if (requestId.current !== currentRequest) return;
        const description = describeAccountError(error);
        setStatus(description.kind === "access-denied" ? "denied" : "error");
        setErrorMessage(description.message);
      });
    return () => {
      requestId.current += 1;
    };
  }, []);

  function updateDraft(next: UserAccountFilters) {
    setDraft(next);
    setFilterError(null);
  }

  function applyFilters() {
    if (draft.search.trim().length > 254) {
      setFilterError("A busca deve possuir até 254 caracteres.");
      return;
    }
    const next = { ...draft, page: 1 };
    setApplied(next);
    setDraft(next);
    void load(next);
  }

  function clearFilters() {
    setApplied(initialFilters);
    setDraft(initialFilters);
    setFilterError(null);
    void load(initialFilters);
  }

  function goToPage(nextPage: number) {
    const next = { ...applied, page: nextPage };
    setApplied(next);
    setDraft((current) => ({ ...current, page: nextPage }));
    void load(next);
  }

  function openForm(trigger?: HTMLElement | null) {
    if (pendingAction || status !== "ready") return;
    setNotice(null);
    setErrorMessage(null);
    setFormError(null);
    setServerErrors({});
    setFormReturnFocusTo(trigger ?? null);
    setFormOpen(true);
  }

  function closeForm() {
    if (pendingAction) return;
    setFormOpen(false);
    setFormError(null);
    setServerErrors({});
    setFormReturnFocusTo(null);
  }

  function clearServerError(field: keyof UserAccountServerErrors) {
    setServerErrors((current) => {
      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  /** Nothing is sent again: only what a new consultation shows is told. */
  async function checkCreation({
    email,
    name,
    profileName,
  }: CreateUserAccountInput) {
    const answer = await findAccount(
      email,
      (account) => account.email.toLowerCase() === email.toLowerCase(),
    );
    const found = answer?.account;
    const isTheNewOne =
      found &&
      found.active &&
      found.profileName === profileName &&
      plainText(found.name) === plainText(name) &&
      answer.serverTime !== null &&
      answer.serverTime - Date.parse(found.createdAtUtc) < justCreatedMs;
    if (!isTheNewOne) {
      setFormErrorTakesFocus(true);
      setFormError(
        found
          ? "Já existe uma conta com este e-mail. Procure o e-mail na lista e confira de quem ela é."
          : answer
            ? `A conta de ${name} não consta no sistema. Confira os dados e crie de novo.`
            : `A conta de ${name} pode ter sido criada, mas não foi possível conferir. Verifique a rede e procure o e-mail na lista antes de criar de novo.`,
      );
      return;
    }
    setFormReturnFocusTo(null);
    setFormOpen(false);
    // Show the account, because the way to a new credential is on its row.
    const filters = {
      page: 1,
      pageSize: applied.pageSize,
      search: found.email,
    };
    setApplied(filters);
    setDraft(filters);
    await load(
      filters,
      found.authenticationMethod === "Google"
        ? `A conta de ${name} está criada. O acesso será pelo Google, sem senha local.`
        : `A conta de ${name} está criada, mas a credencial temporária não chegou a esta tela e não pode ser exibida de novo. Use “Redefinir credencial” nesta conta para gerar outra.`,
    );
  }

  /** A credential is shown only once, so a lost one is replaced by another. */
  async function checkCredentialReset(account: UserAccount) {
    const answer = await findAccount(
      account.email,
      ({ id }) => id === account.id,
    );
    const found = answer?.account;
    const expiresAt = found?.temporaryCredentialExpiresAtUtc;
    const replaced =
      Boolean(expiresAt) &&
      expiresAt !== account.temporaryCredentialExpiresAtUtc;
    const serverTime = answer?.serverTime ?? null;
    // Without the server time, nothing is said about a temporary credential.
    const previous = !expiresAt
      ? ", e a anterior continua valendo"
      : serverTime === null
        ? ""
        : Date.parse(expiresAt) > serverTime
          ? ", e a anterior continua valendo"
          : ", e a validade da anterior já terminou";
    if (found) setResetTarget(found);
    setResetError(
      !found
        ? `A credencial de ${account.name} pode ter sido trocada, e a anterior pode não valer mais. Não foi possível conferir. Verifique a rede e confirme de novo para gerar outra.`
        : replaced
          ? `A credencial de ${account.name} foi trocada, mas a nova não chegou a esta tela e não pode ser exibida de novo. A anterior não vale mais. Confirme de novo para gerar outra.`
          : `A credencial de ${account.name} não foi trocada${previous}. Confirme de novo para gerar outra.`,
    );
  }

  async function checkDeactivation(
    { email, id, name }: UserAccount,
    trigger: Element | null,
  ) {
    const answer = await findAccount(email, (account) => account.id === id);
    const found = answer?.account;
    if (found && !found.active) {
      await load(
        applied,
        `A conta de ${name} já está desativada, por você ou por outra pessoa.`,
      );
      return;
    }
    setErrorMessage(
      found
        ? `A conta de ${name} continua ativa. Tente desativar de novo.`
        : `A conta de ${name} pode ter sido desativada, mas não foi possível conferir. Verifique a rede e consulte a lista antes de tentar de novo.`,
    );
    flushSync(() => setPendingAction(null));
    returnFocus(trigger);
  }

  async function saveAccount(input: CreateUserAccountInput) {
    if (!formOpen || pendingAction) return;
    setPendingAction("create");
    setFormErrorTakesFocus(false);
    setNotice(null);
    setErrorMessage(null);
    setFormError(null);
    setServerErrors({});
    try {
      const created = await createUserAccount(input);
      if (
        created.temporaryCredential &&
        created.temporaryCredentialExpiresAtUtc
      ) {
        setCredentialDisclosure({
          accountId: created.id,
          accountName: input.name,
          credential: {
            temporaryCredential: created.temporaryCredential,
            temporaryCredentialExpiresAtUtc:
              created.temporaryCredentialExpiresAtUtc,
          },
          returnFocusTo: formReturnFocusTo,
        });
      }
      setFormReturnFocusTo(null);
      setFormOpen(false);
      await load(
        applied,
        created.authenticationMethod === "Google"
          ? "Conta criada com sucesso. O acesso será pelo Google, sem senha local."
          : "Conta criada com sucesso.",
      );
    } catch (error) {
      const description = describeAccountError(error);
      const fieldErrors = createFieldErrors(error);
      if (description.kind === "access-denied") {
        clearSensitiveTransientState();
        setStatus("denied");
        setErrorMessage(description.message);
      } else if (mayHaveBeenSaved(description)) {
        await checkCreation(input);
      } else {
        setServerErrors(fieldErrors);
        setFormError(
          Object.keys(fieldErrors).length > 0
            ? "Revise os campos destacados."
            : description.message,
        );
      }
    } finally {
      setPendingAction(null);
    }
  }

  function closeCredentialDisclosure() {
    setCredentialDisclosure(null);
  }

  function openCredentialReset(
    account: UserAccount,
    trigger?: HTMLElement | null,
  ) {
    if (
      pendingAction ||
      status !== "ready" ||
      !account.active ||
      account.authenticationMethod === "Google"
    )
      return;
    setResetError(null);
    setResetReturnFocusTo(trigger ?? null);
    setResetTarget(account);
  }

  function closeCredentialReset() {
    if (pendingAction) return;
    setResetError(null);
    setResetTarget(null);
    setResetReturnFocusTo(null);
  }

  async function confirmCredentialReset(reason: CredentialResetReason) {
    if (!resetTarget || pendingAction) return;
    const account = resetTarget;
    setPendingAction(`reset-${account.id}`);
    setResetError(null);
    setNotice(null);
    setErrorMessage(null);
    try {
      const credential = await resetTemporaryCredential(account.id, reason);
      setResetTarget(null);
      setCredentialDisclosure({
        accountId: account.id,
        accountName: account.name,
        credential,
        returnFocusTo: resetReturnFocusTo,
      });
      setResetReturnFocusTo(null);
      await load(
        applied,
        `Credencial de ${account.name} redefinida com sucesso.`,
      );
    } catch (error) {
      const description = describeAccountError(error);
      if (description.kind === "access-denied") {
        clearSensitiveTransientState();
        setStatus("denied");
        setErrorMessage(description.message);
      } else if (mayHaveBeenSaved(description)) {
        await checkCredentialReset(account);
      } else {
        setResetError(
          description.status === 404
            ? "A conta não foi encontrada. Atualize a lista antes de tentar novamente."
            : description.message,
        );
      }
    } finally {
      setPendingAction(null);
    }
  }

  const reactivation = useManagedAccountReactivation({
    pendingAction,
    ready: status === "ready",
    loading: status === "loading",
    setPendingAction,
    onReload: (message) => load(applied, message, true),
    onOpen: () => {
      setNotice(null);
      setErrorMessage(null);
    },
  });

  async function changeAccountState(
    account: UserAccount,
    trigger?: HTMLElement | null,
  ) {
    if (pendingAction) return;
    if (!account.active) {
      reactivation.open(account, trigger ?? null);
      return;
    }
    const action = account.active ? "desativar" : "reativar";
    const confirmed = await confirmAction({
      confirmLabel: account.active ? "Desativar conta" : "Reativar conta",
      description: account.active
        ? `A conta de ${account.name} perderá o acesso ao sistema. O histórico e a autoria serão preservados.`
        : `A conta de ${account.name} voltará a acessar o sistema conforme o perfil cadastrado.`,
      title: account.active ? "Desativar conta?" : "Reativar conta?",
      tone: account.active ? "danger" : "positive",
    });
    if (!confirmed) return;

    setPendingAction(`${action}-${account.id}`);
    setNotice(null);
    setErrorMessage(null);
    try {
      await deactivateUserAccount(account.id);
      await load(
        applied,
        `Conta de ${account.name} ${account.active ? "desativada" : "reativada"} com sucesso.`,
      );
    } catch (error) {
      const description = describeAccountError(error);
      if (description.kind === "access-denied") {
        clearSensitiveTransientState();
        setStatus("denied");
      }
      if (mayHaveBeenSaved(description))
        await checkDeactivation(account, trigger ?? null);
      else setErrorMessage(description.message);
    } finally {
      setPendingAction(null);
    }
  }

  const profileChange = useAccountProfileChange({
    pendingAction,
    ready: status === "ready",
    setPendingAction,
    onReload: () => void load(applied),
    onDenied: (message) => {
      clearSensitiveTransientState();
      setStatus("denied");
      setErrorMessage(message);
    },
    onSuccess: async (account, result, trigger) => {
      setNotice(null);
      if (
        result.temporaryCredential &&
        result.temporaryCredentialExpiresAtUtc
      ) {
        setCredentialDisclosure({
          accountId: account.id,
          accountName: account.name,
          credential: {
            temporaryCredential: result.temporaryCredential,
            temporaryCredentialExpiresAtUtc:
              result.temporaryCredentialExpiresAtUtc,
          },
          returnFocusTo: trigger,
        });
      }
      await load(
        applied,
        `Perfil alterado para ${profileLabels[result.currentProfileName]}. As sessões anteriores da conta foram encerradas.`,
      );
    },
  });

  return {
    reactivation,
    profileChange,
    applyFilters,
    changeAccountState,
    closeCredentialDisclosure,
    closeCredentialReset,
    clearFilters,
    clearServerError,
    closeForm,
    draft,
    errorMessage,
    filterError,
    formError,
    formErrorTakesFocus,
    formOpen,
    credentialDisclosure,
    goToPage,
    notice,
    openCredentialReset,
    openForm,
    page,
    pendingAction,
    retry: () => void load(applied),
    saveAccount,
    confirmCredentialReset,
    resetError,
    resetReturnFocusTo,
    resetTarget,
    serverErrors,
    setDraft: updateDraft,
    setNotice,
    status,
  };
}
