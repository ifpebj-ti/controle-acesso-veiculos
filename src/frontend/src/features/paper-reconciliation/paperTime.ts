import { institutionalDayKey } from "../person-preregistration/model/institutionalDay";

const zone = "America/Recife";
// Pernambuco keeps the same offset all year.
const offset = "-03:00";

const dateTime = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: zone,
});
const dayMonth = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  timeZone: zone,
});
const time = new Intl.DateTimeFormat("pt-BR", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: zone,
});

export const formatPaperDateTime = (iso: string) =>
  dateTime.format(new Date(iso));

export interface PaperPeriod {
  endedAtUtc: string;
  startedAtUtc: string;
}

export const paperDay = (iso: string) => institutionalDayKey(new Date(iso));

/** One day for most sheets, so the typist is not asked for the date again. */
export function onlyDayOf(period: PaperPeriod) {
  const day = paperDay(period.startedAtUtc);
  return day === paperDay(period.endedAtUtc) ? day : null;
}

export function describePeriod(period: PaperPeriod) {
  const start = new Date(period.startedAtUtc);
  const end = new Date(period.endedAtUtc);
  return onlyDayOf(period)
    ? `${dayMonth.format(start)}, das ${time.format(start)} às ${time.format(end)}`
    : `${dayMonth.format(start)} ${time.format(start)} a ${dayMonth.format(end)} ${time.format(end)}`;
}

/** Keeps what a clock can show: "0710" becomes "07:10". */
export function formatTimeInput(value: string) {
  const digits = value.replace(/\D/gu, "").slice(0, 4);
  if (value.includes(":")) {
    const [hour, minute = ""] = value.replace(/[^\d:]/gu, "").split(":");
    return `${hour.slice(0, 2)}:${minute.slice(0, 2)}`;
  }
  return digits.length === 4
    ? `${digits.slice(0, 2)}:${digits.slice(2)}`
    : digits;
}

/** Answers HH:MM, or null when the text is not a time of the day. */
export function parseTime(value: string) {
  const match = /^(\d{1,2}):?(\d{2})$/u.exec(value.trim());
  if (!match) return null;
  const [, hour, minute] = match;
  if (Number(hour) > 23 || Number(minute) > 59) return null;
  return `${hour.padStart(2, "0")}:${minute}`;
}

/** The instant written on paper, or null while the day or time is missing. */
export function paperInstant(day: string, typedTime: string) {
  const parsed = parseTime(typedTime);
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(day) || !parsed) return null;
  const instant = `${day}T${parsed}:00${offset}`;
  return Number.isNaN(Date.parse(instant)) ? null : instant;
}
