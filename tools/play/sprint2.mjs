/**
 * A robot that plays Sprint 2 through, in the locally installed Chrome:
 *
 *   npm run play
 *
 * It builds the game, serves it, orders food, collects it, stores it, throws
 * some away and reads the stock report. It fails if anything does not add up,
 * on a console error, on a second canvas, or if focus lands on the page while a
 * sheet is open. It only presses what a player can, and reads what a player can
 * see. Set CHROME_PATH when Chrome is not in its usual place.
 */
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build, openChrome, startServer } from "./browser.mjs";

const VIEW = { width: 1280, height: 720 };
/** Where each thing is painted in that view, as the camera first shows it. */
const SPOTS = {
  door: [633, 370],
  desk: [295, 278],
  crate: [412, 475],
  fridge: [975, 370],
  bin: [866, 515],
};
/** Harbour Produce takes two game hours, which is a minute of play. */
const DELIVERY_MS = 2 * 60_000;

let page;

const has = (where, line) => (texts) => texts[where].includes(line);
const starts = (where, start) => (texts) => texts[where].some((line) => line.startsWith(start));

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

/** Presses E until `done` holds: a prompt can ignore a key in its first moment. */
async function pressE(what, done) {
  for (let tries = 1; tries < 4; tries++) {
    await page.key("e");
    if (await page.sees(done, 3000)) return;
  }
  await page.key("e");
  await page.waitFor(what, done);
}

/** Walks to a spot and opens its sheet. */
async function open(spot, prompt, title) {
  await walkTo(spot, prompt);
  await pressE(`the sheet "${title}"`, has("sheet", title));
}

async function close(button = "Close") {
  await page.press(button);
  await page.waitFor("the sheet to close", (texts) => !texts.sheet.length);
}

/** Each step of the playthrough, in order. */
const STEPS = [
  [
    "Start a new game on the street",
    async () => {
      await page.waitFor("the clock", starts("game", "Day 1 · 7:0"));
      await shows("$40.00");
    },
  ],
  [
    "Walk to the restaurant and go in",
    async () => {
      await walkTo("door", "Enter");
      await pressE("to be inside", has("game", "Exit"));
    },
  ],
  [
    "Order 2 kg of mushrooms and 1 kg of cabbage from Harbour Produce",
    async () => {
      await open("desk", "Order food", "Order ingredients");
      await page.press("One more: Mushrooms, 2 kg");
      await page.press("One more: Napa cabbage, 1 kg");
      await reads("$17.00", "$23.00");
      await page.press("Place order");
      await page.waitFor("the order to be placed", starts("sheet", "Order placed. Harbour Produce arrives "));
      await shows("$23.00");
      await close();
    },
  ],
  ["Wait for the bar to say the delivery is at the door", () => shows("Delivery at the door", DELIVERY_MS)],
  [
    "Check it in and take all the mushrooms",
    async () => {
      await open("crate", "Check deliveries", "Deliveries");
      await page.press("Check in, Harbour Produce, $17.00");
      await page.press("Take all of Mushrooms, 2 kg, from Delivery crate");
      await carrying("Mushrooms · 2 kg");
      await close();
    },
  ],
  [
    "Put the mushrooms on the top shelf",
    async () => {
      await open("fridge", "Inspect fridge", "Fridge 01");
      await page.press("Put back here, Top shelf");
      await reads("Put 2 kg of Mushrooms on Top shelf");
      await close("Close door");
    },
  ],
  [
    "Go back for the cabbage",
    async () => {
      await open("crate", "Check deliveries", "Deliveries");
      await page.press("Take all of Napa cabbage, 1 kg, from Delivery crate");
      await carrying("Napa cabbage · 1 kg");
      await close();
    },
  ],
  [
    "Put the cabbage away and take 200 g of mushrooms",
    async () => {
      await open("fridge", "Inspect fridge", "Fridge 01");
      await page.press("Put back here, Top shelf");
      await reads("3 kg of 3 kg");
      await page.press("Take Mushrooms, 2 kg, from Top shelf");
      await page.press("Take 200 g");
      await carrying("Mushrooms · 200 g");
      await reads("2.8 kg of 3 kg");
      await close("Close door");
    },
  ],
  [
    "Throw the 200 g away",
    async () => {
      await open("bin", "Use bin", "Bin");
      await page.press("Throw away 200 g");
      await reads("Threw away 200 g of Mushrooms", "Thrown away so far: 200 g");
      await close();
    },
  ],
  [
    "Read the report: 3 kg received, 2.8 kg stored, 200 g thrown away, $17.00 spent",
    async () => {
      await open("desk", "Order food", "Order ingredients");
      await page.press("Stock and cash");
      await reads(
        "Paid for, not collected yet 0 g",
        "Received 3 kg",
        "In the fridge and the crate 2.8 kg",
        "In hand 0 g",
        "Thrown away 200 g 7% of received",
        "Every gram is accounted for.",
        "Started with $40.00",
        "Spent on orders $17.00",
        "Cash now $23.00",
      );
      await page.waitFor("the one order, received", ({ sheet }) =>
        sheet.some((line) => /^Harbour Produce \$17\.00 Ordered .+ · Received$/.test(line)),
      );
      await shows("$23.00");
      await close();
    },
  ],
];

/** The game must have its one canvas, and nothing may have gone wrong. */
async function healthy() {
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

async function main() {
  const started = Date.now();
  let server;
  try {
    await step("Build the game", build);
    await step(`Serve it and open Chrome at ${VIEW.width}×${VIEW.height}`, async () => {
      server = await startServer();
      page = await openChrome(server.url, VIEW);
    });
    for (const [name, action] of STEPS) {
      await step(name, async () => {
        await action();
        await healthy();
      });
    }
    console.log(`PASS: every gram and cent accounted for, in ${Math.round((Date.now() - started) / 1000)} s.`);
  } catch (error) {
    console.log(`\n${error.message}`);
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

await main();
