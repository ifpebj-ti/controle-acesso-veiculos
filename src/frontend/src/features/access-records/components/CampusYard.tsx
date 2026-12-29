import { useCallback } from "react";
import { Link } from "react-router-dom";

import { Button } from "../../../components/ui/Button";
import { ContentState } from "../../../components/ui/ContentState";
import { Icon } from "../../../components/ui/Icon";
import { campusDay, formatReadingTime } from "../../../lib/campusTime";
import { useAutomaticRefresh } from "../../authentication/hooks/useAutomaticRefresh";
import { PlateBadge } from "../../vehicle-plates/PlateBadge";
import { useOpenAccessRecords } from "../hooks/useOpenAccessRecords";
import { formatElapsedTime } from "../model/openAccessTime";
import { getVehiclePresentation } from "../model/vehicleTypePresentation";

/** Two rows on a computer. Phones show the first four, see yard.css. */
const visibleVehicles = 8;
const visibleOnPhones = 4;
const refreshIntervalMs = 60_000;
const nextDelay = () => refreshIntervalMs;

/** Vehicles inside the campus. Each one leads to its own exit. */
export function CampusYard({ now }: { now: Date }) {
  const access = useOpenAccessRecords();
  const { isRefreshing, refresh, status } = access;
  useAutomaticRefresh({
    nextDelay,
    paused: status !== "ready" || isRefreshing,
    refresh: useCallback(
      () => refresh({ keepQueryErrorUntilSuccess: true }),
      [refresh],
    ),
  });
  const readAt = access.lastUpdatedAt?.getTime() ?? null;
  const today = campusDay(now.getTime());
  const total = access.status === "ready" ? access.records.length : 0;

  return (
    <section aria-labelledby="campus-yard-title" className="min-w-0">
      <h2 className="mb-3 text-2xl font-bold" id="campus-yard-title">
        Veículos no campus{total > 0 && ` (${total})`}
      </h2>
      {status === "ready" && access.queryError && readAt !== null && (
        <p className="mb-3 text-warning-text">
          Não foi possível atualizar. Esta lista é{" "}
          {campusDay(readAt) === today ? "das" : "de"}{" "}
          {formatReadingTime(readAt, today)}.
        </p>
      )}
      <YardVehicles access={access} now={now} />
    </section>
  );
}

function YardVehicles({
  access,
  now,
}: {
  access: ReturnType<typeof useOpenAccessRecords>;
  now: Date;
}) {
  if (access.status === "loading") {
    return (
      <ContentState title="Carregando veículos no campus…" variant="loading" />
    );
  }

  if (access.status === "error" || access.status === "denied") {
    return (
      <ContentState
        action={
          access.status === "error" ? (
            <Button
              onClick={() => void access.refresh()}
              type="button"
              variant="secondary"
            >
              Atualizar veículos
            </Button>
          ) : undefined
        }
        description={access.queryError ?? undefined}
        title="Lista de veículos indisponível"
        variant="error"
      />
    );
  }

  if (access.records.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-border p-6 text-text-muted">
        Nenhum veículo no campus agora. O próximo aparece aqui assim que a
        entrada for registrada.
      </p>
    );
  }

  // The latest entries come first, so a vehicle just registered is on screen.
  const latest = [...access.records]
    .sort((a, b) => Date.parse(b.entryAtUtc) - Date.parse(a.entryAtUtc))
    .slice(0, visibleVehicles);

  return (
    <>
      <ul className="yard">
        {latest.map((record) => {
          const vehicle = getVehiclePresentation(record.vehicleType);
          return (
            <li key={record.id}>
              <Link
                className="yard-vehicle"
                state={{ plate: record.plate }}
                to="/acessos/abertos"
              >
                <span className="sr-only">Ir para a saída de</span>{" "}
                <span>
                  <PlateBadge plate={record.plate} />
                </span>{" "}
                <span className="sr-only">{vehicle.label}</span>{" "}
                <Icon
                  className="yard-vehicle__shape"
                  name={vehicle.icon}
                  size={56}
                />
                <span className="yard-vehicle__driver">
                  {record.driverName}
                </span>{" "}
                <span className="yard-vehicle__time">
                  {formatElapsedTime(record.entryAtUtc, now)}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      {access.records.length > visibleOnPhones && (
        <Link
          className={`${access.records.length > visibleVehicles ? "" : "sm:hidden "}mt-3 inline-flex min-h-11 items-center rounded-md font-semibold text-primary underline underline-offset-4 focus:outline-3 focus:outline-offset-2 focus:outline-focus`}
          to="/acessos/abertos"
        >
          Ver todos os {access.records.length} veículos
        </Link>
      )}
    </>
  );
}
