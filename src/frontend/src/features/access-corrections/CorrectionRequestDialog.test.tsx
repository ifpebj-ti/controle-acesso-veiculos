import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { terminalCorrection } from "../../test/correctionReviewFixtures";
import { CorrectionRequestDialog } from "./CorrectionRequestDialog";
import { CorrectionReviewScope } from "./CorrectionReviewScope";
import { correctionRequestSchema } from "./schemas";

function show(names: object) {
  render(
    <CorrectionReviewScope>
      <CorrectionRequestDialog
        onClose={vi.fn()}
        onUpdated={vi.fn()}
        profileName="SetorTransporte"
        request={correctionRequestSchema.parse({
          ...terminalCorrection("Aprovada"),
          decidedByUserId: 2,
          ...names,
        })}
        returnFocusTo={null}
        userId={3}
      />
    </CorrectionReviewScope>,
  );
  return screen.getByRole("dialog");
}

it("names who asked and who decided", () => {
  const dialog = show({
    decidedByName: "Pessoa Revisora Fictícia",
    requestedByName: "Pessoa Porteira Fictícia",
  });
  expect(dialog).toHaveTextContent(/Solicitado por\s*Pessoa Porteira Fictícia/);
  expect(dialog).toHaveTextContent("Aprovada · Pessoa Revisora Fictícia");
  expect(dialog).not.toHaveTextContent("Usuário #");
});

it.each([{}, { decidedByName: null, requestedByName: null }])(
  "keeps the account numbers without names in %j",
  (names) => {
    const dialog = show(names);
    expect(dialog).toHaveTextContent("Usuário #1");
    expect(dialog).toHaveTextContent("Usuário #2");
  },
);
