/** Navigation state that opens the queue of a page on what is still pending. */
export const showPendingState = { showPending: true } as const;

export function asksForPending(state: unknown) {
  return (
    typeof state === "object" &&
    state !== null &&
    (state as { showPending?: unknown }).showPending === true
  );
}
