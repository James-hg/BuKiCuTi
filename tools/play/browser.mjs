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
/** How long the game may take to open. Its pictures load slowly on a busy machine. */
export const LOAD_MS = 120_000;
/** How often a wait looks again. */
const LOOK_MS = 50;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** A wait between two looks this much longer than asked means the computer slept. */
const SLEPT_MS = 20_000;
let slept = false;

/** What is known to have got in the robot's way, to add to a failure. */
export const cause = () => (slept ? "\nThe computer seems to have slept during the run." : "");

/** Looks until `check` gives something, or `ms` have passed. Then null. */
async function until(check, ms) {
  const end = Date.now() + ms;
  do {
    const found = await check();
    if (found) return found;
    const before = Date.now();
    await sleep(LOOK_MS);
    if (Date.now() - before > SLEPT_MS) slept = true;
  } while (Date.now() < end);
  return null;
}

/**
 * A port that nothing is listening on, chosen by the system. They are not handed
 * out in order, so two runs at once do not reach for the same one.
 */
async function freePort() {
  const probe = createServer();
  probe.listen(0, "127.0.0.1");
  await once(probe, "listening");
  const { port } = probe.address();
  probe.close();
  await once(probe, "close");
  return port;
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

/** Keeps a Mac's display on while the robot runs, as a sleeping one stops Chrome drawing. */
export function stayAwake() {
  if (process.platform !== "darwin") return;
  // It ends by itself with this process, however that ends.
  run("caffeinate", ["-di", "-w", String(process.pid)], { stdio: "ignore" }).unref();
}

// Stopped by hand: take the server and Chrome along.
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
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
  const port = await freePort();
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
async function connect(port, onEvent) {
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
      const late = `Chrome took too long over ${method}. Did the display sleep?`;
      timer = setTimeout(() => reject(new Error(late)), REPLY_MS);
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

/** Runs in the page before the game does: the game's clock goes `speed` times as fast. */
function hurry(speed) {
  const now = performance.now.bind(performance);
  const frame = window.requestAnimationFrame.bind(window);
  performance.now = () => now() * speed;
  window.requestAnimationFrame = (act) => frame((time) => act(time * speed));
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
    // "dl > div" is a name and its figure together, as in the results of the day.
    const holders = "h1,h2,h3,h4,p,span,li,button,summary,caption,th,td,tr,dl > div,dt,dd,output";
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
    // Of cards one over another, the top one holds the focus.
    const open = [...document.querySelectorAll("dialog[open]")];
    const sheet = open.find((each) => each.contains(document.activeElement)) ?? open[0];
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

/** A headless Chrome with a throwaway profile, and the DevTools port it took. */
async function startChrome({ width, height }) {
  const profile = await mkdtemp(join(tmpdir(), "buki-play-"));
  profiles.add(profile);
  const chrome = run(
    chromePath,
    [
      "--headless=new",
      // Metal is the fast path on a Mac. Elsewhere Chrome picks for itself.
      ...(process.platform === "darwin" ? ["--use-angle=metal"] : []),
      "--enable-gpu",
      "--ignore-gpu-blocklist",
      // A window that nobody looks at must run at full speed all the same.
      "--disable-background-timer-throttling",
      "--disable-backgrounding-occluded-windows",
      "--disable-renderer-backgrounding",
      `--window-size=${width},${height}`,
      // Chrome picks a free port and says which, so no other Chrome is driven by mistake.
      "--remote-debugging-port=0",
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "--no-default-browser-check",
      "about:blank",
    ],
    { stdio: ["ignore", "ignore", "pipe"] },
  );
  const remove = async () => {
    await stop(chrome);
    // Chrome's crash handler can outlive it with this pipe open, and keep the robot waiting.
    chrome.stderr.destroy();
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    profiles.delete(profile);
  };

  let said = "";
  chrome.stderr.on("data", (data) => (said = (said + data).slice(-4000)));
  const listening = () => /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//.exec(said)?.[1];
  const port = await until(() => listening() ?? (chrome.exitCode !== null && "gone"), REPLY_MS);
  if (!port || port === "gone") {
    const stopped = chrome.signalCode ?? chrome.exitCode;
    const how = stopped === null ? "It did not say its port in time." : `It stopped, with ${stopped}.`;
    await remove();
    throw new Error(`Chrome did not start. ${how}\n${said}`);
  }
  return { port, remove };
}

/**
 * A headless Chrome showing `url` in a view of `width` by `height` CSS px. With
 * a `speed`, time passes that many times as fast in the game.
 */
export async function openChrome(url, { width, height, speed = 1 }) {
  if (!chromePath || !existsSync(chromePath)) {
    throw new Error(`Chrome not found at ${chromePath}. Set CHROME_PATH.`);
  }
  const { port, remove } = await startChrome({ width, height });
  let cdp;
  const close = async () => {
    cdp?.close();
    await remove();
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
    cdp = await connect(port, onEvent);
    for (const domain of ["Page", "Runtime", "Log"]) await cdp.send(`${domain}.enable`);
    await cdp.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    // The page believes it is in front, whatever else the computer is doing.
    await cdp.send("Emulation.setFocusEmulationEnabled", { enabled: true });
    // First, so that what watches the game is on the same clock.
    const clock = speed === 1 ? "" : `(${hurry})(${speed});`;
    await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: `${clock}(${watch})();(${eyes})();` });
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

  /** What the screen says, for a failure to report. */
  const screen = async () => {
    const { sheet, game } = await texts();
    const list = (lines) => [...new Set(lines)].join(" | ") || "nothing";
    const paused = sheet.includes("Paused")
      ? "\nThe game is paused. If the robot did not pause it, Chrome lost focus or the display slept."
      : "";
    return `On the sheet: ${list(sheet)}\nOn the game: ${list(game)}${paused}${cause()}`;
  };

  /** The same, and fails if it does not. `what` names it in the failure. */
  const waitFor = async (what, test, ms = REPLY_MS) => {
    if (await sees(test, ms)) return;
    throw new Error(`Waited ${ms / 1000} s for ${what}.\n${await screen()}`);
  };

  const click = async (x, y) => {
    const at = { x, y, button: "left", clickCount: 1 };
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    await cdp.send("Input.dispatchMouseEvent", { ...at, type: "mousePressed", buttons: 1 });
    await cdp.send("Input.dispatchMouseEvent", { ...at, type: "mouseReleased", buttons: 0 });
  };

  /** Goes to another page, and waits for the game there to draw. */
  async function arrive(what, go) {
    await check();
    await evaluate("window.robotBefore = true");
    await go();
    const drawn = "!window.robotBefore && document.querySelectorAll('canvas').length === 1";
    // While the page is changing there is nothing to ask.
    if (!(await until(() => evaluate(drawn).catch(() => false), LOAD_MS))) {
      throw new Error(`The game did not come back after ${what}.\n${await screen()}`);
    }
  }

  return {
    check,
    texts,
    sees,
    waitFor,
    click,
    evaluate,
    /** Clicks the one button or section heading called `name`, once it can be used. */
    async press(name) {
      let aim;
      await until(async () => {
        aim = await evaluate(`window.robotAim(${JSON.stringify(name)})`);
        return aim.found === 1 && !aim.covered && !aim.unusable;
      }, REPLY_MS);
      const fail = async (why) => {
        throw new Error(`${why}\n${await screen()}`);
      };
      if (aim.found !== 1) await fail(`${aim.found} buttons are called "${name}", not one.`);
      if (aim.covered) await fail(`Something covers the button "${name}".`);
      if (aim.unusable) await fail(`The button "${name}" cannot be used.`);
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
    /** Loads the page again, as a player would, and waits for the new one to draw. */
    reload: () => arrive("a reload", () => cdp.send("Page.reload")),
    /** Opens `address`, and waits for the game there to draw. */
    visit: (address) => arrive(`going to ${address}`, () => cdp.send("Page.navigate", { url: address })),
    /** A picture of a part of the view, to compare with another one. */
    async picture(clip) {
      // Two frames, so that what has just changed is painted.
      await evaluate("new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))");
      const { data } = await cdp.send("Page.captureScreenshot", { format: "png", clip: { ...clip, scale: 1 } });
      return data;
    },
    async screenshot(path) {
      const { data } = await cdp.send("Page.captureScreenshot", { format: "png" });
      await writeFile(path, Buffer.from(data, "base64"));
    },
    close,
  };
}
