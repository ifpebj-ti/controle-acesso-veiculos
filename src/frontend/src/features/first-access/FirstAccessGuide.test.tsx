import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ProfileName } from "../authentication/types";
import { FirstAccessGuide } from "./FirstAccessGuide";

function renderGuide(profile: ProfileName) {
  return render(
    <MemoryRouter>
      <FirstAccessGuide profile={profile} />
    </MemoryRouter>,
  );
}

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("FirstAccessGuide", () => {
  it.each([
    ["Porteiro", "/acessos/novo", "/administracao"],
    ["Vigilante", "/acessos/abertos", "/administracao"],
    ["SetorTransporte", "/condutores-vinculados", "/administracao"],
    ["Administrador", "/administracao", "/acessos/novo"],
  ] as const)(
    "shows appropriate guidance for %s",
    async (profile, shown, omitted) => {
      const user = userEvent.setup();
      renderGuide(profile);
      const button = screen.getByRole("button", { name: /guia rápido/i });
      expect(screen.queryByRole("link")).not.toBeInTheDocument();
      await user.tab();
      expect(button).toHaveFocus();
      await user.keyboard("{Enter}");
      expect(button).toHaveAttribute("aria-expanded", "true");
      expect(button).toHaveFocus();
      const destinations = screen
        .getAllByRole("link")
        .map((link) => link.getAttribute("href"));
      expect(destinations).toContain(shown);
      expect(destinations).not.toContain(omitted);
      await user.keyboard(" ");
      expect(button).toHaveAttribute("aria-expanded", "false");
      expect(button).toHaveFocus();
    },
  );

  it("remembers the highlight only for the profile that opened the guide", async () => {
    const user = userEvent.setup();
    const firstView = renderGuide("Porteiro");
    await user.click(screen.getByRole("button", { name: /comece por aqui/i }));
    firstView.unmount();

    const nextView = renderGuide("Porteiro");
    expect(screen.getByRole("button", { name: "Guia rápido" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    nextView.unmount();
    renderGuide("Vigilante");
    expect(
      screen.getByRole("button", { name: /comece por aqui/i }),
    ).toBeVisible();
  });

  it("lets people read the guide when persistent storage is unavailable", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("Storage unavailable");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("Storage unavailable");
    });
    const user = userEvent.setup();
    renderGuide("Porteiro");
    await user.click(screen.getByRole("button", { name: /guia rápido/i }));
    expect(
      screen.getByRole("link", { name: "Registrar entrada" }),
    ).toBeVisible();
  });
});
