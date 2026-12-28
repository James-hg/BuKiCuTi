/**
 * Renders the game's sprites into public/art with the locally installed Chrome:
 *
 *   npm run art              every sprite
 *   npm run art -- pier ferry    only these
 *
 * Set CHROME_PATH when Chrome is not in its usual place. Run by hand and commit
 * the output. Building and testing never call this.
 */
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const out = join(here, "../../public/art");
const table = JSON.parse(readFileSync(join(out, "sprites.json"), "utf8"));

const DEFAULT_CHROME = {
  darwin: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  win32: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  linux: "/usr/bin/google-chrome",
};
const chromePath = process.env.CHROME_PATH || DEFAULT_CHROME[process.platform];
/** How long one sprite may take before the run gives up. */
const SPRITE_TIMEOUT_MS = 15 * 60 * 1000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function wanted() {
  const names = process.argv.slice(2);
  const known = Object.keys(table.sprites);
  const unknown = names.filter((name) => !known.includes(name));
  if (unknown.length) throw new Error(`Unknown sprite ${unknown.join(", ")}. Choose from ${known.join(", ")}.`);
  return names.length ? names : known;
}

/** Starts headless Chrome on the renderer page. */
async function startChrome(profile) {
  if (!chromePath || !existsSync(chromePath)) {
    throw new Error(`Chrome not found at ${chromePath}. Set CHROME_PATH.`);
  }
  const chrome = spawn(
    chromePath,
    [
      "--headless=new",
      // Metal is the fast path on a Mac. Elsewhere Chrome picks for itself.
      ...(process.platform === "darwin" ? ["--use-angle=metal"] : []),
      "--enable-gpu",
      "--ignore-gpu-blocklist",
      "--disable-gpu-watchdog",
      // Lets the page import its own modules from disk.
      "--allow-file-access-from-files",
      "--remote-debugging-port=0",
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "--no-default-browser-check",
      pathToFileURL(join(here, "index.html")).href,
    ],
    { stdio: "ignore" },
  );
  chrome.on("error", (error) => console.error(error.message));
  return chrome;
}

/** Connects to the page and returns a function that evaluates in it. */
async function connect(profile) {
  const portFile = join(profile, "DevToolsActivePort");
  let target;
  for (let i = 0; i < 150 && !target; i++) {
    await sleep(200);
    if (!existsSync(portFile)) continue;
    const port = readFileSync(portFile, "utf8").split("\n")[0];
    const targets = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).catch(() => []);
    target = targets.find((t) => t.type === "page" && t.url.endsWith("index.html"));
  }
  if (!target) throw new Error("Chrome did not open the renderer page.");

  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = () => reject(new Error("Could not connect to Chrome."));
  });
  let id = 0;
  const pending = new Map();
  socket.onmessage = (message) => {
    const data = JSON.parse(message.data);
    pending.get(data.id)?.resolve(data);
  };
  socket.onclose = () => {
    for (const { reject } of pending.values()) reject(new Error("Chrome closed the connection."));
  };

  const evaluate = async (expression) => {
    const n = ++id;
    let timer;
    const reply = await new Promise((resolve, reject) => {
      pending.set(n, { resolve, reject });
      timer = setTimeout(() => reject(new Error("Chrome took too long.")), SPRITE_TIMEOUT_MS);
      const params = { expression, awaitPromise: true, returnByValue: true };
      socket.send(JSON.stringify({ id: n, method: "Runtime.evaluate", params }));
    }).finally(() => {
      clearTimeout(timer);
      pending.delete(n);
    });
    const failure = reply.error?.message ?? reply.result.exceptionDetails?.exception?.description;
    if (failure) throw new Error(failure);
    return reply.result.result.value;
  };

  return { evaluate, close: () => socket.close() };
}

async function main() {
  const names = wanted();
  await mkdir(out, { recursive: true });
  const profile = await mkdtemp(join(tmpdir(), "buki-art-"));
  let chrome;
  let page;
  try {
    chrome = await startChrome(profile);
    page = await connect(profile);
    for (let i = 0; i < 100; i++) {
      if (await page.evaluate("typeof window.renderSprite === 'function'")) break;
      await sleep(100);
    }
    for (const name of names) {
      const started = Date.now();
      const call = `window.renderSprite(${JSON.stringify(name)}, ${JSON.stringify(table)})`;
      const { files, figure } = await page.evaluate(call);
      const sizes = [];
      for (const [layer, base64] of Object.entries(files)) {
        const file = layer === "shadow" ? `${name}.webp` : `${name}-${layer}.webp`;
        const bytes = Buffer.from(base64, "base64");
        await writeFile(join(out, file), bytes);
        sizes.push(`${file} ${(bytes.length / 1024).toFixed(1)} KB`);
      }
      // A standing person's outline, one row a line, for the tests.
      const outline = name === "actor" ? "figure" : name;
      if (figure) await writeFile(join(out, `${outline}.json`), `${JSON.stringify(figure, null, 0).replaceAll('",', '",\n')}\n`);
      console.log(`${name} (${((Date.now() - started) / 1000).toFixed(1)} s): ${sizes.join(", ")}`);
    }
  } finally {
    page?.close();
    if (chrome) {
      const gone = new Promise((resolve) => chrome.once("exit", resolve));
      chrome.kill();
      await Promise.race([gone, sleep(3000)]);
    }
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
