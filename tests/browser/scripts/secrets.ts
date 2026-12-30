import { randomBytes } from "node:crypto";

const known = new Set<string>();

/** Registers a value that must never reach the output. */
export function keepSecret(value: string) {
  if (value && !known.has(value)) {
    known.add(value);
    // The runner hides it from the later steps too.
    if (process.env.GITHUB_ACTIONS) console.log(`::add-mask::${value}`);
  }
  return value;
}

export const randomSecret = () => keepSecret(randomBytes(32).toString("hex"));

/** Long, random and with the four kinds of character. */
export const randomPassword = () =>
  keepSecret(`${randomBytes(24).toString("base64url")}!aA1`);

const jsonWebToken = /eyJ[\w-]+\.[\w-]+\.[\w-]+/g;

/** Playwright lists the headers of a request that fails, with the open session. */
const sessionHeader =
  /\b((?:set-)?cookie|authorization|[\w-]*csrf[\w-]*)(["']?\s*:).*/gi;

/** A failed step of the browser shows the text that was typed. */
export function redact(text: string) {
  let clean = text;
  for (const secret of known) clean = clean.replaceAll(secret, "[oculto]");
  return clean
    .replace(sessionHeader, "$1$2 [oculto]")
    .replace(jsonWebToken, "[oculto]");
}
