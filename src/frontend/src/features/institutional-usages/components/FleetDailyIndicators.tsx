import { useEffect, useState } from "react";

import { Button } from "../../../components/ui/Button";
import { ContentState } from "../../../components/ui/ContentState";
import { MetricCard } from "../../../components/ui/MetricCard";
import { describeApiError } from "../../../services/api-errors";
import { getDailyOperationalSummary } from "../../operational-summary";
import type { InstitutionalUsageDailyTotals } from "../../operational-summary/types";
import { useInstitutionalDay } from "../../person-preregistration/model/institutionalDay";

type FleetResult =
  | { kind: "ready"; totals: InstitutionalUsageDailyTotals }
  | { kind: "error"; denied: boolean };

function formatAverage(seconds: number | null | undefined) {
  if (seconds === undefined) return "Indisponível";
  if (seconds === null) return "Sem retornos";
  const minutes = Math.round(seconds / 60);
  if (minutes === 0 && seconds > 0) return "Menos de 1 min";
  const hours = Math.floor(minutes / 60);
  const remaining = minutes % 60;
  return hours > 0 ? `${hours} h ${remaining} min` : `${minutes} min`;
}

export function FleetDailyIndicators({
  movementRevision,
}: {
  movementRevision: number;
}) {
  const day = useInstitutionalDay();
  const [refresh, setRefresh] = useState(0);
  const [completed, setCompleted] = useState<{
    key: string;
    result: FleetResult;
  }>();
  const key = `${day}:${movementRevision}:${refresh}`;
  const result = completed?.key === key ? completed.result : undefined;

  useEffect(() => {
    let current = true;
    void getDailyOperationalSummary().then(
      ({ institutionalUsages }) => {
        if (current)
          setCompleted({
            key,
            result: { kind: "ready", totals: institutionalUsages },
          });
      },
      (error: unknown) => {
        if (current)
          setCompleted({
            key,
            result: {
              kind: "error",
              denied: describeApiError(error).kind === "access-denied",
            },
          });
      },
    );
    return () => {
      current = false;
    };
  }, [key]);

  return (
    <section aria-labelledby="fleet-daily-heading" className="mt-6">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-bold text-text" id="fleet-daily-heading">
          Hoje na frota
        </h2>
        <Button
          aria-disabled={!result}
          onClick={() => {
            if (result) setRefresh((value) => value + 1);
          }}
          type="button"
          variant="secondary"
        >
          Atualizar indicadores
        </Button>
      </div>
      {!result ? (
        <ContentState
          title="Carregando indicadores da frota…"
          variant="loading"
        />
      ) : result.kind === "error" ? (
        <ContentState
          title={
            result.denied
              ? "Sem permissão para consultar os indicadores"
              : "Indicadores da frota indisponíveis"
          }
          variant="error"
        />
      ) : (
        <div className="institutional-metric-grid grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <MetricCard
            description="saídas do dia institucional"
            icon="gate-exit"
            label="Saídas hoje"
            value={result.totals.departures}
          />
          <MetricCard
            description="retornos do dia institucional"
            icon="gate-open"
            label="Retornos hoje"
            value={result.totals.returns}
          />
          <MetricCard
            description="entre as utilizações que retornaram hoje"
            icon="history"
            label="Tempo médio de uso"
            value={formatAverage(result.totals.averageCompletedUsageSeconds)}
          />
        </div>
      )}
    </section>
  );
}
