import { keepSecret, randomPassword } from "./secrets.ts";
import type { Stack } from "./stack.ts";

export interface Account {
  email: string;
  password: string;
}

export type Profile = "Administrador" | "Porteiro" | "SetorTransporte";
export type Accounts = Record<Profile, Account>;

async function post<T>(
  baseUrl: string,
  path: string,
  body: unknown,
  token?: string,
): Promise<T> {
  const response = await fetch(`${baseUrl}/api${path}`, {
    body: JSON.stringify(body),
    headers: {
      "Content-Type": "application/json",
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    method: "POST",
  });
  // The body may bring a credential.
  if (!response.ok) throw new Error(`POST ${path}: HTTP ${response.status}.`);
  return (response.status === 204 ? undefined : await response.json()) as T;
}

const signIn = async (baseUrl: string, { email, password }: Account) =>
  keepSecret(
    (
      await post<{ accessToken: string }>(baseUrl, "/auth/login", {
        email,
        password,
      })
    ).accessToken,
  );

/**
 * The same path as the demonstration data: the first Administrator comes from
 * the command of the API, creates the others, and each one changes the
 * temporary credential. The API accepts a password from any profile. In
 * production these two enter with Google, which stays out of this test.
 */
export async function createAccounts(
  stack: Stack,
  baseUrl: string,
): Promise<Accounts> {
  const administrator = {
    email: "administrador.navegador@example.test",
    password: randomPassword(),
  };
  await stack.compose(
    [
      "run",
      "--rm",
      "--no-deps",
      "--env",
      "BootstrapAdmin__Name",
      "--env",
      "BootstrapAdmin__Email",
      "--env",
      "BootstrapAdmin__Password",
      "backend",
      "--bootstrap-admin",
    ],
    {
      BootstrapAdmin__Email: administrator.email,
      BootstrapAdmin__Name: "Administrador Fictício",
      BootstrapAdmin__Password: administrator.password,
    },
  );
  const administratorToken = await signIn(baseUrl, administrator);

  async function create(name: string, email: string, profileName: Profile) {
    const { temporaryCredential } = await post<{ temporaryCredential: string }>(
      baseUrl,
      "/users",
      { email, name, profileName },
      administratorToken,
    );
    keepSecret(temporaryCredential);
    const token = await signIn(baseUrl, {
      email,
      password: temporaryCredential,
    });
    const account = { email, password: randomPassword() };
    await post(
      baseUrl,
      "/auth/password",
      { currentPassword: temporaryCredential, newPassword: account.password },
      token,
    );
    return account;
  }

  return {
    Administrador: administrator,
    Porteiro: await create(
      "Porteiro Fictício",
      "porteiro.navegador@example.test",
      "Porteiro",
    ),
    SetorTransporte: await create(
      "Transporte Fictício",
      "transporte.navegador@example.test",
      "SetorTransporte",
    ),
  };
}
