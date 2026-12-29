import { currentInstant } from "../services/serverTime";

/** The campus clock. Every device follows it, whatever its own time zone is. */
export const campusTimeZone = "America/Recife";
// Pernambuco keeps the same offset all year.
export const campusOffset = "-03:00";
const offsetMilliseconds = -3 * 60 * 60 * 1000;
export const dayMilliseconds = 24 * 60 * 60 * 1000;

const dateTime = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: campusTimeZone,
});

const date = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeZone: campusTimeZone,
});

/** For an instant. A plain "2026-12-24" would show the day before. */
export const formatCampusDate = (instant: string) =>
  date.format(new Date(instant));

export const formatCampusDateTime = (instant: string) =>
  dateTime.format(new Date(instant));

/** Reads "2026-12-24T07:10" on the campus clock. NaN when it is not a time. */
export const parseCampusTime = (local: string) =>
  Date.parse(`${local}${campusOffset}`);

/** The instant to send for a typed campus time. */
export const campusInstant = (local: string) =>
  new Date(parseCampusTime(local)).toISOString();

/** The value of a `datetime-local` field, on the campus clock. */
export const toCampusInput = (instant: string | number) =>
  new Date(new Date(instant).getTime() + offsetMilliseconds)
    .toISOString()
    .slice(0, 16);

export const formatCampusTime = (instant: string | number) =>
  toCampusInput(instant).slice(11);

export const campusDay = (instant: string | number) =>
  toCampusInput(instant).slice(0, 10);

/** An hour of another day, alone, would pass for one of today. */
export const formatReadingTime = (readAt: number, today: string) =>
  campusDay(readAt) === today
    ? formatCampusTime(readAt)
    : `${formatCampusDate(new Date(readAt).toISOString())}, ${formatCampusTime(readAt)}`;

export const campusToday = (offsetDays = 0) =>
  campusDay(currentInstant() + offsetDays * dayMilliseconds);
