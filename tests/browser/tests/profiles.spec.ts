import { checkScreen, expect, openApi, signIn, test } from "./support.ts";

test("Setor de Transporte consulta os acessos e não registra entrada", async ({
  page,
  request,
}) => {
  const plate = "TST1A03";
  const driverName = "Visitante Fictício da Consulta";
  const gatehouse = await openApi(request, "Porteiro");
  const transportation = await openApi(request, "SetorTransporte");

  // The same request, first from who may not send it.
  const refused = await transportation.registerEntry(plate, driverName);
  expect(refused.status()).toBe(403);
  expect(await gatehouse.listAccesses(plate)).toEqual([]);
  const accepted = await gatehouse.registerEntry(plate, driverName);
  expect(accepted.status()).toBe(201);

  await page.goto("/");
  await signIn(page, "SetorTransporte");
  await checkScreen(page, "Visão geral do Transporte");
  const navigation = page.getByRole("navigation", {
    name: "Navegação principal",
  });
  await expect(
    navigation.getByRole("link", { name: "Frota institucional" }),
  ).toBeVisible();
  await expect(
    navigation.getByRole("link", { name: "Registrar entrada" }),
  ).toHaveCount(0);

  await navigation.getByRole("link", { name: "Acessos em aberto" }).click();
  await expect(
    page.getByRole("button", {
      name: `Registrar saída de ${plate}, condutor ${driverName}`,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Registrar entrada" }),
  ).toHaveCount(0);

  // The address typed by hand also proves that the session survives a reload.
  await page.goto("/acessos/novo");
  await expect(
    page.getByRole("heading", { name: "Acesso negado" }),
  ).toBeVisible();
  await expect(page.getByRole("form", { name: "Dados do acesso" })).toHaveCount(
    0,
  );
  await checkScreen(page, "Acesso negado");
});

test("Administrador entra com e-mail e senha e chega às contas", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "Entrar com usuário e senha" }),
  ).toBeVisible();
  await checkScreen(page, "Entrada no sistema");
  await signIn(page, "Administrador");
  await checkScreen(page, "Visão geral do Administrador");

  await page
    .getByRole("navigation", { name: "Navegação principal" })
    .getByRole("link", { name: "Usuários e permissões" })
    .click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Usuários e permissões" }),
  ).toBeVisible();
  const accounts = page.getByRole("region", { name: "Contas do sistema" });
  await expect(
    accounts
      .getByText("porteiro.navegador@example.test")
      .filter({ visible: true }),
  ).toBeVisible();
  await checkScreen(page, "Contas");
});
