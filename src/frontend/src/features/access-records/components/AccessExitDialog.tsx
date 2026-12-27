import { useEffect, useRef } from "react";

import { ActionFeedback } from "../../../components/ui/ActionFeedback";
import { Button } from "../../../components/ui/Button";
import type { AccessRecord } from "../types";

interface AccessExitDialogProps {
  errorMessage: string | null;
  onCancel: () => void;
  onConfirm: () => void;
  pending: boolean;
  record: AccessRecord;
  returnFocusTo: HTMLElement | null;
}

export function AccessExitDialog({
  errorMessage,
  onCancel,
  onConfirm,
  pending,
  record,
  returnFocusTo,
}: AccessExitDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef(onCancel);
  const pendingRef = useRef(pending);

  useEffect(() => {
    cancelRef.current = onCancel;
    pendingRef.current = pending;
  }, [onCancel, pending]);

  useEffect(() => {
    const dialogElement = dialogRef.current;
    cancelButtonRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        if (!pendingRef.current) {
          event.preventDefault();
          cancelRef.current();
        }
        return;
      }

      if (event.key !== "Tab") return;
      const controls = dialogRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
      );
      if (!controls?.length) return;

      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.requestAnimationFrame(() => {
        if (dialogElement?.isConnected) return;
        if (returnFocusTo?.isConnected) returnFocusTo.focus();
      });
    };
  }, [returnFocusTo]);

  function confirm() {
    onConfirm();
  }

  return (
    <div className="fixed inset-0 z-50 grid items-end bg-overlay p-0 sm:items-center sm:p-6">
      <div
        aria-describedby="access-exit-description"
        aria-labelledby="access-exit-title"
        aria-modal="true"
        className="w-full rounded-t-xl border border-line bg-surface p-5 shadow-xl sm:mx-auto sm:max-w-lg sm:rounded-xl sm:p-7"
        ref={dialogRef}
        role="dialog"
      >
        <p className="text-xs font-bold text-brand-dark">Conferência manual</p>
        <h2
          className="mt-2 text-3xl font-bold text-text"
          id="access-exit-title"
        >
          Registrar saída?
        </h2>
        <p
          className="mt-4 text-sm leading-6 text-ink-soft"
          id="access-exit-description"
        >
          Confirme a saída do veículo <strong>{record.plate}</strong>, conduzido
          por <strong>{record.driverName}</strong>.
        </p>

        <ActionFeedback
          className="mt-4"
          focusOnChange
          message={errorMessage}
          tone="error"
        />

        <div className="mt-6 flex flex-col-reverse gap-3 border-t border-line pt-5 sm:flex-row sm:justify-end">
          <Button
            disabled={pending}
            onClick={onCancel}
            ref={cancelButtonRef}
            type="button"
            variant="secondary"
          >
            Cancelar
          </Button>
          <Button disabled={pending} onClick={confirm} type="button">
            {pending ? "Registrando saída…" : "Confirmar saída"}
          </Button>
        </div>
      </div>
    </div>
  );
}
