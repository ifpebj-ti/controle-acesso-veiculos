import { useCallback, useEffect, useRef, useState } from "react";

import { withinCheckLimit } from "../../../services/writeOutcome";
import type { InstitutionalVehicleUsage } from "../types";
import { readMileageFailure } from "./mileageErrors";
import {
  mileageOf,
  sameMileage,
  validateMileageDraft,
  type MileageCorrection,
  type MileageCorrectionSubmission,
  type MileageDraft,
  type MileageDraftErrors,
} from "./schemas";
import {
  countTripsUnderReview,
  findOwnMileageCorrection,
  searchMileageCorrections,
  submitMileageCorrection,
} from "./service";

export interface MileageIntent {
  draft: MileageDraft;
  error: string | null;
  fieldErrors: MileageDraftErrors;
  /** Frozen on the first attempt, so that a new attempt is the same request. */
  payload?: MileageCorrectionSubmission;
  phase: "draft" | "outdated" | "sending" | "uncertain";
  requestKey: string;
  usage: InstitutionalVehicleUsage;
}

const pendingPageSize = 100;

function createIntent(usage: InstitutionalVehicleUsage): MileageIntent {
  return {
    draft: {
      departureMileage: String(usage.departureMileage),
      justification:
        usage.returnMileage !== null &&
        usage.returnMileage < usage.departureMileage
          ? `No retorno, o painel mostrava ${usage.returnMileage} km, menos que a saída registrada de ${usage.departureMileage} km.`
          : "",
      returnMileage:
        usage.returnMileage === null ? "" : String(usage.returnMileage),
    },
    error: null,
    fieldErrors: {},
    phase: "draft",
    requestKey: crypto.randomUUID(),
    usage,
  };
}

/**
 * Requests written or being sent on this page, by trip, and the ones waiting
 * for a decision. Closing the window does not lose an unconfirmed request.
 */
export function useMileageCorrections(enabled: boolean, canReview: boolean) {
  const [intents, setIntents] = useState<
    Readonly<Record<number, MileageIntent>>
  >({});
  // Read by actions, so that a second click finds the request already sent.
  const intentsRef = useRef(intents);
  const [pending, setPending] = useState<MileageCorrection[]>([]);
  const [pendingStatus, setPendingStatus] = useState<
    "loading" | "ready" | "error"
  >("loading");
  const [revision, setRevision] = useState(0);
  /** Absent while unknown and for who cannot read the history. */
  const [underReview, setUnderReview] = useState<number>();

  useEffect(() => {
    if (!enabled) return;
    let current = true;
    void searchMileageCorrections("Pendente", 1, pendingPageSize).then(
      (page) => {
        if (!current) return;
        setPending(page.items);
        setPendingStatus("ready");
      },
      () => {
        // The trips stay usable: the server refuses a second request.
        if (current) setPendingStatus("error");
      },
    );
    return () => {
      current = false;
    };
  }, [enabled, revision]);

  useEffect(() => {
    if (!canReview) return;
    let current = true;
    void countTripsUnderReview().then(
      (count) => {
        if (current) setUnderReview(count);
      },
      () => {
        // A number that may be old would hide a trip. The filter still works.
        if (current) setUnderReview(undefined);
      },
    );
    return () => {
      current = false;
    };
  }, [canReview, revision]);

  const refresh = useCallback(() => setRevision((value) => value + 1), []);

  function retryPending() {
    setPendingStatus("loading");
    refresh();
  }

  function store(usageId: number, intent: MileageIntent | null) {
    const next = { ...intentsRef.current };
    if (intent) next[usageId] = intent;
    else delete next[usageId];
    intentsRef.current = next;
    setIntents(next);
  }

  function patch(usageId: number, changes: Partial<MileageIntent>) {
    const intent = intentsRef.current[usageId];
    if (intent) store(usageId, { ...intent, ...changes });
  }

  function begin(usage: InstitutionalVehicleUsage) {
    const existing = intentsRef.current[usage.id];
    const reusable =
      existing &&
      (existing.phase === "sending" ||
        existing.phase === "uncertain" ||
        (existing.phase === "draft" &&
          sameMileage(mileageOf(existing.usage), mileageOf(usage))));
    if (!reusable) store(usage.id, createIntent(usage));
  }

  function change(usageId: number, field: keyof MileageDraft, value: string) {
    const intent = intentsRef.current[usageId];
    if (intent?.phase !== "draft") return;
    patch(usageId, {
      draft: { ...intent.draft, [field]: value },
      error: null,
      fieldErrors: { ...intent.fieldErrors, [field]: undefined },
    });
  }

  /** Answers the request once the server confirms it. */
  async function submit(usageId: number) {
    const intent = intentsRef.current[usageId];
    if (!intent || (intent.phase !== "draft" && intent.phase !== "uncertain"))
      return;
    const original = mileageOf(intent.usage);
    let payload = intent.payload;
    if (intent.phase === "draft") {
      const checked = validateMileageDraft(intent.draft, original);
      if (!checked.success) {
        patch(usageId, { error: null, fieldErrors: checked.errors });
        return;
      }
      payload = {
        justification: checked.justification,
        original,
        proposed: checked.proposed,
        requestKey: intent.requestKey,
      };
    }
    if (!payload) return;
    patch(usageId, { error: null, fieldErrors: {}, payload, phase: "sending" });

    try {
      const received =
        intent.phase === "uncertain"
          ? await withinCheckLimit(() =>
              findOwnMileageCorrection(payload.requestKey),
            )
          : null;
      const request =
        received ?? (await submitMileageCorrection(usageId, payload));
      store(usageId, null);
      refresh();
      return request;
    } catch (error) {
      const failure = readMileageFailure(
        error,
        original.returnMileage !== null,
      );
      const stillUnknown =
        intent.phase === "uncertain" &&
        failure.kind === "refused" &&
        Object.keys(failure.fields).length === 0;
      if (failure.kind === "uncertain" || stillUnknown) {
        patch(usageId, {
          error: `${failure.message} O pedido pode ter sido recebido. Tentar de novo não cria um segundo pedido.`,
          phase: "uncertain",
        });
        return;
      }
      const outdated =
        failure.kind === "conflict" &&
        failure.code === "MileageCorrectionBaseChanged";
      patch(usageId, {
        error: failure.message,
        fieldErrors: failure.kind === "refused" ? failure.fields : {},
        phase: outdated ? "outdated" : "draft",
        // A refused key never identifies this request, so the next one is new.
        requestKey:
          failure.kind === "conflict" ? crypto.randomUUID() : intent.requestKey,
      });
      if (failure.kind === "conflict") refresh();
    }
  }

  return {
    begin,
    change,
    intents,
    pending,
    pendingStatus,
    refresh,
    retryPending,
    revision,
    submit,
    underReview,
  };
}
