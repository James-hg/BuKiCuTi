/**
 * What the robot plays through: the production server, a headless Chrome, and
 * what a player can do with it. No packages, and no hook inside the game.
 */
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, rmSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../..", import.meta.url));
const next = join(root, "node_modules/next/dist/bin/next");

const DEFAULT_CHROME = {
  darwin: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  win32: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  linux: "/usr/bin/google-chrome",
};
const chromePath = process.env.CHROME_PATH || DEFAULT_CHROME[process.platform];

/** How long Chrome or the server may take to answer before the run gives up. */
const REPLY_MS = 15_000;
const BUILD_MS = 5 * 60_000;
/** How often a wait looks again. */
const LOOK_MS = 50;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Looks until `check` gives something, or `ms` have passed. Then null. */
async function until(check, ms) {
  const end = Date.now() + ms;
  do {
    const found = await check();
    if (found) return found;
    await sleep(LOOK_MS);
  } while (Date.now() < end);
  return null;
}

/** The first port from `from` that nothing is listening on. */
async function freePort(from) {
  for (let port = from; port < from + 100; port++) {
    const probe = createServer();
    const free = await new Promise((resolve) => {
      probe.once("error", () => resolve(false));
      probe.listen(port, "127.0.0.1", () => resolve(true));
    });
    if (!free) continue;
    probe.close();
    await once(probe, "close");
    return port;
  }
  throw new Error(`No free port from ${from} to ${from + 99}.`);
}

/** Every program started here, so that none is left running. */
const started = new Set();

function run(command, args, options) {
  const child = spawn(command, args, options);
  started.add(child);
  child.gone = new Promise((resolve) => {
    child.once("exit", resolve);
    child.once("error", resolve);
  });
  child.gone.then(() => started.delete(child));
  return child;
}

async function stop(child) {
  child.kill();
  if (await Promise.race([child.gone.then(() => true), sleep(3000)])) return;
  child.kill("SIGKILL");
  await child.gone;
}

/** Chrome's throwaway profiles that are still on disk. */
const profiles = new Set();

// Stopped by hand: take the server and Chrome along.
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => {
    for (const child of started) child.kill("SIGKILL");
    for (const profile of profiles) rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
    process.exit(1);
  });
}

/** Builds the game, so that the robot never plays a stale build. */
export async function build() {
  const child = run(process.execPath, [next, "build"], { cwd: root, stdio: ["ignore", "pipe", "pipe"] });
  let output = "";
  child.stdout.on("data", (data) => (output += data));
  child.stderr.on("data", (data) => (output += data));
  const timer = setTimeout(() => child.kill("SIGKILL"), BUILD_MS);
  const read = once(child, "close");
  await child.gone;
  clearTimeout(timer);
  // What it said can still be on its way when it has gone.
  await Promise.race([read, sleep(3000)]);
  if (child.exitCode !== 0) throw new Error(`The build failed.\n${output}`);
}

/** Serves the build. */
export async function startServer() {
  const port = await freePort(4200);
  const url = `http://127.0.0.1:${port}/`;
  const child = run(process.execPath, [next, "start", "-p", String(port), "-H", "127.0.0.1"], {
    cwd: root,
    stdio: "ignore",
  });
  const up = await until(async () => {
    if (child.exitCode !== null) throw new Error("The server stopped as it started.");
    return (await fetch(url, { signal: AbortSignal.timeout(REPLY_MS) }).catch(() => null))?.ok;
  }, REPLY_MS);
  if (!up) {
    await stop(child);
    throw new Error(`The server did not answer at ${url}.`);
  }
  return { url, close: () => stop(child) };
}

/** Sends commands to the page's DevTools socket, each with a time limit. */
async function connect(chrome, port, onEvent) {
  // Chrome says so once the port is its own, so no other Chrome is driven by mistake.
  let said = "";
  chrome.stderr.on("data", (data) => (said = (said + data).slice(-4000)));
  const mine = await until(() => said.includes(`DevTools listening on ws://127.0.0.1:${port}/`), REPLY_MS);
  if (!mine) throw new Error(`Chrome did not take port ${port}.`);
  const target = await until(async () => {
    const targets = await fetch(`http://127.0.0.1:${port}/json`, { signal: AbortSignal.timeout(REPLY_MS) })
      .then((reply) => reply.json())
      .catch(() => []);
    return targets.find((each) => each.type === "page");
  }, REPLY_MS);
  if (!target) throw new Error("Chrome did not open a page.");

  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Could not connect to Chrome.")), REPLY_MS);
    socket.onopen = () => resolve(clearTimeout(timer));
    socket.onerror = () => reject(new Error("Could not connect to Chrome."));
  });
  let id = 0;
  const pending = new Map();
  socket.onmessage = (message) => {
    const data = JSON.parse(message.data);
    if (data.method) onEvent(data.method, data.params);
    else pending.get(data.id)?.resolve(data);
  };
  socket.onclose = () => {
    for (const { reject } of pending.values()) reject(new Error("Chrome closed the connection."));
  };

  const send = async (method, params = {}) => {
    const n = ++id;
    let timer;
    const reply = await new Promise((resolve, reject) => {
      pending.set(n, { resolve, reject });
      timer = setTimeout(() => reject(new Error(`Chrome took too long over ${method}.`)), REPLY_MS);
      socket.send(JSON.stringify({ id: n, method, params }));
    }).finally(() => {
      clearTimeout(timer);
      pending.delete(n);
    });
    if (reply.error) throw new Error(`${method}: ${reply.error.message}`);
    return reply.result;
  };

  return { send, close: () => socket.close() };
}

/**
 * Runs in the page before the game does. It only watches: on every frame, for
 * what no single look afterwards could catch.
 */
function watch() {
  window.robotFaults = new Set();
  const look = () => {
    const sheet = document.querySelector("dialog[open]");
    const focused = document.activeElement;
    if (sheet && (!focused || focused === document.body)) {
      const title = sheet.querySelector("h2")?.textContent;
      window.robotFaults.add(`Focus landed on the page while the sheet "${title}" was open.`);
    }
    if (document.querySelectorAll("canvas").length > 1) window.robotFaults.add("There is a second canvas.");
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}

/** Runs in the page: what can be seen on the screen, and where. */
function eyes() {
  const tidy = (text) => text.replace(/\s+/g, " ").trim();

  /** Shown, not clipped away, and in the view or a scroll away from it on a sheet. */
  const visible = (element) => {
    if (!element.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true })) return false;
    // Words said only to screen readers sit in a box of one pixel.
    for (let each = element; each && each !== document.body; each = each.parentElement) {
      const { width, height } = each.getBoundingClientRect();
      if ((width <= 1 || height <= 1) && getComputedStyle(each).overflow !== "visible") return false;
    }
    const { width, height, top, bottom, left, right } = element.getBoundingClientRect();
    if (width <= 1 || height <= 1) return false;
    if (element.closest("dialog[open] [role=region]")) return true;
    return bottom > 0 && right > 0 && top < innerHeight && left < innerWidth;
  };

  /** The text of every visible element that holds words, on a sheet or else around it. */
  window.robotTexts = (onSheet) => {
    const holders = "h1,h2,h3,h4,p,span,li,button,summary,caption,th,td,tr,dt,dd,output";
    return [...document.querySelectorAll(holders)]
      .filter((element) => Boolean(element.closest("dialog[open]")) === onSheet && visible(element))
      .map((element) => tidy(element.innerText))
      .filter(Boolean);
  };

  /**
   * Scrolls to the control called `name`, as a player would, and says where to
   * click it. A name is what is written on it, or what a screen reader hears.
   */
  window.robotAim = (name) => {
    const sheet = document.querySelector("dialog[open]");
    const named = (element) => {
      const spoken = element.getAttribute("aria-label");
      const written = [...element.childNodes]
        .filter((node) => node.nodeType !== 1 || node.getAttribute("aria-hidden") !== "true")
        .map((node) => node.textContent)
        .join("");
      const lines = element.innerText.split("\n").map(tidy);
      return spoken === name || tidy(written) === name || lines.includes(name);
    };
    const all = [...(sheet ?? document).querySelectorAll("button, summary")].filter(
      (element) => element.checkVisibility() && named(element),
    );
    if (all.length !== 1) return { found: all.length };
    const [element] = all;
    element.scrollIntoView({ block: "nearest" });
    const box = element.getBoundingClientRect();
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    return {
      found: 1,
      x,
      y,
      covered: !element.contains(document.elementFromPoint(x, y)),
      unusable: element.getAttribute("aria-disabled") === "true",
    };
  };
}

/** A headless Chrome showing `url` in a view of `width` by `height` CSS px. */
export async function openChrome(url, { width, height }) {
  if (!chromePath || !existsSync(chromePath)) {
    throw new Error(`Chrome not found at ${chromePath}. Set CHROME_PATH.`);
  }
  const profile = await mkdtemp(join(tmpdir(), "buki-play-"));
  profiles.add(profile);
  const port = await freePort(9500);
  const chrome = run(
    chromePath,
    [
      "--headless=new",
      // Metal is the fast path on a Mac. Elsewhere Chrome picks for itself.
      ...(process.platform === "darwin" ? ["--use-angle=metal"] : []),
      "--enable-gpu",
      "--ignore-gpu-blocklist",
      `--window-size=${width},${height}`,
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "--no-default-browser-check",
      "about:blank",
    ],
    { stdio: ["ignore", "ignore", "pipe"] },
  );
  let cdp;
  const close = async () => {
    cdp?.close();
    await stop(chrome);
    // Chrome's crash handler can outlive it with this pipe open, and keep the robot waiting.
    chrome.stderr.destroy();
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    profiles.delete(profile);
  };

  /** Console errors and uncaught exceptions, in the order they came. */
  const errors = [];
  const onEvent = (method, params) => {
    if (method === "Runtime.exceptionThrown") {
      const { exception, text } = params.exceptionDetails;
      errors.push(exception?.description ?? text);
    } else if (method === "Runtime.consoleAPICalled" && ["error", "assert"].includes(params.type)) {
      errors.push(params.args.map((arg) => arg.value ?? arg.description).join(" "));
    } else if (method === "Log.entryAdded" && params.entry.level === "error") {
      // The game has no tab icon, and Chrome asks for one unbidden.
      if (params.entry.url?.endsWith("/favicon.ico")) return;
      errors.push(`${params.entry.text} ${params.entry.url ?? ""}`);
    }
  };

  const evaluate = async (expression) => {
    const { result, exceptionDetails } = await cdp.send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };

  try {
    cdp = await connect(chrome, port, onEvent);
    for (const domain of ["Page", "Runtime", "Log"]) await cdp.send(`${domain}.enable`);
    await cdp.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: `(${watch})();(${eyes})();` });
    await cdp.send("Page.navigate", { url });
  } catch (error) {
    await close();
    throw error;
  }

  /** Fails on anything wrong that has happened, whether or not it was looked for. */
  const check = async () => {
    const faults = await evaluate("[...(window.robotFaults ?? [])]");
    const wrong = [...errors.map((error) => `Console error: ${error}`), ...faults];
    if (wrong.length) throw new Error(wrong.join("\n"));
  };

  /** What is visible on the open sheet, and around it on the game itself. */
  const texts = async () => ({
    sheet: await evaluate("window.robotTexts?.(true) ?? []"),
    game: await evaluate("window.robotTexts?.(false) ?? []"),
  });

  /** Whether `test` comes to hold of the visible texts within `ms`. */
  const sees = async (test, ms = REPLY_MS) =>
    Boolean(
      await until(async () => {
        await check();
        return test(await texts());
      }, ms),
    );

  /** The same, and fails if it does not. `what` names it in the failure. */
  const waitFor = async (what, test, ms = REPLY_MS) => {
    if (await sees(test, ms)) return;
    const { sheet, game } = await texts();
    const list = (lines) => [...new Set(lines)].join(" | ") || "nothing";
    throw new Error(`Waited ${ms / 1000} s for ${what}.\nOn the sheet: ${list(sheet)}\nOn the game: ${list(game)}`);
  };

  const click = async (x, y) => {
    const at = { x, y, button: "left", clickCount: 1 };
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    await cdp.send("Input.dispatchMouseEvent", { ...at, type: "mousePressed", buttons: 1 });
    await cdp.send("Input.dispatchMouseEvent", { ...at, type: "mouseReleased", buttons: 0 });
  };

  return {
    check,
    texts,
    sees,
    waitFor,
    click,
    evaluate,
    /** Clicks the one button or section heading called `name`. */
    async press(name) {
      let aim;
      await until(async () => {
        aim = await evaluate(`window.robotAim(${JSON.stringify(name)})`);
        return aim.found === 1 && !aim.covered;
      }, REPLY_MS);
      if (aim.found !== 1) throw new Error(`${aim.found} buttons are called "${name}", not one.`);
      if (aim.covered) throw new Error(`Something covers the button "${name}".`);
      if (aim.unusable) throw new Error(`The button "${name}" cannot be used.`);
      await click(aim.x, aim.y);
      await check();
    },
    /** Presses and lets go of a letter key. */
    async key(letter) {
      const code = `Key${letter.toUpperCase()}`;
      const keyCode = letter.toUpperCase().charCodeAt(0);
      const event = { key: letter, code, windowsVirtualKeyCode: keyCode };
      await cdp.send("Input.dispatchKeyEvent", { ...event, type: "keyDown", text: letter });
      await cdp.send("Input.dispatchKeyEvent", { ...event, type: "keyUp" });
    },
    async screenshot(path) {
      const { data } = await cdp.send("Page.captureScreenshot", { format: "png" });
      await writeFile(path, Buffer.from(data, "base64"));
    },
    close,
  };
}
