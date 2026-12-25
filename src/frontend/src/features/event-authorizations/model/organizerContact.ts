import type { EventAuthorization } from "../types";

const phoneInputPattern = /^\(?\+?[0-9() .-]+$/;
const storedPhonePattern = /^\+55[1-9][1-9](9[0-9]{8}|[2-5][0-9]{7})$/;

/**
 * Same rule as the server: a Brazilian number with area code becomes +55 and
 * digits. Returns null for anything else.
 */
export function normalizeOrganizerPhone(value: string) {
  const text = value.trim();
  if (!phoneInputPattern.test(text)) return null;

  const international = text.includes("+");
  let digits = text.replace(/\D/g, "");
  if (international && !digits.startsWith("55")) return null;
  if (
    international ||
    ([12, 13].includes(digits.length) && digits.startsWith("55"))
  )
    digits = digits.slice(2);
  if ([11, 12].includes(digits.length) && digits.startsWith("0"))
    digits = digits.slice(1);

  const normalized = `+55${digits}`;
  return storedPhonePattern.test(normalized) ? normalized : null;
}

/** (81) 99999-0000. An unknown format is shown as it was received. */
export function formatOrganizerPhone(value: string) {
  const normalized = normalizeOrganizerPhone(value);
  if (!normalized) return value;
  const number = normalized.slice(5);
  return `(${normalized.slice(3, 5)}) ${number.slice(0, -4)}-${number.slice(-4)}`;
}

/** The address comes from a form, so it cannot add recipients or a subject. */
export function organizerMailto(email: string) {
  return `mailto:${encodeURIComponent(email).replaceAll("%40", "@")}`;
}

/** An older contact that is neither an e-mail nor a phone with area code. */
export function legacyOrganizerContact(event: EventAuthorization) {
  return event.responsibleEmail || event.responsiblePhone
    ? null
    : event.responsibleContact;
}
