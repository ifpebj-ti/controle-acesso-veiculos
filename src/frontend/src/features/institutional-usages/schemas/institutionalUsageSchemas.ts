import { z } from "zod";

import {
  composeItinerary,
  findItineraryOption,
  itineraryMaxLength,
} from "../model/itineraryOptions";

const validDate = z
  .string()
  .refine((value) => !Number.isNaN(Date.parse(value)));

export const institutionalVehicleUsageSchema = z.object({
  id: z.number().int().positive(),
  vehicleId: z.number().int().positive(),
  plate: z.string().max(10).nullable(),
  vehicleIdentification: z.string().max(100).nullable(),
  driverId: z.number().int().positive(),
  driverName: z.string().trim().min(1).max(200),
  departureAtUtc: validDate,
  departureMileage: z.number().int().nonnegative(),
  itinerary: z.string().trim().min(1).max(500),
  returnAtUtc: validDate.nullable(),
  returnMileage: z.number().int().nonnegative().nullable(),
  mileageUnderReview: z.boolean().optional(),
  status: z.enum(["EmUso", "Concluido"]),
  createdById: z.number().int().positive(),
  updatedById: z.number().int().positive().nullable(),
});

export const institutionalVehicleUsageListSchema = z.array(
  institutionalVehicleUsageSchema,
);

export const institutionalVehicleUsagePageSchema = z.object({
  items: z.array(institutionalVehicleUsageSchema),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive().max(100),
  totalCount: z.number().int().nonnegative(),
  totalPages: z.number().int().nonnegative(),
});

/** An empty field must be asked for. Coercion alone would turn it into 0. */
function typedMileage(requiredMessage: string) {
  return z.string().trim().min(1, requiredMessage).transform(Number);
}

export const institutionalDepartureFormSchema = z
  .object({
    vehicleId: z.coerce
      .number<number>()
      .int()
      .positive("Selecione um veículo institucional."),
    driverId: z.coerce
      .number<number>()
      .int()
      .positive("Selecione um motorista autorizado."),
    departureMileage: typedMileage("Informe a quilometragem de saída.").pipe(
      z
        .number()
        .int("A quilometragem deve ser inteira.")
        .nonnegative("A quilometragem não pode ser negativa."),
    ),
    itineraryDetail: z.string(),
    itineraryOption: z.string().min(1, "Escolha o itinerário."),
  })
  .superRefine((values, context) => {
    const option = findItineraryOption(values.itineraryOption);
    if (!option) return;
    if (option.detailRequired && !values.itineraryDetail.trim()) {
      context.addIssue({
        code: "custom",
        message: option.detailError,
        path: ["itineraryDetail"],
      });
    }
    if (
      composeItinerary(option.value, values.itineraryDetail).length >
      itineraryMaxLength
    ) {
      context.addIssue({
        code: "custom",
        message: `O itinerário deve possuir até ${itineraryMaxLength} caracteres.`,
        path: ["itineraryDetail"],
      });
    }
  });

/** A return below the departure is accepted and goes under review. */
export const institutionalReturnFormSchema = z.object({
  returnMileage: z
    .string()
    .trim()
    .min(1, "Informe a quilometragem no retorno.")
    .regex(/^\d*$/, "Digite só números, sem ponto nem vírgula.")
    .transform(Number)
    .pipe(
      z.number().max(2_147_483_647, "A quilometragem informada é alta demais."),
    ),
});

export type InstitutionalDepartureFormInput = z.input<
  typeof institutionalDepartureFormSchema
>;

export type InstitutionalDepartureFormValues = z.infer<
  typeof institutionalDepartureFormSchema
>;

export type InstitutionalReturnFormInput = z.input<
  typeof institutionalReturnFormSchema
>;

export type InstitutionalReturnFormValues = z.infer<
  typeof institutionalReturnFormSchema
>;
