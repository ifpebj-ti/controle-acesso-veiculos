import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { AccessRecord } from "../types";
import { AccessDetailsDialog } from "./AccessDetailsDialog";

const record: AccessRecord = {
  id: 10,
  vehicleId: 3,
  plate: "DEM1A23",
  personId: 2,
  driverName: "Pessoa fictícia",
  categoryName: "Federal",
  objective: "Atendimento fictício",
  entryAtUtc: "2026-12-01T12:00:00.000Z",
  exitAtUtc: null,
  status: "Aberto",
  createdById: 4,
  updatedById: null,
  observation: null,
};

function renderDetails(
  accessRecord: AccessRecord,
  {
    onClose = vi.fn(),
    onCorrect,
    returnFocusTo = null,
  }: {
    onClose?: () => void;
    onCorrect?: () => void;
    returnFocusTo?: HTMLElement | null;
  } = {},
) {
  const view = render(
    <AccessDetailsDialog
      onClose={onClose}
      onCorrect={onCorrect}
      record={accessRecord}
      returnFocusTo={returnFocusTo}
    />,
  );
  return {
    ...view,
    dialog: within(
      screen.getByRole("dialog", { name: "Detalhes do registro" }),
    ),
  };
}

describe("AccessDetailsDialog", () => {
  it.each([
    ["Recusada", "Conferência do papel recusada"],
    ["Conferida", "Papel conferido"],
  ])("shows the paper review state %s", (paperReviewStatus, label) => {
    const { dialog } = renderDetails({ ...record, paperReviewStatus });
    expect(dialog.getByText(label)).toBeVisible();
  });

  it("shows no paper review state when the access did not come from paper", () => {
    const { dialog } = renderDetails({ ...record, paperReviewStatus: null });
    expect(dialog.queryByText(/papel/i)).not.toBeInTheDocument();
  });

  it("shows open access without inventing a departure, event or vehicle type", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-12-01T12:42:00.000Z"));
      const { dialog } = renderDetails({
        ...record,
        eventAuthorizationName: "  ",
        vehicleType: "  ",
        observation: "  ",
      });

      expect(dialog.getAllByText("Em aberto")).toHaveLength(2);
      expect(dialog.getByText("Saída ainda não registrada")).toBeVisible();
      expect(dialog.getAllByText("Em andamento há 42 min")).toHaveLength(2);
      expect(dialog.getByText("Tipo de veículo não informado")).toBeVisible();
      expect(dialog.getByText("Categoria: Servidor federal")).toBeVisible();
      expect(dialog.getByText("Registrado pelo usuário #4.")).toBeVisible();
      expect(
        dialog.getByText("Nenhuma observação registrada para este acesso."),
      ).toBeVisible();
      expect(dialog.queryByText("Evento")).not.toBeInTheDocument();
      expect(
        dialog.queryByRole("button", { name: "Solicitar correção" }),
      ).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows the recorded duration on normal closure", () => {
    const { dialog } = renderDetails({
      ...record,
      status: "Encerrado",
      exitAtUtc: "2026-12-01T13:07:00.000Z",
      closureType: "Normal",
    });

    expect(dialog.getAllByText("Já saiu")).toHaveLength(2);
    expect(dialog.getByText("Saída registrada")).toBeVisible();
    expect(dialog.getAllByText("1 h 07 min")).toHaveLength(2);
    expect(
      dialog.queryByRole("heading", { name: "Já saiu e ninguém registrou" }),
    ).not.toBeInTheDocument();
  });

  it("separates an unknown departure time from the regularization timestamp", () => {
    const { dialog } = renderDetails({
      ...record,
      status: "Encerrado",
      closureType: "Excepcional",
      regularizedAtUtc: "2026-12-02T12:00:00.000Z",
      exceptionalClosureReason: "RegistroDeSaidaOmitido",
      exceptionalClosureObservation: "Conferido no livro da portaria.",
    });

    // The badge, the general information and the title of the explanation.
    expect(dialog.getAllByText("Já saiu e ninguém registrou")).toHaveLength(3);
    expect(dialog.getByText("Saída sem horário conhecido")).toBeVisible();
    expect(dialog.getAllByText("Tempo total desconhecido")).toHaveLength(2);
    expect(dialog.getByText(/^Registrada em:/)).toBeVisible();
    expect(dialog.getByText("Motivo: Registro de saída omitido")).toBeVisible();
    expect(
      dialog.getByText("Observação: Conferido no livro da portaria."),
    ).toBeVisible();
  });

  it("preserves the departure and a historical reason on an exceptional closure", () => {
    const { dialog } = renderDetails({
      ...record,
      status: "Encerrado",
      exitAtUtc: "2026-12-01T12:19:00.000Z",
      closureType: "EXCEPCIONAL",
      exceptionalClosureReason: "Motivo histórico",
      exceptionalClosureObservation: "  ",
    });

    expect(dialog.getAllByText("Já saiu e ninguém registrou")).toHaveLength(3);
    expect(dialog.getByText("Saída observada")).toBeVisible();
    expect(dialog.getAllByText("19 min")).toHaveLength(2);
    expect(dialog.getByText("Motivo: Motivo histórico")).toBeVisible();
    expect(dialog.queryByText(/^Observação:/)).not.toBeInTheDocument();
    expect(dialog.queryByText(/^Registrada em:/)).not.toBeInTheDocument();
  });

  it("keeps the exceptional status when a historical record has no reason", () => {
    const { dialog } = renderDetails({
      ...record,
      status: "Encerrado",
      closureType: "Excepcional",
    });

    expect(
      dialog.getByRole("heading", { name: "Já saiu e ninguém registrou" }),
    ).toBeVisible();
    expect(dialog.getByText("Saída sem horário conhecido")).toBeVisible();
    expect(dialog.queryByText(/^Motivo:/)).not.toBeInTheDocument();
  });

  it("wraps keyboard focus and returns it to the opening button on close", async () => {
    const user = userEvent.setup();
    render(<button type="button">Ver detalhes</button>);
    const opener = screen.getByRole("button", { name: "Ver detalhes" });
    opener.focus();
    const onClose = vi.fn();
    const onCorrect = vi.fn();
    const { dialog, unmount } = renderDetails(record, {
      onClose,
      onCorrect,
      returnFocusTo: opener,
    });
    const close = dialog.getByRole("button", {
      name: "Fechar detalhes do registro",
    });
    const correct = dialog.getByRole("button", { name: "Solicitar correção" });

    expect(close).toHaveFocus();
    await user.tab({ shift: true });
    expect(correct).toHaveFocus();
    await user.tab();
    expect(close).toHaveFocus();
    await user.tab();
    expect(dialog.getByRole("button", { name: "Fechar" })).toHaveFocus();
    await user.tab();
    expect(correct).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(onCorrect).toHaveBeenCalledOnce();
    expect(onClose).not.toHaveBeenCalled();

    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledOnce();
    unmount();
    expect(opener).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledOnce();
  });
});
