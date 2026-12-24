// Capture one route with a fictitious session. Starts and stops its own processes.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

import { respond, sessionHeaders } from "./fixtures.mjs";

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    keys: { type: "string", default: "" },
    profile: { type: "string", default: "Porteiro" },
  },
});
const [name, output] = positionals;
// Git Bash rewrites arguments that start with a slash, so routes come without it.
const route = `/${name ?? ""}`;
if (!/^\/[\w/-]+$/.test(route) || !output) {
  console.error("Usage: capture.mjs route OUTPUT_DIR [--profile NAME] [--keys a,Enter]");
  process.exit(2);
}
const chrome = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].find((path) => path && existsSync(path));
if (!chrome) throw new Error("Chrome not found. Set CHROME_PATH.");

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const freePort = () =>
  new Promise((done) => {
    const server = createServer().listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => done(port));
    });
  });
async function until(check, label) {
  for (let attempt = 0; attempt < 60; attempt++) {
    const value = await Promise.resolve(check()).catch(() => undefined);
    if (value) return value;
    await wait(250);
  }
  throw new Error(`Timed out: ${label}`);
}

const children = [];
const profileDir = mkdtempSync(join(tmpdir(), "cav-chrome-"));
async function cleanUp() {
  for (const child of children) child.kill();
  await wait(700);
  rmSync(profileDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}

async function connect(port) {
  const tab = await until(
    async () =>
      (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" })).json(),
    "Chrome",
  );
  const socket = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((done) => (socket.onopen = done));
  const pending = new Map();
  const listeners = new Map();
  let id = 0;
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) {
      pending.get(message.id)?.(message.result);
      pending.delete(message.id);
    } else listeners.get(message.method)?.(message.params);
  };
  return {
    on: (method, listener) => listeners.set(method, listener),
    send: (method, params = {}) =>
      new Promise((done) => {
        pending.set(++id, done);
        socket.send(JSON.stringify({ id, method, params }));
      }),
  };
}

async function main() {
  const frontend = resolve("src/frontend");
  const [webPort, debugPort] = [await freePort(), await freePort()];
  const base = `http://127.0.0.1:${webPort}`;
  children.push(
    spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--host", "127.0.0.1",
      "--port", String(webPort), "--strictPort"], { cwd: frontend, stdio: "ignore" }),
    spawn(chrome, ["--headless=new", `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${profileDir}`, "--no-first-run", "--disable-gpu", "about:blank"],
    { stdio: "ignore" }),
  );
  await until(async () => (await fetch(base)).ok, "Vite");
  const { on, send } = await connect(debugPort);
  const evaluate = async (expression) =>
    (await send("Runtime.evaluate", { expression, returnByValue: true })).result?.value;

  const missing = new Set();
  on("Fetch.requestPaused", ({ request, requestId }) => {
    const url = new URL(request.url);
    const body = respond(request.method, url, values.profile);
    if (body === undefined) missing.add(`${request.method} ${url.pathname}`);
    void send("Fetch.fulfillRequest", {
      requestId,
      responseCode: body === undefined ? 404 : 200,
      responseHeaders: Object.entries({
        "Content-Type": "application/json; charset=utf-8",
        ...sessionHeaders(),
      }).map(([name, value]) => ({ name, value })),
      body: Buffer.from(JSON.stringify(body ?? {})).toString("base64"),
    });
  });
  await send("Page.enable");
  await send("Fetch.enable", { patterns: [{ urlPattern: `${base}/api/*` }] });

  async function signIn() {
    if ((await evaluate("location.pathname")) !== "/login") return;
    await evaluate(`[...document.querySelectorAll("button")]
      .find((item) => /usuário e senha/i.test(item.textContent))?.click()`);
    await until(() => evaluate(`Boolean(document.querySelector("input[type=password]"))`), "login");
    for (const [selector, text] of [
      ["input:not([type=password])", "pessoa@example.test"],
      ["input[type=password]", "fictitious"],
    ]) {
      await evaluate(`document.querySelector("input[type=password]").form
        .querySelector("${selector}").focus()`);
      await send("Input.insertText", { text });
    }
    await evaluate(`document.querySelector("input[type=password]").form.requestSubmit()`);
    await until(async () => (await evaluate("location.pathname")) !== "/login", "session");
    if ((await evaluate("location.pathname")) !== route) {
      await evaluate(`history.pushState({}, "", ${JSON.stringify(route)});
        dispatchEvent(new PopStateEvent("popstate"))`);
    }
  }

  const codes = { ArrowDown: 40, ArrowUp: 38, Enter: 13, Escape: 27, Tab: 9 };
  async function press(item) {
    if (!(item in codes)) return send("Input.insertText", { text: item });
    for (const type of ["keyDown", "keyUp"])
      await send("Input.dispatchKeyEvent", {
        type, key: item, code: item, windowsVirtualKeyCode: codes[item],
      });
  }

  mkdirSync(output, { recursive: true });
  let healthy = true;
  for (const [width, height, theme] of [
    [360, 800, "light"], [720, 450, "light"], [768, 1024, "light"],
    [1440, 900, "light"], [1440, 900, "dark"],
  ]) {
    await send("Emulation.setDeviceMetricsOverride", {
      width, height, deviceScaleFactor: 1, mobile: width < 500,
    });
    await send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-color-scheme", value: theme }],
    });
    await send("Page.navigate", { url: base + route });
    await wait(1500);
    await signIn();
    await wait(1200);
    for (const item of values.keys.split(",").filter(Boolean)) {
      await press(item);
      await wait(item in codes ? 250 : 1000);
    }
    const state = JSON.parse(await evaluate(`JSON.stringify({
      path: location.pathname,
      overflow: document.documentElement.scrollWidth > innerWidth,
      focus: document.activeElement.id || document.activeElement.tagName,
      height: document.documentElement.scrollHeight,
    })`));
    healthy &&= state.path === route && !state.overflow;
    const image = await send("Page.captureScreenshot", {
      format: "png", captureBeyondViewport: true,
      clip: { x: 0, y: 0, width, height: Math.min(state.height, 4000), scale: 1 },
    });
    const file = join(output, `${width}-${theme}.png`);
    writeFileSync(file, Buffer.from(image.data, "base64"));
    console.log(JSON.stringify({ width, theme, ...state, file }));
  }
  console.log(JSON.stringify({ missing: [...missing] }));
  return healthy ? 0 : 1;
}

let code = 1;
try {
  code = await main();
} catch (error) {
  console.error(error.message);
} finally {
  await cleanUp();
}
process.exit(code);
