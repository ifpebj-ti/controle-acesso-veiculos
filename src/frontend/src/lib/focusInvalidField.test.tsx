import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

import { focusInvalidField } from "./focusInvalidField";

function renderForm() {
  render(
    <>
      <input aria-label="Busca" />
      <form aria-label="Cadastro">
        <input aria-label="Nome" />
        <input aria-invalid="true" aria-label="Placa" />
      </form>
    </>,
  );
  return screen.getByRole("form");
}

it.each(["Nome", null])("moves to the invalid field from %s", (label) => {
  const form = renderForm();
  if (label) screen.getByLabelText(label).focus();
  focusInvalidField(form);
  expect(screen.getByLabelText("Placa")).toHaveFocus();
});

it("leaves the person who already went to another field", () => {
  const form = renderForm();
  screen.getByLabelText("Busca").focus();
  focusInvalidField(form);
  expect(screen.getByLabelText("Busca")).toHaveFocus();
});
