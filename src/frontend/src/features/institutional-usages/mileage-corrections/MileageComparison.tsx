import { formatKilometres } from "./mileageFormat";
import type { MileageCorrection } from "./schemas";

export function MileageComparison({
  request: { current, original, proposed },
}: {
  request: MileageCorrection;
}) {
  // A return registered after the request is kept by the approval.
  const keptReturn =
    original.returnMileage === null ? current.returnMileage : null;
  const rows = [
    ["Saída", original.departureMileage, proposed.departureMileage],
    ...(original.returnMileage === null
      ? keptReturn === null
        ? []
        : [["Retorno", keptReturn, keptReturn] as const]
      : [["Retorno", original.returnMileage, proposed.returnMileage] as const]),
  ] as const;

  return (
    <table className="my-4 w-full border-collapse text-left text-text">
      <caption className="sr-only">Quilometragem antes e depois</caption>
      <thead>
        <tr className="border-b border-line text-sm text-text-muted">
          <th className="py-2 pr-3 font-semibold" scope="col">
            Quilometragem
          </th>
          <th className="py-2 pr-3 font-semibold" scope="col">
            Registrada
          </th>
          <th className="py-2 font-semibold" scope="col">
            Proposta
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([label, before, after]) => (
          <tr className="border-b border-line" key={label}>
            <th className="py-3 pr-3 font-semibold" scope="row">
              {label}
            </th>
            <td className="py-3 pr-3 tabular-nums">
              {formatKilometres(before)}
            </td>
            <td className="py-3 tabular-nums">
              {before === after ? (
                <span className="text-text-muted">Sem alteração</span>
              ) : (
                <strong>{formatKilometres(after)}</strong>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
