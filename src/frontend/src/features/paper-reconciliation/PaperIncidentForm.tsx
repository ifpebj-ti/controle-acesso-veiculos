import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { Button } from "../../components/ui/Button";
import { campusToday } from "../../lib/campusTime";
import { currentInstant } from "../../services/serverTime";
import { PaperTextField, PaperTimeField } from "./PaperFields";
import { PaperIntentFeedback } from "./PaperIntentFeedback";
import {
  registerPaperIncident,
  type PaperIncident,
  type PaperIncidentInput,
} from "./paperReconciliationService";
import { paperText } from "./paperText";
import { paperInstant, parseTime } from "./paperTime";
import { usePaperIntent } from "./usePaperIntent";

const validTime = z
  .string()
  .refine((value) => parseTime(value) !== null, "Digite a hora, como 07:10.");
const validDay = z.string().min(1, "Informe o dia.");

const schema = z
  .object({
    endDay: validDay,
    endTime: validTime,
    paperReference: paperText(3, 120),
    startDay: validDay,
    startTime: validTime,
  })
  .superRefine((values, context) => {
    const start = paperInstant(values.startDay, values.startTime);
    const end = paperInstant(values.endDay, values.endTime);
    if (!start || !end) return;
    const message =
      Date.parse(end) < Date.parse(start)
        ? "O fim ficou antes do começo. Confira o dia e a hora."
        : Date.parse(end) > currentInstant()
          ? "O fim não pode ser no futuro."
          : null;
    if (message)
      context.addIssue({ code: "custom", message, path: ["endTime"] });
  });

type Values = z.infer<typeof schema>;

/** One sheet of paper and the period in which the system was down. */
export function PaperIncidentForm({
  onCancel,
  onRegistered,
  userId,
}: {
  onCancel: () => void;
  onRegistered: (incident: PaperIncident) => void;
  userId: number;
}) {
  const intent = usePaperIntent<PaperIncidentInput, Values, PaperIncident>({
    action: "incident",
    owner: String(userId),
    send: registerPaperIncident,
  });
  const {
    formState: { errors },
    getValues,
    handleSubmit,
    register,
    setValue,
  } = useForm<Values>({
    defaultValues: intent.draft ?? {
      endDay: "",
      endTime: "",
      paperReference: "",
      startDay: "",
      startTime: "",
    },
    mode: "onBlur",
    reValidateMode: "onChange",
    resolver: zodResolver(schema),
  });
  const today = campusToday();
  const frozen = intent.phase === "uncertain";

  async function save(values: Values) {
    const result = await intent.submit(
      {
        endedAt: paperInstant(values.endDay, values.endTime)!,
        paperReference: values.paperReference,
        startedAt: paperInstant(values.startDay, values.startTime)!,
      },
      values,
    );
    if (result && "receipt" in result) onRegistered(result.receipt);
  }

  const serverErrors = intent.failure?.fields ?? {};

  return (
    <form
      aria-label="Cadastrar folha"
      className="mt-4 space-y-5 border-t border-line pt-4"
      noValidate
      onSubmit={(event) => {
        if (frozen) {
          event.preventDefault();
          void save(getValues());
        } else void handleSubmit(save)(event);
      }}
    >
      <fieldset
        className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4"
        disabled={frozen}
        inert={intent.phase === "sending"}
      >
        <legend className="sr-only">Folha e período sem sistema</legend>
        <PaperTextField
          autoFocus
          className="sm:col-span-2 lg:col-span-4"
          error={errors.paperReference?.message ?? serverErrors.paperReference}
          help="O nome ou número escrito na folha guardada."
          id="paper-reference"
          label="Identificação da folha"
          maxLength={120}
          placeholder="Ex.: Folha 12 da portaria"
          {...register("paperReference")}
        />
        <PaperTextField
          error={errors.startDay?.message}
          id="paper-start-day"
          label="Dia em que o sistema parou"
          max={today}
          type="date"
          {...register("startDay", {
            // Most outages end on the same day. Another day is still possible.
            onChange: ({ target }) => {
              if (!getValues("endDay")) setValue("endDay", target.value);
            },
          })}
        />
        <PaperTimeField
          error={errors.startTime?.message}
          id="paper-start-time"
          label="Hora em que parou"
          {...register("startTime")}
        />
        <PaperTextField
          error={errors.endDay?.message}
          id="paper-end-day"
          label="Dia em que voltou"
          max={today}
          type="date"
          {...register("endDay")}
        />
        <PaperTimeField
          error={errors.endTime?.message ?? serverErrors.period}
          id="paper-end-time"
          label="Hora em que voltou"
          {...register("endTime")}
        />
      </fieldset>
      <PaperIntentFeedback
        failure={intent.failure}
        recovered={intent.recovered}
      />
      <div className="flex flex-wrap gap-3">
        <Button disabled={intent.phase === "sending"} type="submit">
          {intent.phase === "sending"
            ? "Salvando…"
            : frozen
              ? "Tentar de novo"
              : "Salvar folha"}
        </Button>
        <Button
          disabled={intent.phase === "sending"}
          onClick={onCancel}
          variant="secondary"
        >
          Fechar
        </Button>
      </div>
    </form>
  );
}
