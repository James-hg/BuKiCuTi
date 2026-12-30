/**
 * A robot that plays Sprint 2 through, in the locally installed Chrome:
 *
 *   npm run play:stock
 *
 * It builds the game, serves it, orders food, collects it, stores it, throws
 * some away and reads the stock report. It fails if anything does not add up,
 * on a console error, on a second canvas, or if focus lands on the page while a
 * sheet is open. It only presses what a player can, and reads what a player can
 * see. Set CHROME_PATH when Chrome is not in its usual place.
 */
import { LOAD_MS } from "./browser.mjs";
import { has, play, player, starts } from "./player.mjs";

/** Riverside Produce takes two game hours, which is a minute of play. */
const DELIVERY_MS = 2 * 60_000;

/** Each step of the playthrough, in order. */
const steps = (page) => {
  const { reads, shows, carrying, walkTo, pressE, open, close } = player(page);
  return [
    [
      "Start a new game, name the shop and be on the street",
      async () => {
        await page.waitFor("the first page", has("sheet", "A shop of your own"), LOAD_MS);
        await page.press("Open the door");
        await page.waitFor("the clock", starts("game", "Day 1 · 7:0"));
        await shows("¥40.00");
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
      "Order 2 kg of mushrooms and 1 kg of cabbage from Riverside Produce",
      async () => {
        await open("desk", "Order food", "Order ingredients");
        await page.press("One more: Mushrooms, 2 kg");
        await page.press("One more: Napa cabbage, 1 kg");
        await reads("¥17.00", "¥23.00");
        await page.press("Place order");
        await page.waitFor("the order to be placed", starts("sheet", "Order placed. Riverside Produce arrives "));
        await shows("¥23.00");
        await close();
      },
    ],
    ["Wait for the bar to say the delivery is at the door", () => shows("Delivery at the door", DELIVERY_MS)],
    [
      "Check it in and take all the mushrooms",
      async () => {
        await open("crate", "Check deliveries", "Deliveries");
        await page.press("Check in, Riverside Produce, ¥17.00");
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
      "Read the report: 3 kg received, 2.8 kg stored, 200 g thrown away, ¥17.00 spent",
      async () => {
        await open("desk", "Order food", "Order ingredients");
        await page.press("Stock and cash");
        await reads(
          "Paid for, not collected yet 0 g",
          "Received 3 kg",
          "Stored in the shop 2.8 kg",
          "In hand 0 g",
          "Thrown away 200 g 7% of received",
          "Every gram is accounted for.",
          "Started with ¥40.00",
          "Spent on orders ¥17.00",
          "Cash now ¥23.00",
        );
        await page.waitFor("the one order, received", ({ sheet }) =>
          sheet.some((line) => /^Riverside Produce ¥17\.00 Ordered .+ · Received$/.test(line)),
        );
        await shows("¥23.00");
        await close();
      },
    ],
  ];
};

await play(steps, "every gram and cent accounted for");
