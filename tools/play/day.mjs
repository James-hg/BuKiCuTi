/**
 * A robot that plays a day of service, in the locally installed Chrome:
 *
 *   npm run play
 *
 * From an empty kitchen it buys food, learns the broth, cooks it, portions
 * trays, serves three guests, closes the shop, sleeps and wakes on the second
 * morning. It reloads the page with a tray in hand, with a pot on the fire,
 * while a guest eats and after the night. It fails if anything is lost, doubled
 * or stuck, on a console error, on a second canvas, or
 * if focus lands on the page while a sheet is open. It only presses what a
 * player can, and reads what a player can see. Set CHROME_PATH when Chrome is
 * not in its usual place.
 */
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { LOAD_MS } from "./browser.mjs";
import { has, play, player, starts } from "./player.mjs";

/** The longest waits, in real time. */
const DELIVERY_MS = 2 * 60_000;
const BROTH_MS = 90_000;
/** A guest is at most 35 game minutes, or 70 s, after the one before. */
const GUEST_MS = 2 * 60_000;
const COOKING_MS = 60_000;
/** Round the stool by the table and whoever sits there, in the view. */
const GUEST_AREA = { x: 385, y: 140, width: 130, height: 130 };

/** The lines on the game that must be the same after a reload. */
const KEPT = /^(Day \d|¥|Carrying |Open until |The door is closed|The table needs|Not asked yet |! |(Garden|Mushroom|House) pot( ·|:))/;
/** What was just earned, shown beside the cash. It goes by itself, and is not saved. */
const EARNED = / \+¥[\d.]+$/;

/** What a reload must not change: the whole pause screen, and the game behind it. */
function facts({ sheet, game }) {
  const kept = game.filter((line) => KEPT.test(line)).map((line) => line.replace(EARNED, ""));
  return JSON.stringify({ pause: [...new Set(sheet)].sort(), game: [...new Set(kept)].sort() });
}

/** A row of the sheet that begins with `name` and holds `amount`. */
const row = (name, amount) => (texts) =>
  texts.sheet.some((line) => line.startsWith(name) && line.includes(amount));

/** What the stock report says once the day is over, then and the next morning. */
const AFTER_LUNCH = [
  "Paid for, not collected yet 0 g",
  "Received 3.5 kg",
  "Stored in the shop 1.125 kg",
  "In hand 0 g",
  "On the stove 0 g",
  "Cooked and served 2.375 kg",
  "Thrown away 0 g 0% of received",
  "Every gram is accounted for.",
  "Spent on orders ¥11.50",
  "Earned ¥24.00",
  "Cash now ¥52.50",
];

/** The first page of the journal, after the practice lunch. */
const FIRST_PAGE =
  "Day 1. My first lunch. 3 people paid, and I took ¥24.00. It is a small room, but it is mine.";

/**
 * A step may say what a run that plays on from this day does in its place. This
 * marks one that only checks the game, which such a run leaves out.
 */
const CHECK = null;

/** The lunch is over once the bar no longer says until when it is open. */
const lunchOver = (texts) => !texts.game.some((line) => line.startsWith("Open until "));

/** Each step of the day, in order. */
export const steps = (page) => {
  const { reads, shows, carrying, walkTo, keyUntil, pressE, open, shut, close } = player(page);

  /** Waits for the work to be done: its note ends in an ellipsis. */
  const worked = () =>
    page.waitFor("the work to be done", ({ sheet }) => !sheet.some((line) => line.endsWith("…")), 30_000);

  /** Presses a button that keeps the player busy, and waits until they are done. */
  async function work(button) {
    await page.press(button);
    await worked();
  }

  /** Carries one lot from the crate to the island. */
  async function toIsland(food, amount) {
    await open("crate", "Check deliveries", "Deliveries");
    await page.press(`Take all of ${food}, ${amount}, from Delivery crate`);
    await carrying(`${food} · ${amount}`);
    await close();
    await open("island", "Portion food", "Prep island");
    await page.press("Put back here, Prep island");
    await reads(`Put ${amount} of ${food} on Prep island`);
    await close();
  }

  const openStove = () => open("stove", "Use stove", "Stove");
  const openSign = () => open("sign", "Read the sign", "Door sign");

  async function takeTray(pot) {
    await open("fridge", "Inspect fridge", "Fridge 01");
    await page.press(`Take a ${pot} tray from Top shelf`);
    await carrying("1 tray");
    await close("Close door");
  }

  /** Reads the stock report at the desk. */
  async function report(...lines) {
    await open("desk", "Order food", "Order ingredients");
    await page.press("Stock and cash");
    await reads(...lines);
    await close();
  }

  /**
   * Pauses, reloads the page and goes on. The pause screen, the bar, what is
   * carried and the tickets must say the same as before, and `expected` must be
   * among them. With `guest`, whoever is at the table must look the same too.
   */
  async function reload(expected, { guest = false } = {}) {
    await keyUntil("p", "the pause screen", has("sheet", "Paused"));
    for (const line of expected) await page.waitFor(`"${line}" before the reload`, starts("game", line));
    const before = facts(await page.texts());
    const looked = guest && (await page.picture(GUEST_AREA));
    await page.reload();
    await page.waitFor(`the same as before the reload, which was ${before}`, (texts) => facts(texts) === before);
    if (guest) {
      const looks = await page.picture(GUEST_AREA);
      if (looks !== looked) {
        const path = join(tmpdir(), `buki-play-guest-${Date.now()}`);
        await writeFile(`${path}-before.png`, Buffer.from(looked, "base64"));
        await writeFile(`${path}-after.png`, Buffer.from(looks, "base64"));
        throw new Error(`The guest at the table looks different after the reload: ${path}-before.png and -after.png`);
      }
    }
    await page.press("Continue");
    await shut();
  }

  /** Waits for a guest at the door and writes down their pot. */
  async function takeOrder(pot, price, ready) {
    await page.waitFor("a guest at the door", starts("game", "Not asked yet · First in line"), GUEST_MS);
    await open("guest", "Talk to the guest", "At the door");
    await page.press(`Write down ${pot}, ${price}, ${ready} ready`);
    await shut();
    await page.waitFor("the ticket", starts("game", `${pot} · At the table · `));
  }

  async function heat(pot) {
    await walkTo("stove", "Heat the pot");
    await pressE("the pot to be on the fire", starts("game", `${pot}: heating, ready in `));
  }

  async function serve(pot) {
    await page.waitFor(`the ${pot} to be ready`, has("game", `${pot}: ready to lift`), COOKING_MS);
    await walkTo("stove", "Lift the pot");
    await pressE("to lift the pot", has("game", `Carrying a hot ${pot}`));
    await walkTo("table", "Serve");
    await pressE("the guest to eat", has("game", `${pot} · At the table · eating`));
  }

  /** Takes the payment, which must be exactly `price`, and clears the table. */
  async function pay(pot, price, cash) {
    await page.waitFor("the guest to finish", has("game", `${pot} · At the table · wants to pay`), COOKING_MS);
    await walkTo("table", "Take payment");
    await pressE(`${cash}, ${price} more than before`, has("game", `${cash} +${price}`));
    await walkTo("table", "Clear the table");
    await pressE("the table to be clear", (texts) => !texts.game.includes("Clear the table"));
    await shows(cash);
  }

  return [
    [
      "Start a new game, name the shop, walk to it and go in",
      async () => {
        await page.waitFor("the first page", has("sheet", "A shop of your own"), LOAD_MS);
        // The clock stands still until the door is opened, also over a reload.
        await page.reload();
        await page.waitFor("the first page again", has("sheet", "A shop of your own"), LOAD_MS);
        await shows("Day 1 · 7:00 AM");
        await page.press("Open the door");
        await shut();
        await shows("¥40.00");
        await walkTo("door", "Enter");
        await pressE("to be inside", has("game", "Exit"));
      },
    ],
    [
      "Order food for the practice day, ¥11.50",
      async () => {
        await open("desk", "Order food", "Order ingredients");
        await page.press("One more: Onions, 1 kg");
        await page.press("One more: Beef bones, 1 kg");
        await page.press("One more: Napa cabbage, 1 kg");
        await page.press("One more: Mushrooms, 500 g");
        await reads("¥11.50", "¥28.50");
        await page.press("Place order");
        await page.waitFor("the order to be placed", starts("sheet", "Order placed. Riverside Produce arrives "));
        await shows("¥28.50");
        await close();
      },
    ],
    [
      "Study the old cookbook",
      async () => {
        await open("book", "Read the cookbook", "The old cookbook");
        await work("Study the page, 20 min");
        await page.waitFor("the page to be readable", starts("sheet", "Brown the onions first"));
        await close("Close book");
      },
    ],
    [
      "Practise the broth at the stove, and learn it",
      async () => {
        await openStove();
        for (const name of ["Brown the onions", "Add the beef bones", "Pour in cold water", "Let it simmer"]) {
          await page.press(name);
        }
        await work("Try this order, 10 min");
        await reads("The broth is yours. None is on the stove.");
        await close();
      },
    ],
    [
      "Collect the delivery, and take the onions and bones to the island",
      async () => {
        await shows("Delivery at the door", DELIVERY_MS);
        await open("crate", "Check deliveries", "Deliveries");
        await page.press("Check in, Riverside Produce, ¥11.50");
        await close();
        await toIsland("Onions", "1 kg");
        await toIsland("Beef bones", "1 kg");
      },
    ],
    [
      "Cook a batch of broth from 500 g of onions and 1 kg of bones",
      async () => {
        await openStove();
        await reads("On the island: 500 g of 500 g onions", "On the island: 1 kg of 1 kg beef bones");
        await page.press("Cook a batch, 5 min");
        await page.waitFor("the broth to simmer", starts("sheet", "Simmering. Ready at "));
        await worked();
        await close();
      },
    ],
    [
      "Take the cabbage and mushrooms over, and portion three trays",
      async () => {
        await toIsland("Napa cabbage", "1 kg");
        await toIsland("Mushrooms", "500 g");
        await open("island", "Portion food", "Prep island");
        for (const pot of ["Garden pot", "Mushroom pot", "Garden pot"]) await work(`Portion a ${pot} tray`);
        await page.waitFor("two Garden trays of 500 g", row("Garden pot × 2", "500 g"));
        await page.waitFor("a Mushroom tray of 375 g", row("Mushroom pot", "375 g"));
      },
    ],
    [
      "Carry all three to the fridge",
      async () => {
        for (const pot of ["Garden pot", "Garden pot", "Mushroom pot"]) {
          await page.press(`Take a ${pot} tray from Prep island`);
        }
        await carrying("3 trays");
        await close();
        await open("fridge", "Inspect fridge", "Fridge 01");
        for (const pot of ["Garden pot", "Garden pot", "Mushroom pot"]) {
          await page.press(`Put ${pot} here, Top shelf`);
        }
        await reads("875 g of 3 kg");
        await close("Close door");
      },
    ],
    [
      "Read the report: 3.5 kg received, 2 kg stored, 1.5 kg cooked",
      () =>
        report(
          "Paid for, not collected yet 0 g",
          "Received 3.5 kg",
          "Stored in the shop 2 kg",
          "In hand 0 g",
          "On the stove 0 g",
          "Cooked and served 1.5 kg",
          "Thrown away 0 g 0% of received",
          "Every gram is accounted for.",
          "Spent on orders ¥11.50",
          "Earned ¥0.00",
          "Cash now ¥28.50",
        ),
    ],
    [
      "Wait for the broth: 8 servings",
      async () => {
        await openStove();
        await page.waitFor("the broth", has("sheet", "Broth ready: 8 servings left."), BROTH_MS);
        await close();
      },
    ],
    ["Take a tray from the fridge", () => takeTray("Garden pot")],
    ["Reload with a tray in hand", () => reload(["Carrying 1 tray · Garden pot, Fresh", "¥28.50"]), CHECK],
    [
      "Open for the practice lunch",
      async () => {
        await openSign();
        await page.press("Open for 2 hours, 3 guests");
        await shut();
        await page.waitFor("the shop to be open", starts("game", "Open until "));
      },
    ],
    [
      "Take the first order and heat its pot",
      async () => {
        await takeOrder("Garden pot", "¥7.00", "2 trays");
        await heat("Garden pot");
      },
    ],
    [
      "Reload with the pot on the fire",
      () => reload(["Garden pot · At the table · ", "Garden pot: heating, ready in "], { guest: true }),
      CHECK,
    ],
    ["Serve the first guest", () => serve("Garden pot")],
    [
      "Reload while the guest eats",
      () => reload(["Garden pot · At the table · eating"], { guest: true }),
      CHECK,
    ],
    ["Take ¥7.00 and clear the table", () => pay("Garden pot", "¥7.00", "¥35.50")],
    [
      "Serve the second guest, and take ¥10.00",
      async () => {
        await takeOrder("Mushroom pot", "¥10.00", "1 tray");
        await takeTray("Mushroom pot");
        await heat("Mushroom pot");
        await serve("Mushroom pot");
        await pay("Mushroom pot", "¥10.00", "¥45.50");
      },
    ],
    [
      "Serve the third guest, and take ¥7.00",
      async () => {
        await takeOrder("Garden pot", "¥7.00", "1 tray");
        await takeTray("Garden pot");
        await heat("Garden pot");
        await serve("Garden pot");
        await pay("Garden pot", "¥7.00", "¥52.50");
      },
    ],
    [
      "Close early",
      async () => {
        await openSign();
        await page.press("Close early");
        await shut();
        await page.waitFor("the lunch to be over", lunchOver);
      },
      // On a fast clock the two hours may have run out, with nothing left to close.
      ["Wait for the lunch to be over", () => page.waitFor("the lunch to be over", lunchOver, 2 * 60_000)],
    ],
    [
      "Count what is left: 5 servings, 1.125 kg of food and ¥52.50",
      async () => {
        await openStove();
        await reads("Broth ready: 5 servings left.");
        await close();
        await report(...AFTER_LUNCH);
        // The three sets of bowls are waiting to be washed, and are left so.
        await walkTo("sink", "Wash up");
      },
    ],
    [
      "Read the results: 3 served, none lost, ¥24.00 of sales",
      async () => {
        await openSign();
        await reads(
          "The shop is closed for the day.",
          "Guests served 3",
          "Guests lost 0",
          "Sales ¥24.00",
          "What that food had cost ¥7.00",
          "What is left of it ¥17.00",
          "Spent on orders ¥11.50",
          "Thrown away 0 g",
          "The broth is poured away at 7:00 AM.",
          "A new page in your journal",
        );
        await page.press("Read the new page");
        await reads(FIRST_PAGE);
        await page.press("Keep playing");
        // Where the focus goes, so that Enter cannot end the day by mistake.
        await reads("The page is in your journal.");
        const focused = await page.evaluate("document.activeElement.textContent");
        if (focused !== "The page is in your journal.") throw new Error(`The focus is on "${focused}".`);
      },
    ],
    [
      "Sleep and save, then load the page again on the second morning",
      async () => {
        await page.press("Sleep & save");
        await page.waitFor("the night to be saved", has("sheet", "Saved. You can close this window."), 30_000);
        await page.reload();
        await page.waitFor("the game to come back paused", has("sheet", "Paused"));
        await page.waitFor("the second morning", starts("sheet", "Day 2 · 7:0"));
        await reads("¥52.50");
        await page.press("Journal");
        await reads("Old Lane Hotpot");
        // How long the lunch ran depends on when the robot closed it.
        await page.waitFor("the practice lunch in the journal", ({ sheet }) =>
          sheet.some((line) => /^Day 1 · .+ · 3 came, 3 paid, 0 left · sales ¥24\.00$/.test(line)),
        );
        await page.press("My first lunch");
        await reads(FIRST_PAGE);
        await page.press("Keep playing");
        await page.press("Close");
        await page.press("Continue");
        await shut();
        await page.waitFor("the second morning", starts("game", "Day 2 · 7:"));
        await shows("¥52.50");
      },
      CHECK,
    ],
    [
      "The second morning: no broth, the dishes as left, every gram accounted for",
      async () => {
        await walkTo("sink", "Wash up");
        await openStove();
        await reads("The broth is yours. None is on the stove.");
        await close();
        await report(...AFTER_LUNCH);
      },
      CHECK,
    ],
  ];
};

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await play(steps, "a day of service played, with every gram and cent accounted for");
}
