import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useAuthenticatedSession } from "../features/authentication";
import {
  searchPaperImports,
  type PaperImportPage,
} from "../features/paper-reconciliation/paperImportService";
import { PaperImportsPage } from "./PaperImportsPage";

vi.mock("../features/authentication", () => ({
  useAuthenticatedSession: vi.fn(),
}));
vi.mock(
  "../features/paper-reconciliation/paperImportService",
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import("../features/paper-reconciliation/paperImportService")
    >()),
    searchPaperImports: vi.fn(),
  }),
);

const session: ReturnType<typeof useAuthenticatedSession> = {
  completePasswordChange: vi.fn(),
  expiresAtUtc: null,
  login: vi.fn(),
  logout: vi.fn(),
  restoreExternalSession: vi.fn(),
  sessionEndReason: null,
  sessionNotice: null,
  status: "authenticated",
  user: {
    id: 1,
    email: "fixture@example.test",
    profileName: "Porteiro",
    requiresPasswordChange: false,
  },
};
const page: PaperImportPage = {
  items: [
    {
      accessRecordId: 9,
      lineNumber: 5,
      importedAtUtc: "2026-12-05T14:00:00Z",
      observedEntryAtUtc: "2026-12-05T13:00:00Z",
      observedExitAtUtc: null,
      reviewStatus: "Pendente",
      reviewReason: null,
      reviewedAtUtc: null,
      driverName: "Pessoa fictícia",
      plate: "ABC1D23",
      justification: "Importação fictícia",
      paperAuthorReference: "Autor da folha de ensaio",
    },
  ],
  page: 1,
  pageSize: 25,
  totalCount: 26,
};

describe("PaperImportsPage", () => {
  beforeEach(() => {
    vi.mocked(searchPaperImports).mockReset();
    vi.mocked(useAuthenticatedSession).mockReturnValue(session);
  });

  it("displays the original time separately from import time and filters from page one", async () => {
    vi.mocked(searchPaperImports)
      .mockResolvedValueOnce(page)
      .mockResolvedValueOnce({ ...page, page: 2 })
      .mockResolvedValueOnce({ ...page, items: [], totalCount: 0 });
    const user = userEvent.setup();
    render(<PaperImportsPage />);

    expect(await screen.findByText("Pendente · Linha 5")).toBeVisible();
    await user.click(screen.getByText("Detalhes da transcrição"));
    expect(screen.getByText(/Entrada observada:.*10:00/)).toBeVisible();
    expect(screen.getByText(/Digitada em:.*11:00/)).toBeVisible();
    expect(screen.getByText("Saída observada: Não anotada")).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Próxima" }));
    expect(await screen.findByText("Página 2 · 26 registros")).toBeVisible();
    expect(searchPaperImports).toHaveBeenLastCalledWith(
      2,
      undefined,
      expect.any(AbortSignal),
    );

    await user.selectOptions(
      screen.getByLabelText("Situação da conferência"),
      "Recusada",
    );
    expect(
      await screen.findByText("Nenhuma transcrição nesta página"),
    ).toBeVisible();
    expect(searchPaperImports).toHaveBeenLastCalledWith(
      1,
      "Recusada",
      expect.any(AbortSignal),
    );
  });

  it("discards the previous identity request when the session changes", async () => {
    let finishPrevious!: (data: PaperImportPage) => void;
    vi.mocked(searchPaperImports)
      .mockReturnValueOnce(
        new Promise((resolve) => {
          finishPrevious = resolve;
        }),
      )
      .mockResolvedValueOnce({ ...page, items: [], totalCount: 0 });
    const view = render(<PaperImportsPage />);

    vi.mocked(useAuthenticatedSession).mockReturnValue({
      ...session,
      user: { ...session.user, id: 2, profileName: "SetorTransporte" },
    });
    view.rerender(<PaperImportsPage />);
    expect(
      await screen.findByText("Nenhuma transcrição nesta página"),
    ).toBeVisible();

    await act(async () => finishPrevious(page));
    expect(screen.queryByText("Pendente · Linha 5")).not.toBeInTheDocument();
    expect(vi.mocked(searchPaperImports).mock.calls[0][2].aborted).toBe(true);
  });

  it("uses the singular form for a single transcription", async () => {
    vi.mocked(searchPaperImports).mockResolvedValueOnce({
      ...page,
      totalCount: 1,
    });
    render(<PaperImportsPage />);
    expect(await screen.findByText("Página 1 · 1 registro")).toBeVisible();
  });

  it("allows retrying the current page after a failure", async () => {
    vi.mocked(searchPaperImports)
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(page);
    render(<PaperImportsPage />);
    expect(await screen.findByRole("alert")).toBeVisible();

    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(await screen.findByText("Pendente · Linha 5")).toBeVisible();
    expect(searchPaperImports).toHaveBeenCalledTimes(2);
  });
});
