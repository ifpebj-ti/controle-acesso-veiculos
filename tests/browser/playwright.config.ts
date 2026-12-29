import { defineConfig, devices } from "@playwright/test";

/** Ignored by Git and by the Docker context. */
export const outputFolder = "../../artifacts/browser";

export default defineConfig({
  // One browser at a time. Each test uses its own plate in the same database.
  workers: 1,
  // A test that only passes the second time has found a problem.
  retries: 0,
  forbidOnly: true,
  globalTimeout: 10 * 60_000,
  // Each screen is analysed in four widths inside the test.
  timeout: 120_000,
  expect: { timeout: 15_000 },
  outputDir: `${outputFolder}/failures`,
  // The HTML report keeps what was typed in each field, including the password.
  reporter: "list",
  testDir: "tests",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: process.env.BROWSER_BASE_URL,
    contextOptions: { reducedMotion: "reduce" },
    locale: "pt-BR",
    screenshot: "only-on-failure",
    timezoneId: "America/Recife",
    // It would keep the requests, with password, cookie and token.
    trace: "off",
    video: "off",
    viewport: { width: 1440, height: 900 },
  },
});
