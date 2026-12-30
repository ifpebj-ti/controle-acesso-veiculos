import { checkScreen, expect, openApi, signIn, test } from "./support.ts";

test("Evento enviado de novo sem resposta existe uma vez só", async ({
  page,
  request,
}) => {
  const name = "Encontro Fictício da Repetição";
  const day = "2030-06-10";
  const api = await openApi(request, "SetorTransporte");

  await page.goto("/");
  await signIn(page, "SetorTransporte");
  await page
    .getByRole("navigation", { name: "Navegação principal" })
    .getByRole("link", { name: "Eventos e autorizações" })
    .click();
  await page.getByRole("button", { name: "Nova autorização" }).click();
  const form = page.getByRole("region", { name: "Nova autorização de evento" });
  await form.getByLabel("Nome do evento").fill(name);
  await form.getByLabel("Local ou área").fill("Pátio Fictício");
  await form.getByLabel("Início").fill(`${day}T08:00`);
  await form.getByLabel("Fim").fill(`${day}T18:00`);
  await form.getByLabel("Responsável").fill("Setor Fictício");
  await form
    .getByLabel("E-mail do organizador")
    .fill("organizacao@example.test");
  await form.getByLabel("Placa", { exact: true }).fill("TST1A04");
  await form.getByLabel("Tipo do veículo").fill("Automóvel");

  // The server saves the event, but neither its answer nor the check arrives.
  const answers: number[] = [];
  let connected = false;
  await page.route("**/api/event-authorizations**", async (route) => {
    if (route.request().method() !== "POST")
      return connected ? route.continue() : route.abort("connectionreset");
    const response = await route.fetch();
    answers.push(response.status());
    return connected
      ? route.fulfill({ response })
      : route.abort("connectionreset");
  });
  const create = page.getByRole("button", { name: "Criar autorização" });
  await create.click();
  await expect(page.getByText(/crie de novo: não haverá duas/)).toBeVisible();
  await checkScreen(page, "Evento sem resposta");

  connected = true;
  await create.click();
  await expect(page.getByText("Autorização criada com sucesso.")).toBeVisible();

  // The second answer is the event that the first request had stored.
  expect(answers).toEqual([201, 200]);
  expect(await api.countEvents(name, day)).toBe(1);
});
