/**
 * Proposal to be validated with the Transporte sector (issue #1073).
 * The API keeps receiving the itinerary as one text, so changing this list
 * does not change stored records.
 */
export const itineraryMaxLength = 500;

export interface ItineraryOption {
  detailError?: string;
  detailLabel: string;
  detailPlaceholder?: string;
  detailRequired: boolean;
  value: string;
}

const optionalDetail = {
  detailLabel: "Observação",
  detailRequired: false,
} as const;

export const itineraryOptions: readonly ItineraryOption[] = [
  { value: "Rota de alunos", ...optionalDetail },
  {
    detailError: "Informe a cidade de destino.",
    detailLabel: "Cidade de destino",
    detailPlaceholder: "Ex.: Caruaru, visita técnica",
    detailRequired: true,
    value: "Viagem para outra cidade",
  },
  { value: "Serviço na cidade", ...optionalDetail },
  { value: "Abastecimento ou manutenção", ...optionalDetail },
  {
    detailError: "Descreva o que será feito.",
    detailLabel: "O que será feito",
    detailRequired: true,
    value: "Outro",
  },
];

export function findItineraryOption(value: string) {
  return itineraryOptions.find((option) => option.value === value);
}

export function composeItinerary(option: string, detail: string) {
  const text = detail.trim();
  return text ? `${option}: ${text}` : option;
}

/** Characters left for the detail once the option and separator are counted. */
export function itineraryDetailMaxLength(option: string) {
  return itineraryMaxLength - composeItinerary(option, "x").length + 1;
}
