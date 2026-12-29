import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { command } from "./command.ts";
import { randomPassword, randomSecret } from "./secrets.ts";

const root = resolve(import.meta.dirname, "../../..");
const composeFile = join(root, "infrastructure/docker/docker-compose.yml");
/** The same version as ci-demo-data.yml. */
const efToolVersion = "10.0.11";

export interface Stack {
  compose: (args: string[], env?: NodeJS.ProcessEnv) => Promise<string>;
  env: NodeJS.ProcessEnv;
  project: string;
  /** Removes only what this run created. */
  remove: () => Promise<void>;
}

const composeWith =
  (project: string, env: NodeJS.ProcessEnv, options: string[] = []) =>
  (args: string[], extra: NodeJS.ProcessEnv = {}) =>
    command(
      "docker",
      ["compose", "-p", project, "-f", composeFile, ...options, ...args],
      { env: { ...env, ...extra } },
    );

const migrationsImage = (project: string) => `${project}-migrations`;

async function removeMigrations(project: string) {
  const name = migrationsImage(project);
  // An interrupted `docker run` can leave its container on the network.
  await command("docker", ["rm", "--force", name]).catch(() => undefined);
  await command("docker", ["image", "rm", "--force", name]);
}

/** The stack that the workflow has already started and will remove. */
export function useRunningStack(): Stack {
  const project = process.env.COMPOSE_PROJECT_NAME;
  if (!project) throw new Error("Defina COMPOSE_PROJECT_NAME.");
  return {
    compose: composeWith(project, {}),
    env: process.env,
    project,
    remove: () => removeMigrations(project),
  };
}

/** Its own name, volumes and free ports, reachable only from this machine. */
export function describeOwnStack(): Stack {
  const project = `cav-browser-${randomBytes(4).toString("hex")}`;
  const folder = mkdtempSync(join(tmpdir(), `${project}-`));
  // Without it, Compose would read the .env of who develops here.
  const emptyEnvironment = join(folder, "empty.env");
  writeFileSync(emptyEnvironment, "");
  const env = {
    API_PORT: "127.0.0.1:0",
    DATA_PROTECTION_CERTIFICATE_FILE: join(folder, "data-protection.pfx"),
    DATA_PROTECTION_CERTIFICATE_PASSWORD_FILE: join(folder, "password.txt"),
    FRONTEND_PORT: "127.0.0.1:0",
    JWT_SIGNING_KEY: randomSecret(),
    OTEL_ENABLED: "false",
    POSTGRES_DB: "cav_browser",
    POSTGRES_PASSWORD: randomSecret(),
    POSTGRES_PORT: "127.0.0.1:0",
    POSTGRES_USER: "cav_browser",
  };
  const compose = composeWith(project, env, ["--env-file", emptyEnvironment]);
  return {
    compose,
    env,
    project,
    remove: async () => {
      try {
        await removeMigrations(project).catch((error: Error) =>
          console.error(error.message),
        );
        await compose([
          "down",
          "--volumes",
          "--remove-orphans",
          "--rmi",
          "local",
          "--timeout",
          "10",
        ]);
      } finally {
        rmSync(folder, { force: true, recursive: true });
      }
    },
  };
}

/** OpenSSL comes from the API image, so the machine only needs Docker. */
async function createCertificate({ env, project }: Stack) {
  const password = randomPassword();
  const certificate = await command(
    "docker",
    [
      "run",
      "--rm",
      "--network",
      "none",
      "--env",
      "PFX_PASSWORD",
      "--entrypoint",
      "sh",
      `${project}-backend`,
      "-ec",
      "cd /tmp; openssl req -x509 -newkey rsa:3072 -sha256 -nodes -subj /CN=cav-browser-tests -keyout key -out crt -days 1 2>/dev/null; openssl pkcs12 -export -inkey key -in crt -passout env:PFX_PASSWORD | base64 -w0",
    ],
    { env: { PFX_PASSWORD: password } },
  );
  writeFileSync(
    env.DATA_PROTECTION_CERTIFICATE_FILE!,
    Buffer.from(certificate, "base64"),
    { mode: 0o444 },
  );
  writeFileSync(env.DATA_PROTECTION_CERTIFICATE_PASSWORD_FILE!, password, {
    mode: 0o444,
  });
}

export async function startOwnStack(stack: Stack) {
  await stack.compose(["build"]);
  await createCertificate(stack);
  await stack.compose(["up", "--detach", "--wait"]);
}

/**
 * The API never applies migrations by itself. They run from the build stage of
 * the API image, which the stack has just built, so only Docker is needed.
 */
export async function applyMigrations({ env, project }: Stack) {
  await command("docker", [
    "build",
    "--target",
    "build",
    "--file",
    join(root, "infrastructure/docker/backend/Dockerfile"),
    "--tag",
    migrationsImage(project),
    root,
  ]);
  await command(
    "docker",
    [
      "run",
      "--rm",
      "--name",
      migrationsImage(project),
      "--network",
      `${project}_app-network`,
      "--env",
      "ConnectionStrings__DefaultConnection",
      "--env",
      "Authentication__Jwt__SigningKey",
      "--workdir",
      "/src",
      migrationsImage(project),
      "sh",
      "-ec",
      `dotnet tool install --tool-path /tmp/tools dotnet-ef --version ${efToolVersion}
       dotnet build src/backend/ControleAcessoVeiculos.API \
         --configuration Release --no-restore
       /tmp/tools/dotnet-ef database update --no-build \
         --project src/backend/ControleAcessoVeiculos.Infrastructure \
         --startup-project src/backend/ControleAcessoVeiculos.API \
         --configuration Release`,
    ],
    {
      env: {
        Authentication__Jwt__SigningKey: env.JWT_SIGNING_KEY,
        ConnectionStrings__DefaultConnection: `Host=postgresql;Port=5432;Database=${env.POSTGRES_DB};Username=${env.POSTGRES_USER};Password=${env.POSTGRES_PASSWORD};GSS Encryption Mode=Disable`,
      },
    },
  );
}

/** Through the proxy of the frontend, which is the path of the browser. */
export async function waitUntilReady(baseUrl: string) {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    const response = await fetch(`${baseUrl}/api/health/ready`).catch(
      () => null,
    );
    if (response?.ok) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("A API não ficou pronta em 60 segundos.");
}

/** `localhost` is a secure context, which the session needs for Web Locks. */
export async function findAddress({ compose }: Stack) {
  const published = await compose(["port", "frontend", "8080"]);
  const port = published.split("\n")[0].split(":").at(-1);
  return `http://localhost:${port}`;
}
