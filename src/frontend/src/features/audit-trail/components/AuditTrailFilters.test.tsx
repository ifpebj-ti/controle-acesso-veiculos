import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { selectFieldOption } from "../../../test/selectField";
import type {
  AuditTrailFilterErrors,
  AuditTrailFilters as FilterValues,
} from "../types";
import { AuditTrailFilters } from "./AuditTrailFilters";

const initialDraft: FilterValues = {
  fromUtc: "2026-12-01T08:00",
  toUtc: "2026-12-10T18:00",
  action: "",
  entity: "",
  page: 1,
  pageSize: 20,
};

function renderFilters({
  disabled = false,
  errors = {},
}: {
  disabled?: boolean;
  errors?: AuditTrailFilterErrors;
} = {}) {
  const onApply = vi.fn();
  const onChange = vi.fn();
  const onClear = vi.fn();

  function FilterHarness() {
    const [draft, setDraft] = useState(initialDraft);
    return (
      <AuditTrailFilters
        allSubjects
        disabled={disabled}
        draft={draft}
        errors={errors}
        onApply={onApply}
        onChange={(next) => {
          onChange(next);
          setDraft(next);
        }}
        onClear={() => {
          onClear();
          setDraft(initialDraft);
        }}
      />
    );
  }

  render(<FilterHarness />);
  return { onApply, onChange, onClear };
}

describe("AuditTrailFilters", () => {
  it("offers only the actions the system records", async () => {
    const user = userEvent.setup();
    renderFilters();
    await user.click(screen.getByLabelText("Ação"));

    expect(
      screen.getAllByRole("option").map((option) => option.dataset.value),
    ).toEqual(["", "Inclusao", "Alteracao", "Consulta", "Login", "Logout"]);
  });

  it("associates API errors with every affected field and preserves period guidance", () => {
    const errors = {
      period: "Revise o período.",
      action: "Revise a ação.",
      entity: "Revise a entidade.",
      recordId: "Revise o ID do registro.",
      actor: "Origem incompatível.",
      actorUserId: "Revise o ID do usuário.",
      page: "Revise a página.",
    };
    renderFilters({ errors });

    for (const label of ["Início do período", "Fim do período"]) {
      const field = screen.getByLabelText(label);
      expect(field).toBeInvalid();
      expect(field).toHaveAccessibleDescription(
        /até 90 dias.*Revise o período\./,
      );
    }

    for (const [label, message] of [
      ["Ação", errors.action],
      ["Assunto", errors.entity],
      ["ID do registro", errors.recordId],
      ["Origem", errors.actor],
    ]) {
      const field = screen.getByLabelText(label);
      expect(field).toBeInvalid();
      expect(field).toHaveAccessibleDescription(message);
    }

    const actorId = screen.getByLabelText("ID do usuário");
    expect(actorId).toBeInvalid();
    expect(actorId).toHaveAccessibleDescription(
      "Revise o ID do usuário. Origem incompatível.",
    );
    expect(screen.getByText(errors.page)).toHaveAttribute("role", "alert");
  });

  it("describes an origin conflict on the user ID even without an ID-specific error", () => {
    renderFilters({
      errors: { actor: "Origem incompatível.", pageSize: "Limite inválido." },
    });

    const actorId = screen.getByLabelText("ID do usuário");
    expect(actorId).toBeInvalid();
    expect(actorId).toHaveAccessibleDescription("Origem incompatível.");
    expect(screen.getByText("Limite inválido.")).toHaveAttribute(
      "role",
      "alert",
    );
  });

  it("keeps person, system and any origin distinct in the draft", async () => {
    const user = userEvent.setup();
    const { onChange } = renderFilters();
    const actor = screen.getByRole("combobox", { name: "Origem" });

    await selectFieldOption(user, actor, "human");
    expect(actor).toHaveTextContent("Pessoa usuária");
    expect(onChange).toHaveBeenLastCalledWith({
      ...initialDraft,
      systemOnly: false,
    });

    await selectFieldOption(user, actor, "system");
    expect(actor).toHaveTextContent("Sistema");
    expect(onChange).toHaveBeenLastCalledWith({
      ...initialDraft,
      systemOnly: true,
    });

    await selectFieldOption(user, actor, "");
    expect(actor).toHaveTextContent("Todas");
    expect(onChange).toHaveBeenLastCalledWith({
      ...initialDraft,
      systemOnly: undefined,
    });
  });

  it("keeps the selected action, entity and both dates in the draft", async () => {
    const user = userEvent.setup();
    const { onChange } = renderFilters();
    fireEvent.change(screen.getByLabelText("Início do período"), {
      target: { value: "2026-12-02T09:00" },
    });
    fireEvent.change(screen.getByLabelText("Fim do período"), {
      target: { value: "2026-12-03T17:00" },
    });
    await userEvent.click(screen.getByText("Mais filtros"));
    await selectFieldOption(
      user,
      screen.getByRole("combobox", { name: "Assunto" }),
      "EventoAcesso",
    );
    await selectFieldOption(
      user,
      screen.getByRole("combobox", { name: "Ação" }),
      "Alteracao",
    );

    expect(onChange).toHaveBeenLastCalledWith({
      ...initialDraft,
      action: "Alteracao",
      entity: "EventoAcesso",
      fromUtc: "2026-12-02T09:00",
      toUtc: "2026-12-03T17:00",
    });
  });

  it("uses numeric IDs and removes their filters when fields are cleared", async () => {
    const user = userEvent.setup();
    const { onApply, onChange, onClear } = renderFilters();
    const recordId = screen.getByRole("spinbutton", { name: "ID do registro" });
    const actorId = screen.getByRole("spinbutton", { name: "ID do usuário" });

    fireEvent.change(recordId, { target: { value: "42" } });
    fireEvent.change(actorId, { target: { value: "7" } });
    expect(onChange).toHaveBeenLastCalledWith({
      ...initialDraft,
      actorUserId: 7,
      recordId: 42,
    });
    await user.click(screen.getByRole("button", { name: "Aplicar filtros" }));
    expect(onApply).toHaveBeenCalledOnce();

    fireEvent.change(recordId, { target: { value: "" } });
    fireEvent.change(actorId, { target: { value: "" } });
    expect(onChange).toHaveBeenLastCalledWith({
      ...initialDraft,
      actorUserId: undefined,
      recordId: undefined,
    });

    await user.click(screen.getByRole("button", { name: "Limpar" }));
    expect(onClear).toHaveBeenCalledOnce();
    expect(onApply).toHaveBeenCalledOnce();
  });

  it("does not change or apply filters while the search controls are disabled", async () => {
    const user = userEvent.setup();
    const { onApply, onChange, onClear } = renderFilters({ disabled: true });
    for (const label of [
      "Início do período",
      "Fim do período",
      "Ação",
      "Assunto",
      "ID do registro",
      "Origem",
      "ID do usuário",
      "Aplicar filtros",
      "Limpar",
    ]) {
      const control =
        label === "Aplicar filtros" || label === "Limpar"
          ? screen.getByRole("button", { name: label })
          : screen.getByLabelText(label);
      expect(control).toBeDisabled();
    }
    await user.click(screen.getByRole("button", { name: "Aplicar filtros" }));
    await user.click(screen.getByRole("button", { name: "Limpar" }));
    expect(onApply).not.toHaveBeenCalled();
    expect(onClear).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("AuditTrailFilters extra section", () => {
  const show = (
    filters: Partial<FilterValues> = {},
    errors: AuditTrailFilterErrors = {},
  ) =>
    render(
      <AuditTrailFilters
        allSubjects
        disabled={false}
        draft={{ ...initialDraft, ...filters }}
        errors={errors}
        onApply={vi.fn()}
        onChange={vi.fn()}
        onClear={vi.fn()}
      />,
    );

  it("keeps the technical filters aside until they are asked for", async () => {
    show();
    expect(screen.getByLabelText("Ação")).toBeVisible();
    expect(screen.getByLabelText("Assunto")).not.toBeVisible();

    await userEvent.click(screen.getByText("Mais filtros"));
    expect(screen.getByLabelText("Assunto")).toBeVisible();
  });

  it.each([
    [true, true],
    [false, false],
  ])(
    "offers accounts and reports only in the full trail: %s",
    async (allSubjects, offered) => {
      const user = userEvent.setup();
      render(
        <AuditTrailFilters
          allSubjects={allSubjects}
          disabled={false}
          draft={initialDraft}
          errors={{}}
          onApply={vi.fn()}
          onChange={vi.fn()}
          onClear={vi.fn()}
        />,
      );
      await user.click(screen.getByText("Mais filtros"));
      await user.click(screen.getByRole("combobox", { name: "Assunto" }));
      expect(screen.getByRole("option", { name: "Veículo" })).toBeVisible();
      for (const name of ["Conta de acesso", "Relatório administrativo"])
        expect(Boolean(screen.queryByRole("option", { name }))).toBe(offered);
    },
  );

  it("says how many closed filters are in use", () => {
    show({ actorUserId: 4, systemOnly: false });
    expect(screen.getByText("Mais filtros (2 em uso)")).toBeVisible();
  });

  it("opens the section of a refused field", () => {
    show({ entity: "x" }, { entity: "Entidade inválida." });
    expect(screen.getByText("Entidade inválida.")).toBeVisible();
  });
});
