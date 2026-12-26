import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { searchCorrectionRequests } from "../access-corrections/service";
import { searchMileageCorrections } from "../institutional-usages/mileage-corrections/service";
import { searchPaperImports } from "../paper-reconciliation/paperImportService";
import { PendingDecisions } from "./PendingDecisions";

vi.mock("../access-corrections/service", () => ({
  searchCorrectionRequests: vi.fn(),
}));
vi.mock("../institutional-usages/mileage-corrections/service", () => ({
  searchMileageCorrections: vi.fn(),
}));
vi.mock("../paper-reconciliation/paperImportService", () => ({
  searchPaperImports: vi.fn(),
}));

const userId = 7;
const page = (items: object[], totalCount = items.length) =>
  ({ items, page: 1, pageSize: 25, totalCount, totalPages: 1 }) as never;

function Destination() {
  const { state } = useLocation();
  return <p>Destino {JSON.stringify(state)}</p>;
}

function renderBlock() {
  render(
    <MemoryRouter>
      <Routes>
        <Route element={<PendingDecisions userId={userId} />} path="/" />
        <Route element={<Destination />} path="*" />
      </Routes>
    </MemoryRouter>,
  );
}

describe("PendingDecisions", () => {
  beforeEach(() => {
    vi.mocked(searchCorrectionRequests).mockResolvedValue(page([]));
    vi.mocked(searchMileageCorrections).mockResolvedValue(page([]));
    vi.mocked(searchPaperImports).mockResolvedValue(page([]));
  });

  it("counts each queue without the items of the person", async () => {
    vi.mocked(searchMileageCorrections).mockResolvedValue(
      page([{ requestedByUserId: userId }, { requestedByUserId: 2 }]),
    );
    vi.mocked(searchPaperImports).mockResolvedValue(
      page([{ importedById: 3 }], 30),
    );
    renderBlock();

    expect(
      await screen.findByRole("link", {
        name: "1 Quilometragem da frota pedido de correção",
      }),
    ).toHaveAttribute("href", "/utilizacoes-institucionais");
    expect(
      await screen.findByRole("link", {
        name: "30 Registros em papel linhas para conferir",
      }),
    ).toHaveAttribute("href", "/contingencia/transcricoes");
    expect(screen.getAllByRole("link")).toHaveLength(2);
    expect(screen.getByRole("status")).toHaveTextContent(
      "1 item foi pedido ou digitado por você. Outra pessoa do Transporte decide.",
    );
    expect(searchCorrectionRequests).toHaveBeenCalledWith("Pendente", 1);
  });

  it("asks the destination to open the queue", async () => {
    vi.mocked(searchCorrectionRequests).mockResolvedValue(
      page([{ requestedByUserId: 2 }]),
    );
    renderBlock();

    await userEvent.click(
      await screen.findByRole("link", { name: /Correção de acesso/ }),
    );
    expect(screen.getByText('Destino {"showPending":true}')).toBeVisible();
  });

  it("says when nothing waits", async () => {
    renderBlock();

    expect(screen.queryByText("Nada aguarda sua decisão.")).toBeNull();
    expect(await screen.findByText("Nada aguarda sua decisão.")).toBeVisible();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("never turns a failure into zero and keeps the other counts", async () => {
    vi.mocked(searchPaperImports).mockRejectedValueOnce(new Error("offline"));
    vi.mocked(searchMileageCorrections).mockResolvedValue(
      page([{ requestedByUserId: 2 }]),
    );
    renderBlock();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível consultar: Registros em papel.",
    );
    expect(
      await screen.findByRole("link", { name: /Quilometragem/ }),
    ).toBeVisible();
    expect(screen.queryByText("Nada aguarda sua decisão.")).toBeNull();

    await userEvent.click(
      screen.getByRole("button", { name: "Tentar novamente" }),
    );
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(searchPaperImports).toHaveBeenCalledTimes(2);
  });
});
