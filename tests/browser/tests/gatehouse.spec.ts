import type { Page } from "@playwright/test";

import { checkScreen, expect, openApi, signIn, test } from "./support.ts";

async function fillEntry(page: Page, plate: string, driverName: string) {
  await page
    .getByRole("navigation", { name: "Navegação principal" })
    .getByRole("link", { name: "Registrar entrada" })
    .click();
  const form = page.getByRole("form", { name: "Dados do acesso" });
  await form.getByRole("textbox", { name: /^Placa do veículo/ }).fill(plate);
  await form
    .getByRole("textbox", { name: /^Nome do condutor/ })
    .fill(driverName);
  await form.getByRole("radio", { name: "Reunião" }).click();
}

test("Porteiro registra uma entrada e depois a saída", async ({
  page,
  request,
}) => {
  const plate = "TST1A01";
  const driverName = "Visitante Fictício da Entrada";
  const api = await openApi(request, "Porteiro");

  await page.goto("/");
  await signIn(page, "Porteiro");
  await checkScreen(page, "Visão geral do Porteiro");

  await fillEntry(page, plate, driverName);
  await checkScreen(page, "Registrar entrada");
  await page.getByRole("button", { name: "Registrar e ver acessos" }).click();

  await expect(
    page.getByText(`Entrada do veículo ${plate} registrada com sucesso.`),
  ).toBeVisible();
  await expect(page).toHaveURL("/acessos/abertos");
  expect(await api.listAccesses(plate)).toEqual([
    expect.objectContaining({ driverName, exitAtUtc: null, plate }),
  ]);
  await checkScreen(page, "Acessos em aberto");

  await page
    .getByRole("button", {
      name: `Registrar saída de ${plate}, condutor ${driverName}`,
    })
    .click();
  const dialog = page.getByRole("dialog", { name: "Registrar saída?" });
  await expect(dialog).toContainText(plate);
  await checkScreen(page, "Confirmação da saída");
  await dialog.getByRole("button", { name: "Confirmar saída" }).click();

  await expect(
    page.getByText(`Saída do veículo ${plate} registrada com sucesso.`),
  ).toBeVisible();
  expect(await api.listAccesses(plate)).toEqual([
    expect.objectContaining({ exitAtUtc: expect.any(String), plate }),
  ]);
});

test("Conexão que cai na entrada não grava duas vezes", async ({
  page,
  request,
}) => {
  const plate = "TST1A02";
  const driverName = "Visitante Fictício da Queda";
  const api = await openApi(request, "Porteiro");

  await page.goto("/");
  await signIn(page, "Porteiro");
  await fillEntry(page, plate, driverName);

  // The server saves the entry. Only its answer is lost on the way back.
  const savedWith: number[] = [];
  await page.route("**/api/access-records/entries", async (route) => {
    savedWith.push((await route.fetch()).status());
    await route.abort("connectionreset");
  });
  await page.getByRole("button", { name: "Registrar e continuar" }).click();

  await expect.poll(() => savedWith).toEqual([201]);
  // The time comes from the consultation that the screen made afterwards.
  const notice = page.getByRole("group", {
    name: /^A entrada já foi registrada às \d{2}:\d{2}/,
  });
  await expect(notice).toContainText(
    "O envio anterior chegou ao sistema. Não envie de novo.",
  );
  await checkScreen(page, "Aviso da entrada sem resposta");

  // Who insists is stopped by the screen, before anything is sent.
  await page.getByRole("button", { name: "Registrar e continuar" }).click();
  await expect(notice).toBeFocused();
  await notice
    .getByRole("button", { name: "Ir para o próximo veículo" })
    .click();
  await expect(
    page.getByRole("textbox", { name: /^Placa do veículo/ }),
  ).toHaveValue("");

  expect(savedWith).toEqual([201]);
  expect(await api.listAccesses(plate)).toEqual([
    expect.objectContaining({ driverName, exitAtUtc: null, plate }),
  ]);
});
