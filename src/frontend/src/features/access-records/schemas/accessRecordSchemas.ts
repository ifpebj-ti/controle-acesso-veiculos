import { z } from "zod";

import {
  isValidVehiclePlate,
  vehiclePlateFormatError,
} from "../../vehicle-plates/vehiclePlate";
import { generalAccessCategories } from "../model/accessCategories";
import { exceptionalClosureReasons } from "../model/exceptionalClosure";
import {
  customEntryOption,
  quickAccessObjectives,
  vehicleTypeOptions,
} from "../model/entryOptions";

export const accessRecordSchema = z.object({
  id: z.number().int().positive(),
  vehicleId: z.number().int().positive(),
  plate: z.string(),
  personId: z.number().int().positive(),
  driverName: z.string(),
  categoryName: z.string(),
  objective: z.string(),
  vehicleType: z.string().nullable().optional(),
  entryAtUtc: z.string(),
  exitAtUtc: z.string().nullable(),
  status: z.string(),
  createdById: z.number().int().positive(),
  updatedById: z.number().int().positive().nullable(),
  observation: z.string().nullable(),
  eventAuthorizationId: z.number().int().positive().nullable().optional(),
  eventAuthorizationName: z.string().nullable().optional(),
  eventVehicleRuleId: z.number().int().positive().nullable().optional(),
  closureType: z.string().nullable().optional(),
  exceptionalClosureReason: z.string().nullable().optional(),
  exceptionalClosureObservation: z.string().nullable().optional(),
  regularizedAtUtc: z.string().nullable().optional(),
  paperReviewStatus: z.string().nullish(),
});

export const accessRecordListSchema = z.array(accessRecordSchema);

export const accessEntryCandidateSchema = z.object({
  vehicleId: z.number().int().positive(),
  personId: z.number().int().positive(),
  plate: z.string(),
  driverName: z.string(),
  vehicleType: z.string().nullable(),
  brand: z.string().nullable(),
  model: z.string().nullable(),
  color: z.string().nullable(),
});

export const accessEntryCandidateListSchema = z.array(
  accessEntryCandidateSchema,
);

export const pagedAccessRecordsSchema = z.object({
  items: accessRecordListSchema,
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
  totalCount: z.number().int().nonnegative(),
  totalPages: z.number().int().nonnegative(),
});

export const accessEntryFormSchema = z
  .object({
    eventAuthorizationId: z
      .string()
      .refine(
        (value) => value === "" || /^[1-9]\d*$/.test(value),
        "Selecione uma autorização de evento válida.",
      ),
    plate: z
      .string()
      .trim()
      .min(1, "Informe a placa do veículo.")
      .refine(isValidVehiclePlate, vehiclePlateFormatError),
    driverName: z
      .string()
      .trim()
      .min(1, "Informe o nome do condutor.")
      .max(200, "O nome deve possuir até 200 caracteres."),
    categoryName: z.string().trim().min(1, "Selecione a categoria do acesso."),
    objective: z.union([z.literal(""), z.enum(quickAccessObjectives)]),
    objectiveOther: z
      .string()
      .trim()
      .max(500, "O objetivo deve possuir até 500 caracteres."),
    vehicleType: z.union([z.literal(""), z.enum(vehicleTypeOptions)]),
    vehicleTypeOther: z
      .string()
      .trim()
      .max(50, "O tipo do veículo deve possuir até 50 caracteres."),
    observation: z
      .string()
      .trim()
      .max(1000, "A observação deve possuir até 1000 caracteres."),
  })
  .superRefine((values, context) => {
    if (!values.objective) {
      context.addIssue({
        code: "custom",
        message: "Selecione o objetivo do acesso.",
        path: ["objective"],
      });
    }

    if (values.objective === customEntryOption && !values.objectiveOther) {
      context.addIssue({
        code: "custom",
        message: "Informe o outro objetivo do acesso.",
        path: ["objectiveOther"],
      });
    }

    if (values.vehicleType === customEntryOption && !values.vehicleTypeOther) {
      context.addIssue({
        code: "custom",
        message: "Informe o outro tipo de veículo.",
        path: ["vehicleTypeOther"],
      });
    }
  });

export type AccessEntryFormValues = z.infer<typeof accessEntryFormSchema>;

export const accessCorrectionFormSchema = z.object({
  categoryName: z
    .string()
    .trim()
    .refine(
      (value) =>
        generalAccessCategories.includes(
          value as (typeof generalAccessCategories)[number],
        ),
      "Selecione uma categoria válida.",
    ),
  justification: z
    .string()
    .trim()
    .min(10, "A justificativa deve possuir pelo menos 10 caracteres.")
    .max(500, "A justificativa deve possuir até 500 caracteres."),
  objective: z
    .string()
    .trim()
    .min(1, "Informe o objetivo do acesso.")
    .max(500, "O objetivo deve possuir até 500 caracteres."),
  observation: z
    .string()
    .trim()
    .max(1000, "A observação deve possuir até 1000 caracteres."),
});

export type AccessCorrectionFormValues = z.infer<
  typeof accessCorrectionFormSchema
>;

export const exceptionalClosureFormSchema = z
  .object({
    reason: z.union([z.literal(""), z.enum(exceptionalClosureReasons)]),
    observation: z
      .string()
      .trim()
      .min(10, "A observação deve possuir pelo menos 10 caracteres.")
      .max(1000, "A observação deve possuir até 1000 caracteres."),
    observedExitAtLocal: z.string(),
  })
  .superRefine((values, context) => {
    if (!values.reason) {
      context.addIssue({
        code: "custom",
        message: "Selecione o motivo da regularização.",
        path: ["reason"],
      });
    }

    if (values.observedExitAtLocal) {
      const observedAt = new Date(values.observedExitAtLocal);
      if (
        Number.isNaN(observedAt.getTime()) ||
        observedAt.getTime() > Date.now()
      ) {
        context.addIssue({
          code: "custom",
          message:
            "Informe um horário observado válido que não esteja no futuro.",
          path: ["observedExitAtLocal"],
        });
      }
    }
  });

export type ExceptionalClosureFormValues = z.infer<
  typeof exceptionalClosureFormSchema
>;
