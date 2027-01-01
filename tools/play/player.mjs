/**
 * What the robot's scripts do with the game: the steps a player takes again and
 * again, and one way to run a list of them.
 */
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build, cause, openChrome, startServer, stayAwake } from "./browser.mjs";

export const VIEW = { width: 1280, height: 720 };
/** Where each thing is painted in that view, as the camera first shows it. */
export const SPOTS = {
  door: [633, 370],
  desk: [295, 278],
  crate: [412, 475],
  fridge: [975, 370],
  bin: [866, 515],
  // In the shop, for the first service.
  book: [803, 297],
  stove: [890, 335],
  island: [640, 365],
  table: [527, 285],
  sink: [702, 237],
  sign: [357, 427],
  /** Whoever is first in line, inside the door. */
  guest: [243, 365],
};

export const has = (where, line) => (texts) => texts[where].includes(line);
export const starts = (where, start) => (texts) => texts[where].some((line) => line.startsWith(start));

/** The things a player does, on the page `page`. */
export function player(page) {
  /** Waits for each of these lines on the open sheet. */
  async function reads(...lines) {
    for (const line of lines) await page.waitFor(`"${line}" on the sheet`, has("sheet", line));
  }

  /** Waits for this on the game itself: the bar, the prompt or what is carried. */
  const shows = (line, ms) => page.waitFor(`"${line}" on the game`, has("game", line), ms);

  const carrying = (what) => page.waitFor(`to be carrying ${what}`, starts("sheet", `Carrying ${what} ·`));

  /** Taps a spot, and waits for its prompt. */
  async function walkTo(spot, prompt) {
    // The view may still be on its way back from a sheet, and a tap then miss.
    for (let tries = 1; tries < 4; tries++) {
      await page.click(...SPOTS[spot]);
      if (await page.sees(has("game", prompt), 5000)) return;
    }
    await page.click(...SPOTS[spot]);
    await shows(prompt);
  }

  /**
   * Presses a key until `done` holds. In its first moment after a change the game
   * can let a key go unheard, which no player is quick enough to meet.
   */
  async function keyUntil(letter, what, done) {
    for (let tries = 1; tries < 4; tries++) {
      await page.key(letter);
      if (await page.sees(done, 3000)) return;
    }
    await page.key(letter);
    await page.waitFor(what, done);
  }

  /** E does what the prompt says. */
  const pressE = (what, done) => keyUntil("e", what, done);

  /** Walks to a spot and opens its sheet. */
  async function open(spot, prompt, title) {
    await walkTo(spot, prompt);
    await pressE(`the sheet "${title}"`, has("sheet", title));
  }

  const shut = () => page.waitFor("the sheet to close", (texts) => !texts.sheet.length);

  async function close(button = "Close") {
    await page.press(button);
    await shut();
  }

  return { reads, shows, carrying, walkTo, keyUntil, pressE, open, shut, close };
}

/** The game must have its one canvas, and nothing may have gone wrong. */
async function healthy(page) {
  const canvases = await page.evaluate("document.querySelectorAll('canvas').length");
  if (canvases !== 1) throw new Error(`There are ${canvases} canvases, not one.`);
  await page.check();
}

/** Prints the step as passed, or as failed and passes the failure on. */
async function step(name, action) {
  try {
    await action();
  } catch (error) {
    console.log(`✗ ${name}`);
    throw error;
  }
  console.log(`✓ ${name}`);
}

/**
 * Builds and serves the game, then plays the steps that `steps(page, url)` gives,
 * in order. `passed` is what to say at the end. With a `speed`, the game's clock
 * runs that many times as fast. Sets the exit code on a failure.
 */
export async function play(steps, passed, { speed } = {}) {
  const started = Date.now();
  let server;
  let page;
  try {
    stayAwake();
    await step("Build the game", build);
    await step(`Serve it and open Chrome at ${VIEW.width}×${VIEW.height}`, async () => {
      server = await startServer();
      page = await openChrome(server.url, { ...VIEW, speed });
    });
    for (const [name, action] of steps(page, server.url)) {
      await step(name, async () => {
        await action();
        await healthy(page);
      });
    }
    console.log(`PASS: ${passed}, in ${Math.round((Date.now() - started) / 1000)} s.`);
  } catch (error) {
    console.log(`\n${error.message}${error.message.includes(cause()) ? "" : cause()}`);
    if (page) {
      const path = join(tmpdir(), `buki-play-failure-${started}.png`);
      await page.screenshot(path).then(
        () => console.log(`Screenshot: ${path}`),
        (failure) => console.log(`No screenshot: ${failure.message}`),
      );
    }
    console.log("FAIL");
    process.exitCode = 1;
  } finally {
    await page?.close();
    await server?.close();
  }
}
