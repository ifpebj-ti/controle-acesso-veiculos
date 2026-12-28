import { useRef, useState } from "react";

import { formatCampusTime } from "../../../lib/campusTime";
import {
  describeApiError,
  type ApiErrorKind,
} from "../../../services/api-errors";
import { wasNotSent } from "../../../services/writeOutcome";
import { extendExitDeadline } from "../services/accessRecordsService";
import type { AccessRecord } from "../types";
import type { useOpenAccessRecords } from "./useOpenAccessRecords";

interface Feedback {
  message: string;
  /** False when the person already went on to something else. */
  takesFocus: boolean;
  tone: "error" | "success";
}

/** Answers that leave no doubt about the attempt. */
const plainRefusals: ApiErrorKind[] = [
  "access-denied",
  "rate-limited",
  "session-expired",
  "validation",
];

/** `records` come from the consultation made after the failure, if it worked. */
function describeFailure(
  error: unknown,
  record: AccessRecord,
  records: AccessRecord[] | null,
) {
  const { kind, message } = describeApiError(error);
  if (plainRefusals.includes(kind) || wasNotSent(error)) return message;

  const { exitDeadlineAtUtc, id, plate } = record;
  if (!records)
    return `Não foi possível confirmar o prazo de ${plate}. Espere a próxima consulta antes de repetir.`;
  const current = records.find((item) => item.id === id);
  if (!current) return `${plate} não está mais entre os acessos em aberto.`;
  if (!current.exitDeadlineAtUtc)
    return `${plate} não tem mais prazo de saída.`;
  return current.exitDeadlineAtUtc === exitDeadlineAtUtc
    ? `O prazo de ${plate} não mudou. Tente de novo se ainda precisar.`
    : `O prazo de ${plate} mudou e agora vai até ${formatCampusTime(current.exitDeadlineAtUtc)}.`;
}

/** Every answer is checked against a new consultation before another attempt. */
export function useExitDeadlineExtension(
  refresh: ReturnType<typeof useOpenAccessRecords>["refresh"],
) {
  const [pendingId, setPendingId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const running = useRef(false);

  /** `notice` is where the action was taken, and only there the focus moves. */
  async function extend(
    record: AccessRecord,
    minutes: number,
    notice: HTMLElement | null,
  ) {
    const { exitDeadlineAtUtc, id, plate } = record;
    if (running.current || !exitDeadlineAtUtc) return;
    running.current = true;
    setPendingId(id);
    setFeedback(null);

    const attempt = await extendExitDeadline(id, {
      expectedExitDeadlineAtUtc: exitDeadlineAtUtc,
      minutes,
    }).then(
      (extended) => ({ extended }),
      (error: unknown) => ({ error }),
    );
    const records = await refresh({ keepQueryErrorUntilSuccess: true });

    const { activeElement, body } = document;
    setFeedback({
      takesFocus:
        activeElement === null ||
        activeElement === body ||
        Boolean(notice?.contains(activeElement)),
      ...("extended" in attempt
        ? {
            message: `${plate} tem mais ${minutes} minutos, até ${formatCampusTime(attempt.extended.exitDeadlineAtUtc)}.`,
            tone: "success",
          }
        : {
            message: describeFailure(attempt.error, record, records),
            tone: "error",
          }),
    });
    setPendingId(null);
    running.current = false;
  }

  return { clear: () => setFeedback(null), extend, feedback, pendingId };
}
