import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PlateBadge } from "./PlateBadge";

describe("PlateBadge", () => {
  it.each([
    ["DEM1A23", "mercosur"],
    ["dem1a23", "mercosur"],
    ["ABC-1234", "previous"],
    ["ABC1234", "previous"],
  ])("shows %s in the %s format without changing the text", (plate, format) => {
    render(<PlateBadge plate={plate} />);
    expect(screen.getByText(plate)).toHaveAttribute("data-format", format);
  });
});
