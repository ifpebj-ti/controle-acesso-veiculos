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

export const paperLineSchema = z.object({
  author: paperText(1, 120),
  entryDay: z.string(),
  entryTime: z.string().refine((value) => parseTime(value) !== null, clock),
  exitDay: z.string(),
  exitTime: z
    .string()
    .refine((value) => !value.trim() || parseTime(value) !== null, clock),
  incidentId: z.string().min(1, "Escolha a folha."),
  justification: paperText(10, 500),
  lineNumber: z
    .string()
    .trim()
    .regex(/^[1-9]\d{0,5}$/u, "Digite o número da linha."),
});

export type PaperLineValues = z.infer<typeof paperLineSchema>;

export const emptyPaperLine: PaperLineValues = {
  author: "",
  entryDay: "",
  entryTime: "",
  exitDay: "",
  exitTime: "",
  incidentId: "",
  justification: "",
  lineNumber: "",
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
    justification: line.justification,
    lineNumber: Number(line.lineNumber),
    observedEntryAt: times.entry,
    observedExitAt: times.exit,
    paperAuthorReference: line.author,
  };
}

export const suggestedJustification = (incident: PaperIncident) =>
  `Sistema fora do ar. Copiado do papel: ${incident.paperReference}.`.slice(
    0,
    500,
  );

export const periodDays = (incident: PaperIncident) => ({
  max: campusDay(incident.endedAtUtc),
  min: campusDay(incident.startedAtUtc),
});
