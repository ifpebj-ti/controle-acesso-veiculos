import {
  isValidVehiclePlate,
  normalizeVehiclePlate,
} from "../../vehicle-plates/vehiclePlate";

type ReaderResult =
  | { kind: "read"; plate: string }
  | { kind: "abstained" }
  | { kind: "unavailable" };

type SuggestionResult =
  ReaderResult | { kind: "timed-out" } | { kind: "superseded" };

export type LocalPlateReader = (request: {
  attemptId: symbol;
  signal: AbortSignal;
}) => Promise<ReaderResult>;

// One instance belongs to one entry draft. Call invalidate on edit or reset.
export function createPlateSuggestion(
  reader: LocalPlateReader,
  timeoutMs: number,
) {
  if (
    !Number.isFinite(timeoutMs) ||
    timeoutMs <= 0 ||
    timeoutMs > 2_147_483_647
  ) {
    throw new RangeError("Invalid plate reader timeout.");
  }

  let active: AbortController | undefined;

  function invalidate() {
    active?.abort();
    active = undefined;
  }

  async function request(): Promise<SuggestionResult> {
    invalidate();
    const current = new AbortController();
    active = current;
    const { signal } = current;
    let deadline: ReturnType<typeof setTimeout> | undefined;
    let supersede: (() => void) | undefined;

    const cancelled = new Promise<SuggestionResult>((resolve) => {
      supersede = () => resolve({ kind: "superseded" });
      signal.addEventListener("abort", supersede, { once: true });
    });
    const timeout = new Promise<SuggestionResult>((resolve) => {
      deadline = setTimeout(() => resolve({ kind: "timed-out" }), timeoutMs);
    });
    try {
      const result = await Promise.race([
        cancelled,
        timeout,
        // Assimilate synchronous errors from an adapter implementation.
        Promise.resolve().then<SuggestionResult>(() =>
          signal.aborted
            ? ({ kind: "superseded" } as const)
            : reader({ attemptId: Symbol(), signal }),
        ),
      ]);
      if (active !== current) return { kind: "superseded" };
      if (result.kind === "read") {
        const plate = normalizeVehiclePlate(result.plate);
        return isValidVehiclePlate(plate)
          ? { kind: "read", plate }
          : { kind: "abstained" };
      }
      // Drop anything else an adapter attached, such as a frame or raw text.
      return { kind: result.kind };
    } catch {
      return {
        kind: active === current ? "unavailable" : "superseded",
      };
    } finally {
      clearTimeout(deadline);
      if (supersede) signal.removeEventListener("abort", supersede);
      if (active === current) active = undefined;
      current.abort();
    }
  }

  return { request, invalidate };
}
