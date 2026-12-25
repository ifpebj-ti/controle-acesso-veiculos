import { z } from "zod";

/** The same limits the server applies to every text of this flow. */
export const paperText = (min: number, max: number) =>
  z
    .string()
    .trim()
    .min(
      min,
      min === 1 ? "Preencha este campo." : `Escreva pelo menos ${min} letras.`,
    )
    .max(max, `Use até ${max} letras.`)
    .regex(/^\P{Cc}*$/u, "Escreva em uma linha só.");
