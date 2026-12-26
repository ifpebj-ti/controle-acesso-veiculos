export function formatKilometres(value: number | null) {
  return value === null ? "Sem retorno" : `${value.toLocaleString("pt-BR")} km`;
}

export function vehicleName(trip: {
  plate: string | null;
  vehicleIdentification: string | null;
}) {
  return (
    trip.plate ?? trip.vehicleIdentification ?? "Veículo sem identificação"
  );
}
