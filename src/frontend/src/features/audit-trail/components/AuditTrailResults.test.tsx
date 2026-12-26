import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { expectNoSeriousAccessibilityViolations } from "../../../test/accessibility";
import type { AuditEntry, AuditTrailPage } from "../types";
import { AuditTrailResults } from "./AuditTrailResults";

const entry: AuditEntry = {
  action: "Alteracao",
  actorName: "Conta Fictícia Um",
  actorProfile: "SetorTransporte",
  actorType: "Human",
  actorUserId: 1,
  details:
    "Administrator changed the account profile and authentication boundary.",
  entity: "Usuario",
  id: 11,
  recordId: 2,
  report: null,
  subject: { name: "Conta Fictícia Dois", plate: null },
  occurredAtUtc: "2030-06-10T11:00:00Z",
  previousState: { profileName: "Porteiro", authenticationMethod: "Google" },
  newState: {
    profileName: "Vigilante",
    reason: "Justificativa fictícia",
    unknown: { keep: "Valor futuro" },
  },
};
const page: AuditTrailPage = {
  items: [entry],
  page: 1,
  pageSize: 25,
  totalCount: 1,
  totalPages: 1,
};

function show(item = entry) {
  return render(
    <AuditTrailResults
      onPageChange={vi.fn()}
      page={{ ...page, items: [item] }}
      status="ready"
    />,
  );
}

const openDetails = () =>
  userEvent.click(screen.getByText("Detalhes", { exact: false }));
const field = (label: string) =>
  screen.getByText(label, { selector: "dt" }).parentElement!;

describe("AuditTrailResults", () => {
  it("answers what, to whom, who and when, and keeps the numbers in the details", async () => {
    show();
    expect(
      screen.getByRole("heading", { name: "Perfil da conta alterado" }),
    ).toBeVisible();
    expect(screen.getByText("Conta Fictícia Dois")).toBeVisible();
    expect(
      screen.getByText(/^por Conta Fictícia Um \(Setor de Transporte\)$/),
    ).toBeVisible();
    expect(document.querySelector("time")).toHaveAttribute(
      "dateTime",
      entry.occurredAtUtc,
    );
    expect(screen.getByText("#11")).not.toBeVisible();

    await openDetails();
    expect(field("Evento de auditoria")).toHaveTextContent("#11");
    expect(field("Quem")).toHaveTextContent(
      "Usuário #1 (nome e perfil de hoje)",
    );
    expect(field("Registro")).toHaveTextContent("Conta de acesso #2");
    expect(field("Entidade e ação")).toHaveTextContent("Usuario, Alteração");
    expect(field("Descrição original")).toHaveTextContent(entry.details!);
  });

  it("draws the plate and names the record on the button of a screen reader", () => {
    show({
      ...entry,
      entity: "RegistroAcesso",
      action: "Inclusao",
      previousState: null,
      newState: { status: "Aberto" },
      subject: { name: null, plate: "ABC1D23" },
    });
    expect(screen.getByText("ABC1D23")).toHaveClass("vehicle-plate");
    expect(document.querySelector("summary")).toHaveTextContent(
      "Detalhes de Entrada registrada, ABC1D23",
    );
  });

  it("compares before and after and keeps free reasons and unknown data", async () => {
    show();
    await openDetails();
    expect(field("Perfil")).toHaveTextContent(
      "PerfilAntes: PorteiroDepois: Vigilante",
    );
    expect(field("Forma de entrar")).toHaveTextContent("Antes: Google");
    expect(field("Justificativa")).toHaveTextContent("Justificativa fictícia");
    expect(field("unknown")).toHaveTextContent('{"keep":"Valor futuro"}');
  });

  it("calls the typed reason of a direct correction by its name", async () => {
    show({
      ...entry,
      entity: "RegistroAcesso",
      details: "Motivo fictício digitado",
      previousState: null,
      newState: { changedFields: ["objective"] },
    });
    await openDetails();
    expect(field("Justificativa")).toHaveTextContent(
      "Motivo fictício digitado",
    );
    expect(field("Campos alterados")).toHaveTextContent("objetivo");
  });

  it("shows a report without the period that was consulted", async () => {
    show({
      ...entry,
      action: "Consulta",
      entity: "AdministrativeReport",
      details:
        '{"Operation":"Export","ReportType":"VehicleMovements","From":"2030-01-02","To":"2030-01-03","Result":"Success"}',
      previousState: null,
      newState: null,
      report: {
        operation: "Export",
        reportType: "VehicleMovements",
        result: "Success",
      },
      subject: null,
    });
    expect(
      screen.getByRole("heading", { name: "Relatório baixado em PDF" }),
    ).toBeVisible();
    await openDetails();
    expect(field("Resultado")).toHaveTextContent("Concluído");
    expect(document.body).not.toHaveTextContent("2030-01-02");
  });

  it("does not say that the person caused the lock of the account", () => {
    show({
      ...entry,
      action: "Login",
      recordId: 1,
      previousState: null,
      newState: { outcome: "AccountLocked" },
      subject: { name: "Conta Fictícia Um", plate: null },
    });
    expect(
      screen.getByText("Conta de Conta Fictícia Um (Setor de Transporte)"),
    ).toBeVisible();
  });

  it("uses neutral text for an unknown entity and preserves hostile/long content as text", async () => {
    const unsafe = '<img src=x onerror="alert(1)">';
    const long = "X".repeat(2000);
    show({
      ...entry,
      entity: "FutureEntity",
      details: unsafe,
      previousState: ["future", 0, false],
      newState: { unknown: long, note: unsafe },
      subject: null,
    });
    expect(
      screen.getByRole("heading", { name: "Alteração registrada" }),
    ).toBeVisible();
    await openDetails();
    expect(field("Entidade e ação")).toHaveTextContent("FutureEntity");
    expect(field("Descrição original")).toHaveTextContent(unsafe);
    expect(field("Conteúdo")).toHaveTextContent('["future",0,false]');
    expect(field("unknown")).toHaveTextContent(long);
    expect(field("note")).toHaveTextContent(unsafe);
    expect(document.querySelector("img[src='x']")).toBeNull();
  });

  it("keeps a single disclosure in Tab order and preserves focus on activation", async () => {
    show();
    const user = userEvent.setup();
    const summary = document.querySelector("summary")!;
    expect(document.querySelectorAll("summary")).toHaveLength(1);
    await user.tab();
    expect(summary).toHaveFocus();
    // Native summary keyboard activation is checked in the real-browser run;
    // jsdom 30 does not implement that browser default action.
    await user.click(summary);
    expect(summary.closest("details")).toHaveAttribute("open");
    expect(summary).toHaveFocus();
    await user.click(summary);
    expect(summary.closest("details")).not.toHaveAttribute("open");
  });

  it("preserves null states and system authorship", async () => {
    show({
      ...entry,
      actorName: null,
      actorProfile: null,
      actorType: "System",
      actorUserId: null,
      previousState: null,
      newState: null,
      details: null,
    });
    await openDetails();
    expect(screen.getByText("pelo sistema")).toBeVisible();
    expect(field("Quem")).toHaveTextContent("Sistema");
    expect(screen.queryByText("Dados gravados")).not.toBeInTheDocument();
    expect(screen.queryByText("Descrição original")).not.toBeInTheDocument();
  });

  it("preserves pagination and read states without presenting failure as empty", async () => {
    const next = vi.fn();
    const { rerender } = render(
      <AuditTrailResults
        page={{ ...page, totalPages: 2, totalCount: 26 }}
        status="ready"
        onPageChange={next}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Próxima" }));
    expect(next).toHaveBeenCalledExactlyOnceWith(2);
    rerender(
      <AuditTrailResults page={null} status="loading" onPageChange={next} />,
    );
    expect(screen.getByText("Carregando eventos de auditoria…")).toBeVisible();
    for (const status of ["error", "denied"] as const) {
      rerender(
        <AuditTrailResults page={null} status={status} onPageChange={next} />,
      );
      expect(
        screen.queryByText("Nenhum evento encontrado"),
      ).not.toBeInTheDocument();
    }
    rerender(
      <AuditTrailResults
        page={{ ...page, items: [], totalCount: 0, totalPages: 0 }}
        status="ready"
        onPageChange={next}
      />,
    );
    expect(screen.getByText("Nenhum evento encontrado")).toBeVisible();
  });

  it("has no serious automated accessibility violations with expanded states", async () => {
    const { container } = show();
    await openDetails();
    await expectNoSeriousAccessibilityViolations(container);
  });
});
