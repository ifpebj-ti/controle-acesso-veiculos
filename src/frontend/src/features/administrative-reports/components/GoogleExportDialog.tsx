import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { Button } from "../../../components/ui/Button";
import { describeApiError } from "../../../services/api-errors";
import { CorrectionDialog } from "../../access-corrections/CorrectionDialog";
import { GoogleBrandIcon } from "../../authentication/components/GoogleBrandIcon";
import {
  describeReportSelection,
  type ReportSelection,
} from "../model/exportConfirmation";
import { startReportExportConfirmation } from "../services/administrativeReportsService";
import {
  UnsafeAuthorizationUrlError,
  forgetGooglePass,
  goToGoogle,
} from "../utils/googleAuthorization";

// Long enough for a slow connection. The window is released if the browser never leaves the page.
const navigationTimeoutMs = 15_000;

function describeStartError(error: unknown) {
  if (error instanceof UnsafeAuthorizationUrlError) {
    return "O endereço recebido não é do Google. Por segurança, ele não foi aberto. Avise o Administrador.";
  }
  const { kind, message } = describeApiError(error);
  if (kind === "conflict") {
    return "Não é possível confirmar pelo Google agora. Feche esta janela e tente de novo. Se continuar, avise o Administrador.";
  }
  return kind === "unexpected"
    ? "Não foi possível abrir o Google agora. Tente novamente."
    : message;
}

export function GoogleExportDialog({
  accountEmail,
  onClose,
  returnFocusTo,
  selection,
}: {
  accountEmail: string;
  onClose: () => void;
  returnFocusTo: HTMLElement | null;
  selection: ReportSelection;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const busyRef = useRef(false);
  const navigationTimerRef = useRef<number | undefined>(undefined);
  const continueRef = useRef<HTMLButtonElement>(null);
  const report = describeReportSelection(selection);

  useEffect(() => {
    // Back from Google with this same page kept by the browser.
    function resume(event: PageTransitionEvent) {
      if (!event.persisted || !busyRef.current) return;
      window.clearTimeout(navigationTimerRef.current);
      busyRef.current = false;
      forgetGooglePass();
      setBusy(false);
      setMessage("A confirmação no Google não foi concluída.");
    }
    window.addEventListener("pageshow", resume);
    return () => {
      window.removeEventListener("pageshow", resume);
      window.clearTimeout(navigationTimerRef.current);
    };
  }, []);

  useLayoutEffect(() => {
    if (!busy && message) continueRef.current?.focus();
  }, [busy, message]);

  function close() {
    if (busyRef.current) return;
    if (navigationTimerRef.current !== undefined) forgetGooglePass();
    onClose();
  }

  async function start() {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setMessage(null);
    try {
      const { authorizationUrl } = await startReportExportConfirmation(
        selection.filters,
        selection.kind,
      );
      goToGoogle(authorizationUrl);
      // The address keeps the pending status, because a slow navigation may still finish.
      navigationTimerRef.current = window.setTimeout(() => {
        busyRef.current = false;
        setMessage("O Google não abriu. Verifique a internet e tente de novo.");
        setBusy(false);
      }, navigationTimeoutMs);
    } catch (error) {
      busyRef.current = false;
      setMessage(describeStartError(error));
      setBusy(false);
    }
  }

  return (
    <CorrectionDialog
      className="sm:max-w-lg!"
      closeLabel="Fechar"
      onClose={close}
      returnFocusTo={returnFocusTo}
      title="Baixar PDF"
    >
      <dl className="mt-5 grid gap-x-4 gap-y-3 text-base sm:grid-cols-[6rem_1fr]">
        <Detail label="Relatório">
          {report.name}
          <span className="block text-sm font-normal text-text-muted">
            {report.sheet}
          </span>
        </Detail>
        <Detail label="Período">{report.period}</Detail>
        <Detail label="Filtros">
          {report.filters.length === 0
            ? "Nenhum"
            : report.filters.map((filter) => (
                <span className="block" key={filter}>
                  {filter}
                </span>
              ))}
        </Detail>
      </dl>
      <p className="mt-5 leading-6 text-text">
        O Google vai pedir para escolher a conta. Escolha{" "}
        <strong className="break-words">{accountEmail}</strong>. Depois você
        volta para esta tela e o download começa.
      </p>
      <div
        aria-atomic="true"
        aria-live="assertive"
        className={
          message ? "mt-4 text-sm font-semibold text-danger-text" : undefined
        }
      >
        {message}
      </div>
      <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button disabled={busy} onClick={close} variant="secondary">
          Cancelar
        </Button>
        <Button
          aria-busy={busy}
          disabled={busy}
          onClick={() => void start()}
          ref={continueRef}
        >
          <GoogleBrandIcon />
          {busy ? "Abrindo o Google…" : "Continuar com o Google"}
        </Button>
      </div>
    </CorrectionDialog>
  );
}

function Detail({
  children,
  label,
}: {
  children: React.ReactNode;
  label: string;
}) {
  return (
    <>
      <dt className="text-text-muted max-sm:-mb-3">{label}</dt>
      <dd className="min-w-0 break-words font-semibold text-text">
        {children}
      </dd>
    </>
  );
}
