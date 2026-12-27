import { useCallback, useEffect, useRef, useState } from "react";

import { toCampusInput } from "../../../lib/campusTime";
import { describeApiError } from "../../../services/api-errors";
import { normalizeVehiclePlate } from "../../vehicle-plates/vehiclePlate";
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
  /** Kept when the closure has to be confirmed again. */
  closureValues: ExceptionalClosureFormValues;
}

const startWith = (plate: string): PlateState => ({
  closureValues: suggestedClosure,
  lookup: "idle",
  message: null,
  plate,
  record: null,
});

interface ForgottenExitOptions {
  /** What the chosen suggestion says. Undefined for a typed plate. */
  knownOpen: boolean | undefined;
  /** Must be stable. `acted` is false when only a consultation found it out. */
  onReleased: (plate: string, acted: boolean) => void;
  /** Complete and normalized, or empty while it is being typed. */
  plate: string;
}

/** A vehicle back at the gate whose previous exit nobody registered. */
export function useForgottenExit({
  knownOpen,
  onReleased,
  plate,
}: ForgottenExitOptions) {
  const [state, setState] = useState(() => startWith(plate));
  const [selection, setSelection] = useState<{
    record: AccessRecord;
    trigger: HTMLElement;
  } | null>(null);
  const sequence = useRef(0);

  // Another plate never inherits the warning or the message of the previous one.
  if (state.plate !== plate) setState(startWith(plate));

  const update = useCallback(
    (change: Partial<PlateState>) =>
      setState((current) =>
        current.plate === plate ? { ...current, ...change } : current,
      ),
    [plate],
  );

  /** Undefined without an answer, or when a newer question replaced this one. */
  const consult = useCallback(
    async (
      describe: (record: AccessRecord | null) => string | null = () => null,
      acted = false,
    ) => {
      const request = ++sequence.current;
      try {
        const records = await listOpenAccessRecords();
        if (request !== sequence.current) return undefined;
        const record =
          records.find((item) => normalizeVehiclePlate(item.plate) === plate) ??
          null;
        const message = describe(record);
        update({ lookup: "idle", record, ...(message && { message }) });
        if (!record) onReleased(plate, acted);
        return record;
      } catch {
        if (request === sequence.current) update({ lookup: "failed" });
        return undefined;
      }
    },
    [onReleased, plate, update],
  );

  useEffect(() => {
    if (!plate || knownOpen === false) return;
    let active = true;
    void Promise.resolve().then(() => {
      if (active)
        void consult((record) =>
          knownOpen && !record
            ? "Este veículo não consta mais dentro do campus. Continue a entrada."
            : null,
        );
    });
    return () => {
      active = false;
      sequence.current += 1;
    };
  }, [consult, knownOpen, plate]);

  async function retry() {
    if (state.lookup === "loading") return;
    update({ lookup: "loading", message: null });
    await consult(
      (record) =>
        record
          ? null
          : "A saída deste veículo já está registrada. Continue a entrada.",
      true,
    );
  }

  async function close(input: ExceptionallyCloseAccessRecordInput) {
    if (!selection) throw new Error("There is no access to close.");
    const { record } = selection;
    try {
      const closed = await exceptionallyCloseAccessRecord(record.id, input);
      // An older consultation still has this access as open.
      sequence.current += 1;
      update({
        lookup: "idle",
        message: `Saída esquecida de ${record.plate} registrada. Continue a entrada.`,
        record: null,
      });
      onReleased(plate, true);
      return closed;
    } catch (error) {
      const { status = 0 } = describeApiError(error);
      const changedByOthers = status === 404 || status === 409;
      // A plain refusal is explained in the dialog, with the fields in place.
      if (status >= 400 && status < 500 && !changedByOthers) throw error;

      // The exit may be registered already, so ask before anyone repeats it.
      update({
        closureValues: {
          observation: input.observation,
          observedExitAtLocal: input.observedExitAtUtc
            ? toCampusInput(input.observedExitAtUtc)
            : "",
          reason: input.reason,
        },
      });
      await consult((current) => {
        if (!current)
          return changedByOthers
            ? "Outra pessoa já registrou a saída deste veículo. Continue a entrada."
            : "A saída deste veículo já está registrada. Continue a entrada.";
        return changedByOthers || current.id !== record.id
          ? "O registro deste veículo mudou. Confira os dados abaixo."
          : "A saída não foi registrada. Tente de novo.";
      }, true);
      setSelection(null);
      throw error;
    }
  }

  return {
    ...state,
    close,
    closeDialog: () => setSelection(null),
    consult,
    isOpen: Boolean(plate) && (state.record !== null || knownOpen === true),
    openDialog: (trigger: HTMLElement) => {
      if (state.record && state.lookup === "idle")
        setSelection({ record: state.record, trigger });
    },
    retry,
    selection,
  };
}

export type ForgottenExit = ReturnType<typeof useForgottenExit>;
