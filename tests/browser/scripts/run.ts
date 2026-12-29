/**
 * Runs the browser tests against the real frontend, API and PostgreSQL.
 *
 *   npm test                                      starts, tests and removes its own stack
 *   npm test -- --grep "Porteiro"                 the rest goes to Playwright
 *   npm run test:running-stack                    uses the stack of COMPOSE_PROJECT_NAME
 */
import {
  appendFileSync,
  globSync,
  mkdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";

import { createAccounts } from "./accounts.ts";
import { command, stopCurrentCommand } from "./command.ts";
import { redact } from "./secrets.ts";
import {
  applyMigrations,
  describeOwnStack,
  findAddress,
  startOwnStack,
  useRunningStack,
  waitUntilReady,
} from "./stack.ts";

const folder = resolve(import.meta.dirname, "..");
const artifacts = resolve(folder, "../../artifacts/browser");
const playwright = createRequire(import.meta.url).resolve(
  "@playwright/test/cli",
);
const [mode, ...rest] = process.argv.slice(2);
const running = mode === "--running-stack";
const playwrightArguments = running ? rest : process.argv.slice(2);

const measured: [string, number][] = [];
let interrupted = false;

async function measure<T>(label: string, action: () => Promise<T>) {
  if (interrupted) throw new Error("Interrompido.");
  console.log(`${label}...`);
  const startedAt = performance.now();
  try {
    return await action();
  } finally {
    measured.push([label, (performance.now() - startedAt) / 1000]);
  }
}

function showTimes() {
  const total = measured.reduce((sum, [, seconds]) => sum + seconds, 0);
  const rows = [...measured, ["Total", total] as const].map(
    ([label, seconds]) => `| ${label} | ${seconds.toFixed(1)} s |`,
  );
  const table = ["| Etapa | Tempo |", "| --- | --- |", ...rows].join("\n");
  console.log(`\n${table}`);
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      `### Percursos no navegador\n\n${table}\n`,
    );
}

/** Only the redacted text and the captures are kept, never the requests. */
async function runTests(env: NodeJS.ProcessEnv) {
  const lines: string[] = [];
  try {
    await command(
      process.execPath,
      [playwright, "test", ...playwrightArguments],
      {
        cwd: folder,
        // Colours inside a value would split a secret and hide it from the redaction.
        env: { ...env, FORCE_COLOR: "0" },
        onLine: (line) => {
          lines.push(line);
          console.log(line);
        },
      },
    );
  } catch {
    mkdirSync(artifacts, { recursive: true });
    writeFileSync(join(artifacts, "messages.txt"), `${lines.join("\n")}\n`);
    // Playwright describes the page in it, with the text of the password field.
    for (const file of globSync("**/error-context.md", { cwd: artifacts }))
      rmSync(join(artifacts, file));
    throw new Error("Os percursos falharam. Veja artifacts/browser.");
  }
}

function reportFailure(error: unknown) {
  console.error(redact(error instanceof Error ? error.message : String(error)));
  process.exitCode = 1;
}

async function main() {
  rmSync(artifacts, { force: true, recursive: true });
  if (!running)
    await measure("Preparar o Chromium", () =>
      command(process.execPath, [
        playwright,
        "install",
        "--only-shell",
        "chromium",
      ]),
    );
  const stack = running ? useRunningStack() : describeOwnStack();
  if (!running) console.log(`Projeto do Compose: ${stack.project}`);
  try {
    if (!running)
      await measure("Construir e subir o conjunto", () => startOwnStack(stack));
    await measure("Aplicar as migrations", () => applyMigrations(stack));
    const baseUrl = await findAddress(stack);
    await waitUntilReady(baseUrl);
    const accounts = await measure("Criar as contas fictícias", () =>
      createAccounts(stack, baseUrl),
    );
    await measure("Percorrer as telas", () =>
      runTests({
        BROWSER_ACCOUNTS: JSON.stringify(accounts),
        BROWSER_BASE_URL: baseUrl,
      }),
    );
  } catch (error) {
    // Told now, so that a failed removal does not hide it.
    reportFailure(error);
  }
  interrupted = false;
  await measure("Remover o que foi criado", () => stack.remove());
  showTimes();
}

for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, () => {
    interrupted = true;
    stopCurrentCommand();
  });

try {
  await main();
} catch (error) {
  reportFailure(error);
}
