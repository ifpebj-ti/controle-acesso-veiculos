import AxeBuilder from "@axe-core/playwright";
import {
  expect,
  test as base,
  type APIRequestContext,
  type Page,
} from "@playwright/test";

import type { Accounts, Profile } from "../scripts/accounts.ts";

const accounts = JSON.parse(process.env.BROWSER_ACCOUNTS ?? "null") as Accounts;
if (!accounts) throw new Error("Rode com `npm test`, que cria as contas.");

const desktop = { width: 1440, height: 900 };
const widths = [360, 768, 1024, 1440];
/** The goal of the project is WCAG 2.2 AA. */
const accessibilityRules = [
  "wcag2a",
  "wcag2aa",
  "wcag21a",
  "wcag21aa",
  "wcag22aa",
];

/** Every test also fails with an error of the page or a block of the CSP. */
export const test = base.extend<{ pageProblems: void }>({
  pageProblems: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on("pageerror", (error) => problems.push(error.message));
      page.on("console", (message) => {
        if (/content security policy/i.test(message.text()))
          problems.push(message.text());
      });
      await use();
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});

export async function signIn(page: Page, profile: Profile) {
  const { email, password } = accounts[profile];
  await page
    .getByRole("button", { name: "Entrar com usuário e senha" })
    .click();
  await page.getByLabel("E-mail:").fill(email);
  await page.getByLabel("Senha:").fill(password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page).toHaveURL("/visao-geral");
  // Part of the daily summary, which only appears with its numbers.
  await expect(
    page.getByRole("heading", { name: /^Acessos (gerais|do dia)$/ }),
  ).toBeVisible();
}

/** Looks at the current screen, already with its data, in the four widths. */
export async function checkScreen(page: Page, screen: string) {
  await expect(page.getByText(/^Carregando/)).toHaveCount(0);
  for (const width of widths) {
    await page.setViewportSize({ width, height: desktop.height });
    await expect
      .soft(async () => {
        expect(
          await page.evaluate(() =>
            [document.documentElement, document.querySelector("main")!].map(
              (element) => element.scrollWidth - element.clientWidth,
            ),
          ),
        ).toEqual([0, 0]);
      }, `${screen}: sobra lateral em ${width} px`)
      .toPass({ timeout: 5_000 });

    const { violations } = await new AxeBuilder({ page })
      .withTags(accessibilityRules)
      .analyze();
    expect
      .soft(
        violations.map(({ help, id, nodes }) => ({
          help,
          id,
          targets: nodes.map(({ target }) => target.join(" ")),
        })),
        `${screen}: acessibilidade em ${width} px`,
      )
      .toEqual([]);
  }
  await page.setViewportSize(desktop);
}

interface AccessRecord {
  driverName: string;
  exitAtUtc: string | null;
  plate: string;
}

/** Asks the API directly, with a session of its own. */
export async function openApi(request: APIRequestContext, profile: Profile) {
  const login = await request.post("/api/auth/login", {
    data: accounts[profile],
  });
  expect(login.status()).toBe(200);
  const { accessToken } = (await login.json()) as { accessToken: string };
  const headers = { Authorization: `Bearer ${accessToken}` };

  return {
    /** Every event with this name on the day, cancelled or not. */
    async countEvents(name: string, day: string) {
      const response = await request.get("/api/event-authorizations", {
        headers,
        params: {
          fromUtc: `${day}T00:00:00Z`,
          name,
          page: 1,
          pageSize: 10,
          status: "all",
          toUtc: `${day}T23:59:59Z`,
        },
      });
      expect(response.status()).toBe(200);
      return ((await response.json()) as { totalCount: number }).totalCount;
    },
    /** Every access of the plate, open or closed. */
    async listAccesses(plate: string) {
      const response = await request.get("/api/access-records/history", {
        headers,
        params: { page: 1, pageSize: 10, plate },
      });
      expect(response.status()).toBe(200);
      return ((await response.json()) as { items: AccessRecord[] }).items;
    },
    registerEntry: (plate: string, driverName: string) =>
      request.post("/api/access-records/entries", {
        data: {
          categoryName: "Visitante",
          driverName,
          objective: "Reunião",
          plate,
        },
        headers,
      }),
  };
}

export { expect };
