const closureEvent = "access-closed";

/** Lists and forms on the same screen learn at once that a vehicle has left. */
export const announceClosure = (source: object) =>
  window.dispatchEvent(new CustomEvent(closureEvent, { detail: source }));

/** `source` is whoever listens, so nobody answers to its own announcement. */
export function listenToClosures(source: object, onClosure: () => void) {
  const listener = (event: Event) => {
    if ((event as CustomEvent<object>).detail !== source) onClosure();
  };
  window.addEventListener(closureEvent, listener);
  return () => window.removeEventListener(closureEvent, listener);
}
