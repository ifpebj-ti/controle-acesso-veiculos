/** False when the person left `origin`, where it was, for something else. */
export function focusIsFree(origin: Element | null = null) {
  const { activeElement, body } = document;
  return (
    activeElement === null ||
    activeElement === body ||
    activeElement === origin ||
    activeElement.matches(":disabled")
  );
}

/** After a wait, unless the person has moved on. A disabled button refuses it. */
export function returnFocus(origin: Element | null) {
  if (origin instanceof HTMLElement && focusIsFree(origin)) origin.focus();
}
