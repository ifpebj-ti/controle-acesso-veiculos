import { useCallback, useEffect, useRef, useState } from "react";

import { describeApiError } from "../../../services/api-errors";
import { announceClosure, listenToClosures } from "../model/accessClosure";
import {
  closeAccessRecord,
  exceptionallyCloseAccessRecord,
  readOpenAccess,
} from "../services/accessRecordsService";
import type {
  AccessRecord,
  ExceptionallyCloseAccessRecordInput,
} from "../types";

export type OpenAccessRequestStatus = "loading" | "ready" | "error" | "denied";

interface RefreshOptions {
  exitPlate?: string;
  preserveRecords?: boolean;
  keepQueryErrorUntilSuccess?: boolean;
}

export function useOpenAccessRecords() {
  const [records, setRecords] = useState<AccessRecord[]>([]);
  const [status, setStatus] = useState<OpenAccessRequestStatus>("loading");
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [serverTime, setServerTime] = useState<number | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<Date | null>(null);
  const [queryError, setQueryError] = useState<string | null>(null);
  const [operationError, setOperationError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [closingId, setClosingId] = useState<number | null>(null);
  const [closingOperation, setClosingOperation] = useState<
    "normal" | "exceptional" | null
  >(null);
  const requestSequence = useRef(0);
  const latestRequest = useRef<{
    id: number;
    result: Promise<AccessRecord[] | null>;
  } | null>(null);
  const hasSuccessfulResponse = useRef(false);
  const closingRef = useRef(false);

  const read = useCallback(async (options: RefreshOptions) => {
    const preserveRecords =
      options.preserveRecords ?? hasSuccessfulResponse.current;
    const requestId = ++requestSequence.current;
    const readByNewest = () =>
      latestRequest.current?.id === requestId
        ? null
        : (latestRequest.current?.result ?? null);

    if (!options.keepQueryErrorUntilSuccess) setQueryError(null);
    if (preserveRecords) {
      setIsRefreshing(true);
    } else {
      setStatus("loading");
      setRecords([]);
    }

    try {
      const snapshot = await readOpenAccess();
      if (requestId !== requestSequence.current) return readByNewest();

      setRecords(snapshot.records);
      setServerTime(snapshot.serverTime);
      setLastUpdatedAt(new Date());
      setQueryError(null);
      setStatus("ready");
      hasSuccessfulResponse.current = true;
      return snapshot.records;
    } catch (error) {
      if (requestId !== requestSequence.current) return readByNewest();

      const description = describeApiError(error);
      if (description.kind === "access-denied") {
        hasSuccessfulResponse.current = false;
        setRecords([]);
        setLastUpdatedAt(null);
        setStatus("denied");
        setQueryError(description.message);
        return null;
      }

      if (preserveRecords) {
        const context = options.exitPlate
          ? `A saída de ${options.exitPlate} foi registrada, mas não foi possível atualizar a lista.`
          : "Não foi possível atualizar a lista.";
        setQueryError(
          `${context} Os dados exibidos podem estar desatualizados. Tente novamente sem repetir a saída.`,
        );
        setStatus("ready");
      } else {
        setRecords([]);
        setStatus("error");
        setQueryError(description.message);
      }
      return null;
    } finally {
      if (requestId === requestSequence.current) setIsRefreshing(false);
    }
  }, []);

  /** The records of the newest consultation, or null when it did not answer. */
  const refresh = useCallback(
    (options: RefreshOptions = {}) => {
      const result = read(options);
      latestRequest.current = { id: requestSequence.current, result };
      return result;
    },
    [read],
  );

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void refresh({ preserveRecords: false });
    });
    return () => {
      active = false;
      requestSequence.current += 1;
    };
  }, [refresh]);

  useEffect(
    () => listenToClosures(requestSequence, () => void refresh()),
    [refresh],
  );

  const closeRecord = useCallback(
    async (record: AccessRecord) => {
      if (closingRef.current) return false;

      closingRef.current = true;
      setClosingId(record.id);
      setClosingOperation("normal");
      setOperationError(null);
      setNotice(null);

      try {
        const closedRecord = await closeAccessRecord(record.id);
        setRecords((current) =>
          current.filter((item) => item.id !== closedRecord.id),
        );
        announceClosure(requestSequence);
        setNotice(
          `Saída do veículo ${closedRecord.plate} registrada com sucesso.`,
        );
        void refresh({ exitPlate: closedRecord.plate, preserveRecords: true });
        return true;
      } catch (error) {
        const description = describeApiError(error);
        if (description.kind === "access-denied") {
          setStatus("denied");
        }
        setOperationError(description.message);
        return false;
      } finally {
        closingRef.current = false;
        setClosingId(null);
        setClosingOperation(null);
      }
    },
    [refresh],
  );

  const exceptionallyCloseRecord = useCallback(
    async (
      record: AccessRecord,
      input: ExceptionallyCloseAccessRecordInput,
    ) => {
      if (closingRef.current) {
        throw new Error("An access closure is already pending.");
      }

      closingRef.current = true;
      setClosingId(record.id);
      setClosingOperation("exceptional");
      setOperationError(null);
      setNotice(null);

      try {
        const closedRecord = await exceptionallyCloseAccessRecord(
          record.id,
          input,
        );
        setRecords((current) =>
          current.filter((item) => item.id !== closedRecord.id),
        );
        announceClosure(requestSequence);
        setNotice(
          `Saída do veículo ${closedRecord.plate} registrada com sucesso.`,
        );
        void refresh({
          preserveRecords: true,
          exitPlate: closedRecord.plate,
        });
        return closedRecord;
      } catch (error) {
        const description = describeApiError(error);
        if (description.kind === "access-denied") setStatus("denied");
        throw error;
      } finally {
        closingRef.current = false;
        setClosingId(null);
        setClosingOperation(null);
      }
    },
    [refresh],
  );

  return {
    clearNotice: () => setNotice(null),
    clearOperationError: () => setOperationError(null),
    closeRecord,
    closingId,
    closingOperation,
    isRefreshing,
    exceptionallyCloseRecord,
    lastUpdatedAt,
    notice,
    operationError,
    queryError,
    records,
    refresh,
    serverTime,
    status,
  };
}
