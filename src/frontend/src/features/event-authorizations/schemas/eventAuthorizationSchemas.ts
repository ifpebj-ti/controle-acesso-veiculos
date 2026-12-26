import { z } from "zod";

import { parseCampusTime } from "../../../lib/campusTime";
import {
  isValidVehiclePlate,
  normalizeVehiclePlate,
  vehiclePlateFormatError,
} from "../../vehicle-plates/vehiclePlate";
import { normalizeOrganizerPhone } from "../model/organizerContact";

const validDate = z
  .string()
  .refine((value) => !Number.isNaN(Date.parse(value)));

export const eventVehicleRuleSchema = z.object({
  id: z.number().int().positive(),
  vehicleType: z.string().trim().min(1).max(50),
  quantity: z.number().int().positive().max(1000),
  plate: z.string().max(10).nullable(),
  presentQuantity: z.number().int().nonnegative(),
  remainingQuantity: z.number().int().nonnegative(),
  totalEntries: z.number().int().nonnegative(),
});

export const eventAuthorizationSchema = z.object({
  id: z.number().int().positive(),
  name: z.string().trim().min(1).max(200),
  responsible: z.string().trim().min(1).max(200),
  responsibleContact: z.string().trim().min(1).max(254).nullable(),
  responsibleEmail: z.string().trim().min(1).max(254).nullable(),
  responsiblePhone: z.string().trim().min(1).max(20).nullable(),
  startsAtUtc: validDate,
  endsAtUtc: validDate,
  area: z.string().trim().min(1).max(200),
  overnightAllowed: z.boolean(),
  parkingLocation: z.enum(["ADefinir", "Interno", "Externo"]),
  notes: z.string().max(1000).nullable(),
  active: z.boolean(),
  createdById: z.number().int().positive(),
  createdAtUtc: validDate,
  updatedById: z.number().int().positive().nullable(),
  updatedAtUtc: validDate.nullable(),
  vehicleRules: z.array(eventVehicleRuleSchema).min(1).max(100),
});

export const eventAuthorizationPageSchema = z.object({
  items: z.array(eventAuthorizationSchema),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive().max(100),
  totalCount: z.number().int().nonnegative(),
  totalPages: z.number().int().nonnegative(),
});

const eventVehicleRuleFormSchema = z.object({
  /** The saved rule this row edits. Null for a vehicle added now. */
  ruleId: z.number().nullable(),
  /** A rule with entries keeps its plate and type. */
  locked: z.boolean(),
  minimumQuantity: z.number(),
  mode: z.enum(["quota", "plate"]),
  vehicleType: z
    .string()
    .trim()
    .min(1, "Informe o tipo do veículo.")
    .max(50, "O tipo deve possuir até 50 caracteres."),
  quantity: z.coerce
    .number<number>()
    .int("A quantidade deve ser inteira.")
    .min(1, "A quantidade mínima é 1.")
    .max(1000, "A quantidade máxima é 1000."),
  plate: z.string().trim(),
});

export const eventAuthorizationFormSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Informe o nome do evento.")
      .max(200, "O nome deve possuir até 200 caracteres."),
    responsible: z
      .string()
      .trim()
      .min(1, "Informe a pessoa ou setor responsável.")
      .max(200, "O responsável deve possuir até 200 caracteres."),
    // The server remains authoritative for the full e-mail syntax.
    responsibleEmail: z
      .string()
      .trim()
      .max(254, "O e-mail deve possuir até 254 caracteres.")
      .refine(
        (value) => !value || /^[^\s@]+@[^\s@]+$/.test(value),
        "Informe um e-mail válido, por exemplo nome@dominio.com.",
      ),
    responsiblePhone: z
      .string()
      .trim()
      .refine(
        (value) => !value || normalizeOrganizerPhone(value) !== null,
        "Informe um telefone com DDD, por exemplo (81) 99999-0000.",
      ),
    startsAtLocal: z.string().min(1, "Informe o início do evento."),
    endsAtLocal: z.string().min(1, "Informe o fim do evento."),
    area: z
      .string()
      .trim()
      .min(1, "Informe o local ou a área.")
      .max(200, "O local deve possuir até 200 caracteres."),
    overnightAllowed: z.boolean(),
    parkingLocation: z.enum(["ADefinir", "Interno", "Externo"], {
      message: "Selecione onde os veículos devem estacionar.",
    }),
    notes: z
      .string()
      .trim()
      .max(1000, "A observação deve possuir até 1000 caracteres."),
    vehicleRules: z
      .array(eventVehicleRuleFormSchema)
      .min(1, "Adicione ao menos um veículo.")
      .max(100, "Um evento pode possuir no máximo 100 itens de veículos."),
  })
  .superRefine((values, context) => {
    // On the second field, so that leaving the first one empty is not an error.
    if (!values.responsibleEmail && !values.responsiblePhone) {
      context.addIssue({
        code: "custom",
        message: "Informe o e-mail ou o telefone do organizador.",
        path: ["responsiblePhone"],
      });
    }

    const startsAt = parseCampusTime(values.startsAtLocal);
    const endsAt = parseCampusTime(values.endsAtLocal);
    if (
      !Number.isNaN(startsAt) &&
      !Number.isNaN(endsAt) &&
      startsAt >= endsAt
    ) {
      context.addIssue({
        code: "custom",
        message: "O fim deve ocorrer depois do início.",
        path: ["endsAtLocal"],
      });
    }

    const plates = new Set<string>();
    const quotaTypes = new Set<string>();
    values.vehicleRules.forEach((rule, index) => {
      const normalizedType = rule.vehicleType.trim().toLocaleUpperCase("pt-BR");
      const normalizedPlate = normalizeVehiclePlate(rule.plate);
      const validPlate = isValidVehiclePlate(rule.plate);
      if (rule.mode === "plate") {
        if (!normalizedPlate) {
          context.addIssue({
            code: "custom",
            message: "Informe a placa específica.",
            path: ["vehicleRules", index, "plate"],
          });
        } else if (!validPlate) {
          context.addIssue({
            code: "custom",
            message: vehiclePlateFormatError,
            path: ["vehicleRules", index, "plate"],
          });
        } else if (plates.has(normalizedPlate)) {
          context.addIssue({
            code: "custom",
            message: "A placa não pode ser repetida.",
            path: ["vehicleRules", index, "plate"],
          });
        }
        if (validPlate) plates.add(normalizedPlate);
        if (rule.quantity !== 1) {
          context.addIssue({
            code: "custom",
            message: "Uma placa específica autoriza exatamente um veículo.",
            path: ["vehicleRules", index, "quantity"],
          });
        }
      } else {
        if (rule.quantity >= 1 && rule.quantity < rule.minimumQuantity) {
          context.addIssue({
            code: "custom",
            message: `A quantidade não pode ser menor que os veículos no campus agora (${rule.minimumQuantity}).`,
            path: ["vehicleRules", index, "quantity"],
          });
        }
        if (quotaTypes.has(normalizedType)) {
          context.addIssue({
            code: "custom",
            message: "Este tipo já está na lista. Aumente a quantidade dele.",
            path: ["vehicleRules", index, "vehicleType"],
          });
        }
        quotaTypes.add(normalizedType);
      }
    });
  });

export type EventAuthorizationFormValues = z.infer<
  typeof eventAuthorizationFormSchema
>;
