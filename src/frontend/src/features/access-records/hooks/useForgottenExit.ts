import { useCallback, useEffect, useRef, useState } from "react";

import { toCampusInput } from "../../../lib/campusTime";
import { describeApiError } from "../../../services/api-errors";
import { currentInstant } from "../../../services/serverTime";
import { normalizeVehiclePlate } from "../../vehicle-plates/vehiclePlate";
import {
  announceClosure,
  closureFindings,
  listenToClosures,
} from "../model/accessClosure";
import {
  classifyOpenAccess,
  type UncertainEntry,
} from "../model/openAccessOrigin";
import type { ExceptionalClosureFormValues } from "../schemas/accessRecordSchemas";
import {
  exceptionallyCloseAccessRecord,
  listOpenAccessRecords,
} from "../services/accessRecordsService";
import type {
  AccessRecord,
  ExceptionallyCloseAccessRecordInput,
} from "../types";

const suggestedClosure: ExceptionalClosureFormValues = {
  observation:
    "Saída não registrada na hora. Percebida quando o veículo voltou à portaria.",
  // Nobody may know when the vehicle left, so the time is never suggested.
  observedExitAtLocal: "",
  reason: "RegistroDeSaidaOmitido",
};

interface PlateState {
  plate: string;
  /** The access of this plate that is still open. */
  record: AccessRecord | null;
  lookup: "idle" | "loading" | "failed";
  /** The outcome of a closure or of a new consultation. */
  message: string | null;
  messageTone: "success" | "error";
  /** The message says that nobody could check. The next answer ends that. */
  unverified: boolean;
  /** The server already answered that this plate was not on campus. */
  seenClosed: boolean;
  /** When the last consultation was answered. */
  answeredAt: number;
  /** Kept when the closure has to be confirmed again. */
  closureValues: ExceptionalClosureFormValues;
}

const startWith = (plate: string): PlateState => ({
  answeredAt: 0,
  closureValues: suggestedClosure,
  lookup: "idle",
  message: null,
  messageTone: "success",
  plate,
  record: null,
  seenClosed: false,
  unverified: false,
});

interface ForgottenExitOptions {
  /** What the chosen suggestion says. Undefined for a typed plate. */
  knownOpen: boolean | undefined;
  /** Must be stable. `acted` is false when only a consultation found it out. */
  onReleased: (plate: string, acted: boolean) => void;
  /** Complete and normalized, or empty while it is being typed. */
  plate: string;
  /** An entry is on its way, and may already be in the open list as its own. */
  submitting: boolean;
}

const alreadyClosed =
  "A saída deste veículo já está registrada. Continue a entrada.";

/** A vehicle back at the gate whose previous exit nobody registered. */
export function useForgottenExit({
  knownOpen,
  onReleased,
  plate,
  submitting,
}: ForgottenExitOptions) {
  const [state, setState] = useState(() => startWith(plate));
  const [selection, setSelection] = useState<{
    record: AccessRecord;
    trigger: HTMLElement;
  } | null>(null);
  const [attempts, setAttempts] = useState<UncertainEntry[]>([]);
  const sequence = useRef(0);
  const consulting = useRef(false);

  // Another plate never inherits the warning or the message of the previous one.
  if (state.plate !== plate) setState(startWith(plate));

  // Every change names its plate, so a late answer cannot reach another one.
  const update = useCallback(
    (
      target: string,
      change:
        Partial<PlateState> | ((current: PlateState) => Partial<PlateState>),
    ) =>
      setState((current) =>
        current.plate === target
          ? {
              ...current,
              ...(typeof change === "function" ? change(current) : change),
            }
          : current,
      ),
    [],
  );

  /** Undefined without an answer, or when a newer question replaced this one. */
  const consult = useCallback(
    async (
      target: string,
      describe: (record: AccessRecord | null) => string | null = () => null,
      acted = false,
    ) => {
      const request = ++sequence.current;
      consulting.current = true;
      try {
        const records = await listOpenAccessRecords();
        if (request !== sequence.current) return undefined;
        const record =
          records.find(
            (item) => normalizeVehiclePlate(item.plate) === target,
          ) ?? null;
        const message = describe(record);
        update(target, ({ unverified }) => ({
          answeredAt: currentInstant(),
          lookup: "idle",
          record,
          unverified: false,
          ...((message || unverified) && { message }),
          ...(!record && { seenClosed: true }),
        }));
        if (!record) {
          onReleased(target, acted);
          if (acted) announceClosure(sequence);
        }
        return record;
      } catch {
        if (request === sequence.current) update(target, { lookup: "failed" });
        return undefined;
      } finally {
        if (request === sequence.current) consulting.current = false;
      }
    },
    [onReleased, update],
  );

  useEffect(() => {
    if (!plate || knownOpen === false) return;
    let active = true;
    void Promise.resolve().then(() => {
      if (active)
        void consult(plate, (record) =>
          knownOpen && !record
            ? "Este veículo não consta mais dentro do campus. Continue a entrada."
            : null,
        );
    });
    return () => {
      active = false;
    };
  }, [consult, knownOpen, plate]);

  const isOpen =
    Boolean(plate) && (state.record !== null || knownOpen === true);

  // The answer on its way may be older than the exit registered elsewhere.
  useEffect(
    () =>
      listenToClosures(sequence, () => {
        if (plate && !submitting && (isOpen || consulting.current))
          void consult(plate, (record) =>
            record || !isOpen ? null : alreadyClosed,
          );
      }),
    [consult, isOpen, plate, submitting],
  );

  async function retry() {
    if (state.lookup === "loading") return;
    update(plate, { lookup: "loading", message: null });
    await consult(plate, (record) => (record ? null : alreadyClosed), true);
  }

  /** The form was emptied behind the dialog, so the outcome names the plate. */
  function tellEmptiedForm(message: string, messageTone: "success" | "error") {
    update("", { message, messageTone });
  }

  async function close(input: ExceptionallyCloseAccessRecordInput) {
    if (!selection) throw new Error("There is no access to close.");
    const { record } = selection;
    const target = normalizeVehiclePlate(record.plate);
    try {
      const closed = await exceptionallyCloseAccessRecord(record.id, input);
      // An older consultation still has this access as open.
      sequence.current += 1;
      update(target, {
        lookup: "idle",
        message: `Saída esquecida de ${record.plate} registrada. Continue a entrada.`,
        record: null,
        seenClosed: true,
      });
      tellEmptiedForm(
        `Saída esquecida de ${record.plate} registrada.`,
        "success",
      );
      onReleased(target, true);
      announceClosure(sequence);
      return closed;
    } catch (error) {
      const { status = 0 } = describeApiError(error);
      const changedByOthers = status === 404 || status === 409;
      // A plain refusal is explained in the dialog, with the fields in place.
      if (status >= 400 && status < 500 && !changedByOthers) throw error;

      // The exit may be registered already, so ask before anyone repeats it.
      update(target, {
        closureValues: {
          observation: input.observation,
          observedExitAtLocal: input.observedExitAtUtc
            ? toCampusInput(input.observedExitAtUtc)
            : "",
          reason: input.reason,
        },
      });
      const current = await consult(
        target,
        (found) => {
          if (!found)
            return `${closureFindings.closed(record.plate)} Continue a entrada.`;
          return found.id === record.id
            ? closureFindings.open(record.plate)
            : "O registro deste veículo mudou. Confira os dados abaixo.";
        },
        true,
      );
      const unverified = closureFindings.unverified(record.plate);
      if (current === undefined)
        // A newer answer may be on screen already, and it knows more.
        setState((latest) =>
          latest.plate === target && latest.lookup === "failed"
            ? { ...latest, message: unverified, unverified: true }
            : latest,
        );
      if (current === null)
        tellEmptiedForm(closureFindings.closed(record.plate), "success");
      else if (current?.id === record.id)
        tellEmptiedForm(closureFindings.open(record.plate), "error");
      else
        tellEmptiedForm(
          current
            ? `O registro de ${record.plate} mudou. Confira em Acessos em aberto.`
            : unverified,
          "error",
        );
      setSelection(null);
      throw error;
    }
  }

  const attempt = attempts.find((item) => item.plate === plate);
  return {
    ...state,
    close,
    closeDialog: () => setSelection(null),
    consult: () => consult(plate),
    /** After an answer, or when the person goes on to the next vehicle. */
    forgetAttempt: (target: string) =>
      setAttempts((current) => current.filter((item) => item.plate !== target)),
    isOpen,
    openDialog: (trigger: HTMLElement) => {
      if (state.record && state.lookup === "idle")
        setSelection({ record: state.record, trigger });
    },
    origin:
      state.record &&
      classifyOpenAccess(state.record, {
        answeredAt: state.answeredAt,
        attempt,
        seenClosed: state.seenClosed || knownOpen === false,
      }),
    /** The entry may have been registered, although its answer never arrived. */
    rememberAttempt: (driverName: string, startedAt: number) =>
      setAttempts((current) => {
        const previous = current.find((item) => item.plate === plate);
        return [
          ...current.filter((item) => item.plate !== plate),
          previous
            ? {
                ...previous,
                driverNames: [...previous.driverNames, driverName],
              }
            : {
                driverNames: [driverName],
                knownClosed: state.seenClosed || knownOpen === false,
                plate,
                startedAt,
              },
        ];
      }),
    retry,
    selection,
  };
}

export type ForgottenExit = ReturnType<typeof useForgottenExit>;
