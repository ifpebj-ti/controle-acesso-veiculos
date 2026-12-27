import { z } from "zod";

import {
  customEntryOption,
  type AccessEntryFormValues,
} from "../access-records";
import { campusDay } from "../../lib/campusTime";
import { normalizeVehiclePlate } from "../vehicle-plates/vehiclePlate";
import type {
  PaperIncident,
  PaperLineInput,
} from "./paperReconciliationService";
import { paperText } from "./paperText";
import {
  describePeriod,
  onlyDayOf,
  paperInstant,
  parseTime,
} from "./paperTime";

export const missingDay = "Informe o dia da entrada.";
const clock = "Digite a hora, como 07:10.";

export const outageReasons = [
  "Sistema fora do ar",
  "Sem internet",
  "Falta de energia",
] as const;
export const otherReason = "Outro";

const lineFields = z.object({
  author: paperText(1, 120),
  /** The name was typed because the person is not in the list. */
  authorIsOther: z.boolean(),
  entryDay: z.string(),
  entryTime: z.string().refine((value) => parseTime(value) !== null, clock),
  exitDay: z.string(),
  exitTime: z
    .string()
    .refine((value) => !value.trim() || parseTime(value) !== null, clock),
  incidentId: z.string().min(1, "Escolha a folha."),
  lineNumber: z
    .string()
    .trim()
    .regex(/^[1-9]\d{0,5}$/u, "Digite o número da linha."),
  reason: z.enum([...outageReasons, otherReason]),
  reasonOther: z.string(),
});

export type PaperLineValues = z.infer<typeof lineFields>;

// Leaves room for the reference of the sheet inside the 500 letters.
export const otherReasonLimit = 300;
const otherReasonMinimum = 3;
const otherReasonText = paperText(otherReasonMinimum, otherReasonLimit);

export const paperLineSchema = lineFields.superRefine((values, context) => {
  if (values.reason !== otherReason) return;
  const result = otherReasonText.safeParse(values.reasonOther);
  // Dots and symbols are not a reason, and the saved text drops the last dots.
  const letters = reasonOf(values).match(/\p{L}/gu)?.length ?? 0;
  if (!result.success || letters < otherReasonMinimum)
    context.addIssue({
      code: "custom",
      message:
        result.error?.issues[0].message ??
        `Escreva pelo menos ${otherReasonMinimum} letras.`,
      path: ["reasonOther"],
    });
});

export const emptyPaperLine: PaperLineValues = {
  author: "",
  authorIsOther: false,
  entryDay: "",
  entryTime: "",
  exitDay: "",
  exitTime: "",
  incidentId: "",
  lineNumber: "",
  reason: outageReasons[0],
  reasonOther: "",
};

/** Where the typing of a sheet continues. Only a suggestion, it can be changed. */
export const nextLineOf = (incident: PaperIncident) =>
  String((incident.lastLineNumber ?? 0) + 1);

/** The next line of the same sheet: only what the paper repeats is kept. */
export function nextPaperLine(values: PaperLineValues): PaperLineValues {
  return {
    ...values,
    entryTime: "",
    exitDay: "",
    exitTime: "",
    lineNumber: String(Number(values.lineNumber) + 1),
  };
}

export function readObservedTimes(
  values: PaperLineValues,
  incident: PaperIncident,
):
  | { entry: string; exit: string | null }
  | {
      error: string;
      field: "entryDay" | "entryTime" | "exitTime";
    } {
  const onlyDay = onlyDayOf(incident);
  const entryDay = onlyDay ?? values.entryDay;
  if (!entryDay) return { error: missingDay, field: "entryDay" };
  const entry = paperInstant(entryDay, values.entryTime);
  if (!entry) return { error: clock, field: "entryTime" };
  // Without an exit time the exit stays absent, whatever the day says.
  const exit = values.exitTime.trim()
    ? paperInstant(onlyDay ?? (values.exitDay || entryDay), values.exitTime)
    : null;

  const outside = (instant: string) =>
    Date.parse(instant) < Date.parse(incident.startedAtUtc) ||
    Date.parse(instant) > Date.parse(incident.endedAtUtc);
  const period = `Fora do período da folha: ${describePeriod(incident)}.`;
  if (outside(entry)) return { error: period, field: "entryTime" };
  if (exit && Date.parse(exit) < Date.parse(entry))
    return {
      error: "A saída ficou antes da entrada. Confira a folha.",
      field: "exitTime",
    };
  if (exit && outside(exit)) return { error: period, field: "exitTime" };
  return { entry, exit };
}

export function toPaperLineInput(
  line: PaperLineValues,
  entry: AccessEntryFormValues,
  incident: PaperIncident,
  times: { entry: string; exit: string | null },
  selected: { personId: number; vehicleId: number } | null,
): PaperLineInput {
  return {
    entry: {
      categoryName: entry.categoryName,
      driverName: entry.driverName,
      eventAuthorizationId: entry.eventAuthorizationId
        ? Number(entry.eventAuthorizationId)
        : undefined,
      objective:
        entry.objective === customEntryOption
          ? entry.objectiveOther
          : entry.objective,
      observation: entry.observation || undefined,
      plate: normalizeVehiclePlate(entry.plate),
      vehicleType:
        entry.vehicleType === customEntryOption
          ? entry.vehicleTypeOther
          : entry.vehicleType || undefined,
      ...(selected && {
        personId: selected.personId,
        vehicleId: selected.vehicleId,
      }),
    },
    incidentId: line.incidentId,
    justification: justificationOf(line, incident),
    lineNumber: Number(line.lineNumber),
    observedEntryAt: times.entry,
    observedExitAt: times.exit,
    paperAuthorReference: line.author,
  };
}

export const reasonOf = ({
  reason,
  reasonOther,
}: Pick<PaperLineValues, "reason" | "reasonOther">) =>
  reason === otherReason ? reasonOther.trim().replace(/\.+$/u, "") : reason;

/** The saved reason always says which sheet the line came from. */
const justificationOf = (line: PaperLineValues, incident: PaperIncident) =>
  `${reasonOf(line)}. Copiado do papel: ${incident.paperReference}.`;

export const periodDays = (incident: PaperIncident) => ({
  max: campusDay(incident.endedAtUtc),
  min: campusDay(incident.startedAtUtc),
});
