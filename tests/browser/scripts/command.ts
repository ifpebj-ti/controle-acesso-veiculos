import { spawn, type ChildProcess } from "node:child_process";
import { createInterface } from "node:readline";

import { redact } from "./secrets.ts";

interface CommandOptions {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  /** Receives each line, already without secrets. */
  onLine?: (line: string) => void;
}

let current: ChildProcess | null = null;

export const stopCurrentCommand = () => current?.kill();

/** Values never go in the arguments, which other processes can read. */
export async function command(
  program: string,
  args: string[],
  { cwd, env = {}, onLine }: CommandOptions = {},
) {
  const child = spawn(program, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  current = child;
  const output: string[] = [];
  const errors: string[] = [];
  createInterface({ input: child.stdout }).on("line", (line) => {
    output.push(line);
    onLine?.(redact(line));
  });
  createInterface({ input: child.stderr }).on("line", (line) => {
    errors.push(line);
    onLine?.(redact(line));
  });
  const code = await new Promise<number | null>((resolve, reject) => {
    child.on("error", reject);
    child.on("close", resolve);
  });
  current = null;
  if (code !== 0) {
    const details = onLine
      ? ""
      : `\n${[...output, ...errors].slice(-40).join("\n")}`;
    throw new Error(
      redact(`${program} ${args[0]} terminou com ${code}.${details}`),
    );
  }
  return output.join("\n").trim();
}
