import { z } from "zod";

import {
  correctionReasonSchema,
  correctionStatuses,
} from "../../access-corrections/schemas";
import type { InstitutionalVehicleUsage } from "../types";

const instant = z.string().refine((value) => !Number.isNaN(Date.parse(value)));

const mileageValuesSchema = z.object({
  departureMileage: z.number().int().nonnegative(),
  returnMileage: z.number().int().nonnegative().nullable(),
});

export const mileageCorrectionSchema = z.object({
  id: z.number().int().positive(),
  usageId: z.number().int().positive(),
  plate: z.string().nullable(),
  vehicleIdentification: z.string().nullable(),
  driverName: z.string(),
  requestKey: z.uuid(),
  status: z.enum(correctionStatuses),
  requestedByUserId: z.number().int().positive(),
  requestedByName: z.string().nullish(),
  requestedAtUtc: instant,
  original: mileageValuesSchema,
  proposed: mileageValuesSchema,
  current: mileageValuesSchema,
  justification: z.string(),
  decidedByUserId: z.number().int().positive().nullable(),
  decidedByName: z.string().nullish(),
  decidedAtUtc: instant.nullable(),
  decisionReason: z.string().nullable(),
});

export const mileageCorrectionPageSchema = z.object({
  items: z.array(mileageCorrectionSchema),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
  totalCount: z.number().int().nonnegative(),
  totalPages: z.number().int().nonnegative(),
});

export type MileageValues = z.infer<typeof mileageValuesSchema>;
export type MileageCorrection = z.infer<typeof mileageCorrectionSchema>;
export type MileageCorrectionPage = z.infer<typeof mileageCorrectionPageSchema>;

export interface MileageCorrectionSubmission {
  requestKey: string;
  original: MileageValues;
  proposed: MileageValues;
  justification: string;
}

export interface MileageDraft {
  departureMileage: string;
  justification: string;
  returnMileage: string;
}

export type MileageDraftErrors = Partial<Record<keyof MileageDraft, string>>;

/** Largest value the server can store. */
const largestMileage = 2_147_483_647;

function mileageField(requiredMessage: string) {
  return z
    .string()
    .trim()
    .min(1, requiredMessage)
    .transform(Number)
    .pipe(
      z
        .number()
        .int("A quilometragem deve ser inteira.")
        .nonnegative("A quilometragem não pode ser negativa.")
        .max(largestMileage, "A quilometragem informada é alta demais."),
    );
}

const departureField = mileageField("Informe a quilometragem de saída.");
const returnField = mileageField("Informe a quilometragem de retorno.");

export function mileageOf(usage: InstitutionalVehicleUsage): MileageValues {
  return {
    departureMileage: usage.departureMileage,
    returnMileage: usage.returnMileage,
  };
}

export function sameMileage(first: MileageValues, second: MileageValues) {
  return (
    first.departureMileage === second.departureMileage &&
    first.returnMileage === second.returnMileage
  );
}

/**
 * A pending request that the server no longer approves. A return registered
 * meanwhile does not stop the correction of the departure, unless it is below
 * the proposed one.
 */
export function isOutdated({
  current,
  original,
  proposed,
  status,
}: MileageCorrection) {
  if (status !== "Pendente" || sameMileage(current, original)) return false;
  const onlyReturned =
    original.returnMileage === null &&
    current.returnMileage !== null &&
    current.departureMileage === original.departureMileage;
  return !(onlyReturned && current.returnMileage! >= proposed.departureMileage);
}

export function validateMileageDraft(
  draft: MileageDraft,
  original: MileageValues,
):
  | { errors: MileageDraftErrors; success: false }
  | { justification: string; proposed: MileageValues; success: true } {
  const departure = departureField.safeParse(draft.departureMileage);
  const returned =
    original.returnMileage === null
      ? ({ data: null, success: true } as const)
      : returnField.safeParse(draft.returnMileage);
  const reason = correctionReasonSchema.safeParse(draft.justification);
  const errors: MileageDraftErrors = {};

  if (!departure.success)
    errors.departureMileage = departure.error.issues[0].message;
  if (!returned.success)
    errors.returnMileage = returned.error.issues[0].message;
  if (!reason.success) errors.justification = reason.error.issues[0].message;

  if (departure.success && returned.success) {
    const proposed = {
      departureMileage: departure.data,
      returnMileage: returned.data,
    };
    if (
      proposed.returnMileage !== null &&
      proposed.returnMileage < proposed.departureMileage
    ) {
      // Which one is wrong is not known, so ask first for the usual one.
      if (
        original.returnMileage !== null &&
        original.returnMileage < original.departureMileage
      )
        errors.departureMileage =
          "A saída ainda está maior que o retorno. Corrija o valor errado.";
      else
        errors.returnMileage =
          "A quilometragem de retorno não pode ser menor que a de saída.";
    } else if (sameMileage(proposed, original))
      errors.departureMileage =
        original.returnMileage === null
          ? "Digite o valor correto. Este é o que já está registrado."
          : "Altere a saída ou o retorno. Estes valores já estão registrados.";
    else if (reason.success)
      return { justification: reason.data, proposed, success: true };
  }

  return { errors, success: false };
}
