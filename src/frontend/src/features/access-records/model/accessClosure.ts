const closureEvent = "access-closed";

/** The same advice wherever the open list could not be read. */
export const checkBeforeRepeating =
  "Confira os acessos em aberto antes de registrar a saída de novo.";

/** Only what a consultation made after the closure proves. */
export const closureFindings = {
  closed: (plate: string) =>
    `A saída de ${plate} já está registrada, por você ou por outra pessoa.`,
  open: (plate: string) =>
    `${plate} ainda consta entre os acessos em aberto. Se o veículo saiu, confirme a saída de novo.`,
  unverified: (plate: string) =>
    `A saída de ${plate} pode ter sido registrada, mas não foi possível conferir. ${checkBeforeRepeating}`,
};

/** The answer to a closure was lost. The message says what was found after it. */
export class UncertainClosureError extends Error {
  override name = "UncertainClosureError";
}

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
