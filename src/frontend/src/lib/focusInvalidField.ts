/**
 * Call it after the render that enabled the fields again, because a disabled
 * field takes no focus. A late answer does not take it from another place.
 */
export function focusInvalidField(container: HTMLElement | null) {
  const { activeElement, body } = document;
  if (
    activeElement &&
    activeElement !== body &&
    !container?.contains(activeElement)
  )
    return;
  container?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
}
