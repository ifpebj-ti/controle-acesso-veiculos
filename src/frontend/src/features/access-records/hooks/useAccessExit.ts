import { useState, type ComponentProps } from "react";

import type { AccessExitDialog } from "../components/AccessExitDialog";
import type { AccessRecord } from "../types";
import type { useOpenAccessRecords } from "./useOpenAccessRecords";

/** The confirmation of a normal exit, from any place that lists open accesses. */
export function useAccessExit(
  access: Pick<
    ReturnType<typeof useOpenAccessRecords>,
    "clearOperationError" | "closeRecord" | "closingId" | "operationError"
  >,
  onClosed?: (record: AccessRecord) => void,
) {
  const [selection, setSelection] = useState<{
    record: AccessRecord;
    trigger: HTMLButtonElement;
  } | null>(null);

  function request(record: AccessRecord, trigger: HTMLButtonElement) {
    if (access.closingId !== null) return;
    access.clearOperationError();
    setSelection({ record, trigger });
  }

  function cancel() {
    if (access.closingId !== null) return;
    access.clearOperationError();
    setSelection(null);
  }

  async function confirm(record: AccessRecord) {
    if (!(await access.closeRecord(record))) return;
    onClosed?.(record);
    setSelection(null);
  }

  const dialog: ComponentProps<typeof AccessExitDialog> | null = selection && {
    errorMessage: access.operationError,
    onCancel: cancel,
    onConfirm: () => void confirm(selection.record),
    pending: access.closingId === selection.record.id,
    record: selection.record,
    returnFocusTo: selection.trigger,
  };

  return { dialog, request };
}
