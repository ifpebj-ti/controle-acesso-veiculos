import { render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";

import { pendingCorrection } from "../../test/correctionReviewFixtures";
import { CorrectionComparison } from "./CorrectionComparison";

it("shows the category label used by the rest of the interface", () => {
  render(
    <CorrectionComparison
      original={pendingCorrection.original}
      proposed={{ ...pendingCorrection.proposed, categoryName: "Federal" }}
    />,
  );

  expect(
    within(screen.getByRole("region", { name: "Original" })).getByText(
      "Visitante",
    ),
  ).toBeVisible();
  expect(
    within(screen.getByRole("region", { name: "Proposto" })).getByText(
      "Servidor federal",
    ),
  ).toBeVisible();
});
