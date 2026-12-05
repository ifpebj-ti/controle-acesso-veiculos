import type { ComponentProps } from "react";

import { StatusBadge } from "../../../components/ui/StatusBadge";

const badges = new Map<string, ComponentProps<typeof StatusBadge>>([
  ["Pendente", { label: "Aguardando conferência do papel", tone: "warning" }],
  ["Conferida", { label: "Papel conferido", tone: "success" }],
  ["Recusada", { label: "Conferência do papel recusada", tone: "danger" }],
]);

export function PaperReviewStatusBadge({
  status,
}: {
  status: string | null | undefined;
}) {
  if (status == null) {
    return null;
  }

  const badge = badges.get(status) ?? {
    label: "Situação da conferência indisponível",
    tone: "neutral" as const,
  };

  return (
    <div className="mt-2">
      <StatusBadge {...badge} />
    </div>
  );
}
