import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { Button } from "../../components/ui/Button";
import { Icon } from "../../components/ui/Icon";
import type { ProtectedRoutePath } from "../../routes/routeMetadata";
import {
  countPendingAccessCorrections,
  countPendingMileageCorrections,
  countPendingPaperLines,
  type PendingCount,
} from "./pendingDecisionsService";
import { showPendingState } from "./showPending";

interface Queue {
  count: (userId: number) => Promise<PendingCount>;
  label: string;
  many: string;
  one: string;
  to: ProtectedRoutePath;
}

const queues: readonly Queue[] = [
  {
    count: countPendingMileageCorrections,
    label: "Quilometragem da frota",
    many: "pedidos de correção",
    one: "pedido de correção",
    to: "/utilizacoes-institucionais",
  },
  {
    count: countPendingAccessCorrections,
    label: "Correção de acesso",
    many: "pedidos de correção",
    one: "pedido de correção",
    to: "/acessos/historico",
  },
  {
    count: countPendingPaperLines,
    label: "Registros em papel",
    many: "linhas para conferir",
    one: "linha para conferir",
    to: "/contingencia/transcricoes",
  },
];

type Answer = PendingCount | "error" | undefined;

const isCount = (answer: Answer): answer is PendingCount =>
  typeof answer === "object";

/** What waits for this person, in every queue, before the numbers of the day. */
export function PendingDecisions({ userId }: { userId: number }) {
  const [answers, setAnswers] = useState<readonly Answer[]>(() =>
    queues.map(() => undefined),
  );
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    queues.forEach(({ count }, index) => {
      const store = (answer: Answer) => {
        if (current)
          setAnswers((previous) =>
            previous.map((item, position) =>
              position === index ? answer : item,
            ),
          );
      };
      void count(userId).then(store, () => store("error"));
    });
    return () => {
      current = false;
    };
  }, [attempt, userId]);

  const failed = answers.includes("error");
  const loading = answers.includes(undefined);
  const waiting = queues.flatMap((queue, index) => {
    const answer = answers[index];
    return isCount(answer) && answer.waiting > 0
      ? [{ ...queue, waiting: answer.waiting }]
      : [];
  });
  const own = answers
    .filter(isCount)
    .reduce((total, answer) => total + answer.own, 0);

  function retry() {
    setAnswers((previous) =>
      previous.map((answer) => (answer === "error" ? undefined : answer)),
    );
    setAttempt((value) => value + 1);
  }

  return (
    <section
      aria-busy={loading}
      aria-labelledby="pending-decisions-title"
      className="mt-6 rounded-xl border border-line bg-surface px-5 py-4 sm:px-6"
    >
      <h2 className="text-xl font-bold text-text" id="pending-decisions-title">
        Para você decidir
      </h2>
      {waiting.length > 0 && (
        <ul className="mt-3 grid gap-3 lg:grid-cols-3">
          {waiting.map(({ label, many, one, to, waiting: total }) => (
            <li key={to}>
              <Link
                className="flex min-h-16 items-center gap-4 rounded-xl border border-warning-border bg-warning-surface px-4 py-3 text-warning-text focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
                state={showPendingState}
                to={to}
              >
                <span className="font-display text-3xl font-bold tabular-nums">
                  {total}
                </span>{" "}
                <span className="min-w-0 flex-1">
                  <span className="block font-bold">{label}</span>{" "}
                  <span className="block text-sm">
                    {total === 1 ? one : many}
                  </span>
                </span>
                <Icon className="shrink-0" name="arrow-right" size={20} />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-2 text-text-muted" role="status">
        {loading && <p>Consultando o que está pendente…</p>}
        {!loading && !failed && waiting.length === 0 && (
          <p>Nada aguarda sua decisão.</p>
        )}
        {own > 0 && (
          <p className="text-sm">
            {own === 1
              ? "1 item foi pedido ou digitado por você. Outra pessoa do Transporte decide."
              : `${own} itens foram pedidos ou digitados por você. Outra pessoa do Transporte decide.`}
          </p>
        )}
      </div>
      {failed && (
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <p className="font-semibold text-text" role="alert">
            Não foi possível consultar:{" "}
            {queues
              .filter((_, index) => answers[index] === "error")
              .map(({ label }) => label)
              .join(", ")}
            .
          </p>
          <Button onClick={retry} variant="secondary">
            Tentar novamente
          </Button>
        </div>
      )}
    </section>
  );
}
