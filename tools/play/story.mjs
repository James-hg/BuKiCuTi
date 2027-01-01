/**
 * A robot that plays the story, in the locally installed Chrome:
 *
 *   npm run play:story
 *
 * On a clock four times as fast, it plays from the first page to the end of
 * chapter 2 with tea for those who wait. From a copy of the save at that choice
 * it then plays the same lunches with each of the other two answers, side by
 * side. It fails on a console error, on a chapter that does not end, and on an
 * answer that does not show its own effect. It only presses what a player can,
 * and reads what a player can see. Set CHROME_PATH when Chrome is not in its
 * usual place.
 */
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LOAD_MS, openChrome } from "./browser.mjs";
import { steps as firstDay } from "./day.mjs";
import { has, play, player, starts, VIEW } from "./player.mjs";

const SPEED = 4;
/** The longest waits, in real time. */
const WAIT_MS = 2 * 60_000;
const LUNCH_MS = 5 * 60_000;
/** The line is a matter by the evening of the third day, and two lunches judge it. */
const CHOICE_BY = 3;
const LUNCHES_TO_JUDGE = 2;

const TEA = "Tea for those who wait";
const SMALL = "A smaller menu";
const AS_IS = "Leave it as it is";

const POTS = ["Garden pot", "Mushroom pot", "House pot"];
/** What a guest says at the door tells which pot they want. */
const wantedPot = (words) => (words.includes("greens") ? POTS[0] : words.includes("No meat") ? POTS[1] : POTS[2]);

/** Enough for a lunch's trays and one batch of broth. */
const ORDER = [
  "Onions, 1 kg",
  "Beef bones, 1 kg",
  "Napa cabbage, 1 kg",
  "Napa cabbage, 1 kg",
  "Mushrooms, 500 g",
  "Sliced beef, 500 g",
];

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The game as it is kept in the browser. */
const SAVED = `new Promise((done, fail) => {
  const opening = indexedDB.open("buki");
  opening.onerror = () => fail(opening.error);
  opening.onsuccess = () => {
    const reading = opening.result.transaction("saves").objectStore("saves").get("game");
    reading.onerror = () => fail(reading.error);
    reading.onsuccess = () => { opening.result.close(); done(reading.result); };
  };
})`;

/** Puts a kept game into a browser that has none yet. */
const keep = (record) => `new Promise((done, fail) => {
  const opening = indexedDB.open("buki", 1);
  opening.onupgradeneeded = () => opening.result.createObjectStore("saves");
  opening.onerror = () => fail(opening.error);
  opening.onsuccess = () => {
    const writing = opening.result.transaction("saves", "readwrite");
    writing.objectStore("saves").put(${JSON.stringify(record)}, "game");
    writing.onerror = () => fail(writing.error);
    writing.oncomplete = () => { opening.result.close(); done(true); };
  };
})`;

/** A player of the story's days on `page`. */
function storyteller(page) {
  const me = player(page);
  const { reads, carrying, walkTo, pressE, open, shut, close } = me;

  const game = async () => (await page.texts()).game;
  const sheet = async () => (await page.texts()).sheet;
  const openSign = () => open("sign", "Read the sign", "Door sign");
  const openIsland = () => open("island", "Portion food", "Prep island");
  const openStove = () => open("stove", "Use stove", "Stove");

  /** The full name of the first button that begins with `start`, if there is one. */
  const button = (start) =>
    page.evaluate(`[...document.querySelectorAll("dialog[open] button")]
      .map((each) => each.getAttribute("aria-label") ?? each.innerText.split("\\n")[0])
      .find((name) => name.startsWith(${JSON.stringify(start)})) ?? null`);

  /** Whether the button called `name` is there and can be used. */
  const usable = (name) =>
    page.evaluate(`[...document.querySelectorAll("dialog[open] button")].some(
      (each) => each.getAttribute("aria-label") === ${JSON.stringify(name)} && each.getAttribute("aria-disabled") !== "true")`);

  /** Waits for the work to be done: its note ends in an ellipsis. */
  const worked = () =>
    page.waitFor("the work to be done", ({ sheet }) => !sheet.some((line) => line.endsWith("…")), WAIT_MS);

  const holding = async (start) => (await game()).some((line) => line.startsWith(start));

  async function putTeaAway() {
    if (!(await holding("Carrying tea"))) return;
    await openIsland();
    await page.press("Put the tea away");
    await close();
  }

  /** From 7 AM to trays on the island and broth on the stove. */
  async function prepare(day) {
    await page.waitFor(`day ${day}`, starts("game", `Day ${day} · `), WAIT_MS);
    await open("desk", "Order food", "Order ingredients");
    for (const food of ORDER) await page.press(`One more: ${food}`);
    await page.press("Place order");
    await page.waitFor("the order to be placed", starts("sheet", "Order placed."));
    await close();
    // While the delivery is on its way.
    await walkTo("sink", "Wash up");
    await page.key("e");
    await page.sees(({ game }) => !game.includes("Wash up"), 5000);

    await page.waitFor("the delivery", starts("game", "Delivery at the door"), WAIT_MS);
    await open("crate", "Check deliveries", "Deliveries");
    await page.press(await button("Check in"));
    await close();
    // One lot at a time: both hands are full with one.
    for (let lot = 0; lot < ORDER.length; lot++) {
      await open("crate", "Check deliveries", "Deliveries");
      const take = await button("Take all of");
      if (take) await page.press(take);
      await close();
      if (!take) break;
      await openIsland();
      await page.press("Put back here, Prep island");
      await close();
    }

    await openStove();
    await page.press("Cook a batch, 5 min");
    await page.waitFor("the broth to simmer", starts("sheet", "Simmering."));
    await worked();
    await close();
    await openIsland();
    for (const pot of [...POTS, ...POTS].reverse()) {
      if (!(await usable(`Portion a ${pot} tray`))) continue;
      await page.press(`Portion a ${pot} tray`);
      await worked();
    }
    await close();
    await openStove();
    await page.waitFor("the broth", starts("sheet", "Broth ready"), WAIT_MS);
    await close();
  }

  /**
   * A short lunch, served as well as the robot can. Says which pots guests asked
   * for, whether tea could be made, and how many cups were poured.
   */
  async function lunch() {
    const seen = { asked: new Set(), tea: false, cups: 0 };
    let madeTea = false;

    await page.waitFor(
      "lunch time",
      ({ game }) => game.some((line) => /^Day \d+ · (11:\d\d AM|(12|1):\d\d PM)$/.test(line)),
      WAIT_MS,
    );
    await openIsland();
    await close();
    await openSign();
    await page.press(await button("Short lunch"));
    await shut();
    await page.waitFor("the shop to be open", starts("game", "Open until "));
    await openIsland();
    seen.tea = (await button("Make a pot of tea")) !== null;
    await close();

    const end = Date.now() + LUNCH_MS;
    while (Date.now() < end) {
      const now = await game();
      if (!now.some((line) => line.startsWith("Open until ") || line === "The door is closed")) return seen;
      const table = now.find((line) => line.includes(" · At the table"));
      try {
        if (now.includes("Take payment") || table?.includes("wants to pay")) {
          await walkTo("table", "Take payment");
          await page.key("e");
          await page.sees(({ game }) => !game.some((line) => line.includes("wants to pay")), 2000);
        } else if (now.includes("The table needs clearing.")) {
          await putTeaAway();
          await walkTo("table", "Clear the table");
          await page.key("e");
          await page.sees(({ game }) => !game.includes("The table needs clearing."), 2000);
        } else if (now.some((line) => line.startsWith("Not asked yet"))) {
          // A cup first, if there is one: E at the door pours before it asks.
          if ((await holding("Carrying tea")) && (await page.sees(has("game", "Pour tea"), 100))) await page.key("e");
          await open("guest", "Talk to the guest", "At the door");
          const words = (await sheet()).join(" ");
          const pot = wantedPot(words);
          const write = await button(`Write down ${pot}`);
          if (!write) {
            await close();
            continue;
          }
          seen.asked.add(pot);
          await page.press(write.includes(" 0 trays") ? "Turn away" : write);
          await shut();
        } else if (table && !table.includes("eating")) {
          await serve(POTS.find((pot) => table.replace("! ", "").startsWith(pot)), now);
        } else if (
          seen.tea &&
          !madeTea &&
          table &&
          now.some((line) => line.includes(" in line") && !line.includes("has tea"))
        ) {
          // While somebody eats and somebody waits, there is time for a pot.
          await openIsland();
          await page.press("Make a pot of tea");
          await page.waitFor("the tea", starts("sheet", "Carrying tea"));
          await worked();
          await close();
          madeTea = true;
          await walkTo("guest", "Pour tea");
          await page.key("e");
          if (await page.sees(({ game }) => game.some((line) => line.includes("has tea")), 5000)) seen.cups++;
        } else {
          await pause(50);
        }
      } catch (error) {
        // Somebody may leave while the robot is on its way to them, which is no
        // fault of the game. What is one fails again on the next look.
        await page.check();
        if ((await sheet()).length) await page.press((await button("Close door")) ?? "Close").catch(() => {});
        console.log(`   (${error.message.split("\n")[0]})`);
      }
    }
    throw new Error("The lunch never ended.");
  }

  /** One thing towards the pot of whoever is at the table. */
  async function serve(pot, now) {
    await putTeaAway();
    if (now.some((line) => line.replace("! ", "").startsWith(`${pot}: ready`))) {
      await walkTo("stove", "Lift the pot");
      await pressE("to lift the pot", has("game", `Carrying a hot ${pot}`));
      await walkTo("table", "Serve");
      await pressE("the guest to eat", ({ game }) => game.some((line) => line.includes("eating")));
    } else if (!now.some((line) => line.includes(`${pot}: heating`))) {
      if (!(await holding("Carrying "))) {
        await openIsland();
        const tray = `Take a ${pot} tray from Prep island`;
        const left = await usable(tray);
        if (left) {
          await page.press(tray);
          await carrying("1 tray");
        }
        await close();
        // None left: this guest goes without.
        if (!left) return;
      }
      await walkTo("stove", "Heat the pot");
      await pressE("the pot to be on the fire", ({ game }) => game.some((line) => line.includes(`${pot}: heating`)));
    } else {
      await pause(50);
    }
  }

  /**
   * Throws out pots left on the fire, and trays in hand and on the island. All
   * would spoil overnight, and a pot left on the fire is in the way at 7 AM.
   */
  async function tidy() {
    const take = async (start) => {
      for (let each = 0; each < 3; each++) {
        const name = await button(start);
        if (!name || !(await usable(name))) return;
        await page.press(name);
        await pause(250);
      }
    };
    // A pot's line on the bar: heating, ready to lift or boiled over.
    const onTheFire = async () => (await game()).some((line) => /^(! )?(Garden|Mushroom|House) pot: /.test(line));
    for (let round = 0; round < 8; round++) {
      if (!(await holding("Carrying ")) && (await onTheFire())) {
        // Its prompt comes once it has heated through.
        await walkTo("stove", "Lift the pot");
        await pressE("to lift the pot", ({ game }) => game.some((line) => line.startsWith("Carrying ")));
      }
      if (!(await holding("Carrying "))) {
        await openIsland();
        await take("Take a ");
        await close();
      }
      if (!(await holding("Carrying "))) return;
      await open("bin", "Use bin", "Bin");
      await take("Throw away");
      await close();
    }
  }

  /** Opens the sign on the day's results, and says what is on it. */
  async function evening() {
    await putTeaAway();
    await tidy();
    await openSign();
    await reads("The shop is closed for the day.");
    return sheet();
  }

  async function sleep(day) {
    await page.press("Sleep & continue");
    await page.waitFor(`day ${day + 1}`, starts("game", `Day ${day + 1} · 7:`), WAIT_MS);
    if ((await sheet()).length) await close();
  }

  return { ...me, prepare, lunch, evening, sleep };
}

/**
 * From the sign on the evening of the choice to the end of chapter 2, having
 * answered `answer`. Fails if the answer does not show in what follows it.
 */
async function judge(page, day, answer) {
  const { reads, prepare, lunch, evening, sleep } = storyteller(page);
  const fail = (why) => {
    throw new Error(`With "${answer}", ${why}`);
  };
  await page.press(answer);
  await reads(`${answer} ✓`);
  await sleep(day);

  const asked = new Set();
  let cups = 0;
  let spentOnTea = false;
  for (let judged = 1; judged <= LUNCHES_TO_JUDGE; judged++) {
    const today = day + judged;
    await prepare(today);
    const seen = await lunch();
    if (seen.tea !== (answer === TEA)) fail(seen.tea ? "tea can be made." : "no tea can be made.");
    for (const pot of seen.asked) asked.add(pot);
    cups += seen.cups;
    const results = await evening();
    spentOnTea ||= results.includes("Spent on tea");
    console.log(
      `   ${answer}, day ${today}: asked for ${[...seen.asked].join(", ") || "nothing"}; ${seen.cups} cups poured`,
    );
    const over = results.includes("A new page in your journal");
    if (over !== (judged === LUNCHES_TO_JUDGE)) {
      fail(over ? `the chapter ended after ${judged} lunch.` : `chapter 2 has not ended after ${judged} lunches.`);
    }
    if (!over) await sleep(today);
  }

  if (answer === TEA && (!cups || !spentOnTea)) fail("no cup was poured, or the results say nothing of tea.");
  if (answer !== TEA && spentOnTea) fail("the results say money was spent on tea.");
  if (answer === SMALL && asked.has("House pot")) fail("a guest asked for the House pot.");
  if (answer === AS_IS && !asked.has("House pot")) fail("nobody asked for the House pot.");

  await page.press("Read the new page");
  await reads("The line at my door", "Before", "Since", "Chosen", answer);
  await page.press("Keep playing");
}

/** Plays on from `record` in a browser of its own, having answered `answer`. */
async function branch(url, record, day, answer) {
  // A page of the same site with no game on it, to put the save in place first.
  const page = await openChrome(`${url}favicon.ico`, { ...VIEW, speed: SPEED });
  try {
    await page.evaluate(keep(record));
    await page.visit(url);
    await page.waitFor("the game to come back paused", has("sheet", "Paused"), LOAD_MS);
    await page.press("Continue");
    const { open, shut } = player(page);
    await shut();
    await open("sign", "Read the sign", "Door sign");
    await judge(page, day, answer);
    await page.check();
  } catch (error) {
    const path = join(tmpdir(), `buki-story-failure-${Date.now()}.png`);
    await page.screenshot(path).then(
      () => console.log(`Screenshot of "${answer}": ${path}`),
      (failure) => console.log(`No screenshot of "${answer}": ${failure.message}`),
    );
    throw new Error(`With "${answer}": ${error.message}`);
  } finally {
    await page.close();
  }
}

/** Each step of the story, in order. */
const steps = (page, url) => {
  const { prepare, lunch, evening, sleep } = storyteller(page);
  /** The day the choice was offered, and the game as it was then. */
  let choice;
  return [
    ...firstDay(page)
      .filter(([, , instead]) => instead !== null)
      .map(([name, action, instead]) => instead ?? [name, action]),
    ["Sleep on the first page of the journal", () => sleep(1)],
    [
      "Serve lunches until there is something to decide",
      async () => {
        for (let day = 2; day <= CHOICE_BY; day++) {
          await prepare(day);
          await lunch();
          const opened = Date.now();
          if ((await evening()).includes(TEA)) {
            // Opening the sign has the game saved. The copy must be that one.
            let record;
            while (!record || record.savedAt < opened) record = await page.evaluate(SAVED);
            choice = { day, record };
            return;
          }
          await sleep(day);
        }
        throw new Error(`Chapter 2 asked nothing by the evening of day ${CHOICE_BY}.`);
      },
    ],
    [`Answer "${TEA}", and play to the end of chapter 2`, () => judge(page, choice.day, TEA)],
    [
      `Play the same lunches with "${SMALL}" and with "${AS_IS}"`,
      async () => {
        const both = await Promise.allSettled(
          [SMALL, AS_IS].map((answer) => branch(url, choice.record, choice.day, answer)),
        );
        const failed = both.filter(({ status }) => status === "rejected");
        if (failed.length) throw new Error(failed.map(({ reason }) => reason.message).join("\n\n"));
      },
    ],
  ];
};

await play(steps, "both chapters played, and each answer showed its own effect", { speed: SPEED });
