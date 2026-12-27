import { useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";

import { runFramesBeforeRender } from "../../../test/animationFrame";
import { selectFieldOption } from "../../../test/selectField";
import { PreregistrationForm } from "./PreregistrationForm";

const refusal = "Confira a placa informada.";

function RefusingHost({ onSend }: { onSend: () => void }) {
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  return (
    <PreregistrationForm
      onCancel={vi.fn()}
      onSubmit={async () => {
        onSend();
        await Promise.resolve();
        setServerErrors({ plate: refusal });
        return false;
      }}
      serverErrors={serverErrors}
    />
  );
}

it("moves the focus to the refused field even when the frame comes before the render", async () => {
  const user = userEvent.setup();
  const onSend = vi.fn();
  render(<RefusingHost onSend={onSend} />);
  await user.type(screen.getByLabelText("Nome completo"), "Pessoa Fictícia");
  await selectFieldOption(
    user,
    screen.getByRole("combobox", { name: "Vínculo" }),
    "Aluno",
  );
  fireEvent.change(
    screen.getByLabelText(/nascimento/i, { selector: "input[type=date]" }),
    {
      target: { value: "2000-01-01" },
    },
  );
  await user.click(screen.getByRole("checkbox"));
  const plate = screen.getByRole("textbox", { name: "Placa do veículo" });
  await user.type(plate, "QAZ8R13");
  await selectFieldOption(
    user,
    screen.getByRole("combobox", { name: "Tipo do veículo" }),
    "Automóvel",
  );
  runFramesBeforeRender();

  await user.click(screen.getByRole("button", { name: "Pré-cadastrar" }));

  expect(await screen.findByText(refusal)).toBeVisible();
  await waitFor(() => expect(plate).toHaveFocus());
  expect(onSend).toHaveBeenCalledOnce();
});
