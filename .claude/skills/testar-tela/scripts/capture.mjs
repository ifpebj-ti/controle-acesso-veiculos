// Capture one route with a fictitious session. Starts and stops its own processes.
import { spawn } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

import {
  respond,
  sessionHeaders,
  setExportScenario,
  resetCampus,
  setOpenVehicles,
} from "./fixtures.mjs";

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    axe: { type: "boolean", default: false },
    frames: { type: "string", default: "" },
    keys: { type: "string", default: "" },
    overdue: { type: "string", default: "0" },
    only: { type: "string", default: "" },
    profile: { type: "string", default: "Porteiro" },
    vehicles: { type: "string", default: "3" },
  },
});
const [name, output] = positionals;
setOpenVehicles(Number(values.vehicles));
// Git Bash rewrites arguments that start with a slash, so routes come without it.
const screens = (name ?? "").split(",").map((item) => {
  const [path, profile = values.profile] = item.split("@");
  const [pathname, search = ""] = path.split("?");
  return {
    exportStatus: new URLSearchParams(search).get("exportStatus"),
    folder: `${path.replaceAll(/[/?=]/g, "-")}-${profile}`,
    pathname: `/${pathname}`,
    profile,
    route: `/${path}`,
  };
});
let { pathname, profile, route } = screens[0];
if (
  screens.some(
    (screen) => !/^\/[\w/-]+(\?exportStatus=[\w-]+)?$/.test(screen.route),
  ) ||
  !output
) {
  console.error(
    "Usage: capture.mjs route[@Profile][,route...] OUTPUT_DIR [--profile NAME] [--keys a,Enter,'click:Label'] [--only 360-light,1440-dark] [--frames 0,500,1500] [--vehicles 100] [--overdue 3] [--axe]",
  );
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
// The first run after `npm ci` also bundles the dependencies, so allow a minute.
async function until(check, label) {
  for (let attempt = 0; attempt < 240; attempt++) {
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
  rmSync(profileDir, {
    recursive: true,
    force: true,
    maxRetries: 5,
    retryDelay: 300,
  });
}

async function connect(port) {
  const tab = await until(
    async () =>
      (
        await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, {
          method: "PUT",
        })
      ).json(),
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
    spawn(
      process.execPath,
      [
        "node_modules/vite/bin/vite.js",
        "--host",
        "127.0.0.1",
        "--port",
        String(webPort),
        "--strictPort",
      ],
      { cwd: frontend, stdio: "ignore" },
    ),
    spawn(
      chrome,
      [
        "--headless=new",
        `--remote-debugging-port=${debugPort}`,
        `--user-data-dir=${profileDir}`,
        "--no-first-run",
        "--disable-gpu",
        "about:blank",
      ],
      { stdio: "ignore" },
    ),
  );
  await until(async () => (await fetch(base)).ok, "Vite");
  const { on, send } = await connect(debugPort);
  const evaluate = async (expression) =>
    (await send("Runtime.evaluate", { expression, returnByValue: true })).result
      ?.value;

  const missing = new Set();
  let saved = 0;
  on("Fetch.requestPaused", ({ request, requestId }) => {
    const url = new URL(request.url);
    const reply = respond(
      request.method,
      url,
      profile,
      request.postData && JSON.parse(request.postData),
    );
    if (reply?.hold) return;
    // A fixture can refuse a request with { httpStatus, body }.
    const body = reply?.httpStatus ? reply.body : (reply?.pdf ?? reply);
    if (request.method !== "GET" && !url.pathname.startsWith("/api/auth/"))
      saved++;
    if (body === undefined) missing.add(`${request.method} ${url.pathname}`);
    void send("Fetch.fulfillRequest", {
      requestId,
      responseCode: reply?.httpStatus ?? (body === undefined ? 404 : 200),
      responseHeaders: Object.entries({
        "Content-Type": reply?.pdf
          ? "application/pdf"
          : "application/json; charset=utf-8",
        ...(reply?.pdf && {
          "Content-Disposition": `attachment; filename="${reply.fileName}"`,
        }),
        ...sessionHeaders(),
      }).map(([name, value]) => ({ name, value })),
      body: Buffer.from(reply?.pdf ?? JSON.stringify(body ?? {})).toString(
        "base64",
      ),
    });
  });
  // A page that warns before leaving would stop the next size.
  on("Page.javascriptDialogOpening", () => {
    void send("Page.handleJavaScriptDialog", { accept: true });
  });
  await send("Page.enable");
  await send("Fetch.enable", { patterns: [{ urlPattern: `${base}/api/*` }] });

  async function signIn() {
    await until(
      () => evaluate(`Boolean(document.querySelector("h1, form"))`),
      "page",
    );
    if ((await evaluate("location.pathname")) !== "/login") return;
    await evaluate(`[...document.querySelectorAll("button")]
      .find((item) => /usuário e senha/i.test(item.textContent))?.click()`);
    await until(
      () => evaluate(`Boolean(document.querySelector("input[type=password]"))`),
      "login",
    );
    for (const [selector, text] of [
      ["input:not([type=password])", "pessoa@example.test"],
      ["input[type=password]", "fictitious"],
    ]) {
      await evaluate(`document.querySelector("input[type=password]").form
        .querySelector("${selector}").focus()`);
      await send("Input.insertText", { text });
    }
    await evaluate(
      `document.querySelector("input[type=password]").form.requestSubmit()`,
    );
    await until(
      async () => (await evaluate("location.pathname")) !== "/login",
      "session",
    );
    if (pathname !== route) {
      // The restored session keeps the query, as when Google sends the person back.
      await send("Page.navigate", { url: base + route });
    } else if ((await evaluate("location.pathname")) !== route) {
      await evaluate(`history.pushState({}, "", ${JSON.stringify(route)});
        dispatchEvent(new PopStateEvent("popstate"))`);
    }
  }

  const codes = {
    ArrowDown: 40,
    ArrowUp: 38,
    Enter: 13,
    Escape: 27,
    Backspace: 8,
    Tab: 9,
    Space: 32,
  };
  async function press(item) {
    if (item.startsWith("click:")) {
      // A button or link, by its accessible label or visible text.
      const found = await evaluate(`(() => {
        const name = ${JSON.stringify(item.slice(6))};
        const target = [...document.querySelectorAll("button, a, summary, [role=tab]")]
          .find((node) => node.getClientRects().length &&
            (node.getAttribute("aria-label") ?? node.textContent).trim().startsWith(name));
        target?.focus();
        target?.click();
        return Boolean(target);
      })()`);
      if (!found) throw new Error(`Not on screen: ${item}`);
      return;
    }
    const shift = item === "Shift+Tab";
    if (shift) item = "Tab";
    if (!(item in codes)) {
      // Real key events per character, so a focus that moves away loses text.
      for (const text of item) {
        await send("Input.dispatchKeyEvent", {
          type: "keyDown",
          key: text,
          text,
        });
        await send("Input.dispatchKeyEvent", { type: "keyUp", key: text });
        await wait(30);
      }
      return;
    }
    const text = { Enter: "\r", Space: " " }[item];
    for (const type of ["keyDown", "keyUp"])
      await send("Input.dispatchKeyEvent", {
        type,
        key: item === "Space" ? " " : item,
        code: item,
        windowsVirtualKeyCode: codes[item],
        modifiers: shift ? 8 : 0,
        ...(type === "keyDown" && text ? { text } : {}),
      });
  }

  // jsdom has no layout, so contrast and target size only get a real answer here.
  const axeSource =
    values.axe &&
    readFileSync(join(frontend, "node_modules/axe-core/axe.min.js"), "utf8");
  async function audit() {
    await evaluate(`${axeSource};undefined`);
    const { result, exceptionDetails } = await send("Runtime.evaluate", {
      awaitPromise: true,
      returnByValue: true,
      expression: `axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] })
        .then(({ incomplete, passes, violations }) => {
          const list = (rules) => rules.map(({ id, nodes }) => ({
            id, nodes: nodes.map(({ any, target }) => ({
              target: target.join(" "), message: any[0]?.message,
            })),
          }));
          return {
            contrastPassed: passes.find(({ id }) => id === "color-contrast")?.nodes.length ?? 0,
            unsure: list(incomplete),
            violations: list(violations),
          };
        })`,
    });
    if (exceptionDetails) throw new Error("axe-core did not run");
    return result.value;
  }

  let healthy = true;
  const steps = values.keys.split(",").filter(Boolean);
  const keystrokes = steps.reduce(
    (total, item) =>
      total +
      (item.startsWith("click:")
        ? 0
        : item in codes || item === "Shift+Tab"
          ? 1
          : item.length),
    0,
  );
  const views = [
    [320, 640, "light"],
    [320, 640, "dark"],
    [360, 800, "light"],
    [360, 800, "dark"],
    [390, 844, "light"],
    [412, 915, "light"],
    [720, 450, "light"],
    [720, 450, "dark"],
    [768, 1024, "light"],
    [768, 1024, "dark"],
    [844, 390, "light"],
    [1024, 768, "light"],
    [1440, 900, "light"],
    [1440, 900, "dark"],
    [1920, 1080, "light"],
  ].filter(
    ([width, , theme]) =>
      !values.only || values.only.split(",").includes(`${width}-${theme}`),
  );
  for (const screen of screens) {
    ({ pathname, profile, route } = screen);
    setExportScenario(screen.exportStatus);
    const folder = screens.length > 1 ? join(output, screen.folder) : output;
    mkdirSync(folder, { recursive: true });
    for (const [width, height, theme] of views) {
      await send("Emulation.setDeviceMetricsOverride", {
        width,
        height,
        deviceScaleFactor: 1,
        mobile: width < 500,
      });
      await send("Emulation.setEmulatedMedia", {
        features: [{ name: "prefers-color-scheme", value: theme }],
      });
      resetCampus(Number(values.overdue));
      await send("Page.navigate", { url: base + route });
      await wait(1500);
      if (route !== "/login") await signIn();
      await wait(1200);
      saved = 0;
      for (const item of steps) {
        await press(item);
        await wait(item in codes || item === "Shift+Tab" ? 250 : 1000);
      }
      // Frames of a short animation, in milliseconds after the last key.
      const start = Date.now();
      for (const time of values.frames.split(",").filter(Boolean)) {
        await wait(Math.max(0, Number(time) - (Date.now() - start)));
        const frame = await send("Page.captureScreenshot", { format: "png" });
        writeFileSync(
          join(folder, `${width}-${theme}-${time}ms.png`),
          Buffer.from(frame.data, "base64"),
        );
      }
      const state = JSON.parse(
        await evaluate(`JSON.stringify({
      path: location.pathname,
      // The body hides horizontal overflow, so compare each field with its section.
      overflow: document.documentElement.scrollWidth > innerWidth ||
        ([...document.querySelectorAll("main :is(article, input, button, a, select, h1, h2, h3)")].find((item) => {
          const box = item.getBoundingClientRect();
          const parent = item.parentElement.closest("section, form, article")?.getBoundingClientRect();
          return box.width > 1 && !item.closest(".overflow-x-auto") &&
            box.right > Math.min(innerWidth, parent?.right ?? innerWidth) + 1;
        })?.outerHTML.slice(0, 160) ?? false),
      focus: document.activeElement.id || document.activeElement.tagName,
      height: document.documentElement.scrollHeight,
    })`),
      );
      healthy &&= state.path === pathname && !state.overflow;
      // Resizing the page would restart animations.
      await send("Emulation.setEmulatedMedia", {
        features: [
          { name: "prefers-color-scheme", value: theme },
          { name: "prefers-reduced-motion", value: "reduce" },
        ],
      });
      await send("Emulation.setScrollbarsHidden", { hidden: true });
      // A window as tall as the page keeps fixed bars at its edges.
      await send("Emulation.setDeviceMetricsOverride", {
        width,
        height: Math.min(state.height, 4000),
        deviceScaleFactor: 1,
        mobile: width < 500,
      });
      await wait(400);
      const image = await send("Page.captureScreenshot", { format: "png" });
      await send("Emulation.setScrollbarsHidden", { hidden: false });
      const file = join(folder, `${width}-${theme}.png`);
      writeFileSync(file, Buffer.from(image.data, "base64"));
      const axe = values.axe ? await audit() : undefined;
      healthy &&= !axe?.violations.length;
      console.log(
        JSON.stringify({
          width,
          theme,
          ...state,
          keystrokes,
          saved,
          file,
          axe,
        }),
      );
    }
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
