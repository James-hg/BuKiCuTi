import type { FoodId } from "../content/foods";
import { brothNeeds, isPotId, menu, type BrothStep, type PotId } from "../content/menu";
import { FRIDGE_C, SHELF_LIMIT_GRAMS, STARTING_CASH_CENTS, STARTING_MINUTE } from "../content/newGame";
import { shop, street } from "../content/scenes";
import {
  BROTH_TIME,
  CAFE_PAY_CENTS,
  FULL_LUNCH_HOURS,
  LAST_CLOSING,
  MORNING,
  PRACTICE_TIME,
  SHORT_LUNCH_HOURS,
  STOCK_STUDY_TIME,
  STUDY_TIME,
  TRAY_TIME,
  TRAYS_AT_ONCE,
  WASH_TIME,
} from "../content/service";
import { SHOP_NAME_LENGTH, TEA } from "../content/story";
import { suppliers } from "../content/suppliers";
import { COLDEST_C, Fridge, WARMEST_C } from "../kitchen/fridge";
import { Kitchen } from "../kitchen/kitchen";
import { isBrothOrder } from "../kitchen/recipe";
import { join, Storage } from "../kitchen/storage";
import { potState } from "../kitchen/stove";
import { trayCondition, trayGrams, type Tray } from "../kitchen/tray";
import { Day } from "../service/day";
import { drawVisits, Guests, guestState, patienceEnds, practiceVisits } from "../service/guests";
import { costOf, makeResult } from "../service/result";
import { isStuck } from "../service/stuck";
import { welcomes, type Welcome } from "../story/shift";
import { shopNameLength, Story, type PageId } from "../story/story";
import { Alerts, comingOf, foodIds, isFoodId, isLevel, stockOf, usedByFood, type Grams } from "../trade/alerts";
import { Cashbook } from "../trade/cashbook";
import { unpack } from "../trade/delivery";
import { OrderBook } from "../trade/orderBook";
import { quote, type Basket } from "../trade/quote";
import { makeReport } from "../trade/report";
import type { ObjectId, Scene, SceneId } from "../types";
import { Shopkeeper } from "../world/shopkeeper";
import { Clock } from "./clock";
import { done, refuse, type Command, type Reply } from "./commands";
import { offerAt } from "./offer";
import type { GuestView, GameSnapshot, Panel, StorageView, Work } from "./snapshot";

export const SCENES: Readonly<Record<SceneId, Scene>> = { street, shop };
const ARRIVAL = {
  shop: shop.spawn,
  street: street.sites.find(({ id }) => id === "entry")!.approach,
};
/** A morning this young is still as good as new. */
const FRESH_MORNING = 30;
const DAY_MINUTES = 24 * 60;
/** Said by the player, not done by the shopkeeper, so neither work nor the pause holds them up. */
export const STORY_COMMANDS: readonly Command["type"][] = ["beginStory", "declineStory", "readPage"];

/** One whole game. The screen sends it commands and draws its snapshots. */
export class Game {
  readonly clock = new Clock(STARTING_MINUTE);
  readonly cashbook = new Cashbook(STARTING_CASH_CENTS, STARTING_MINUTE);
  readonly orderBook = new OrderBook();
  readonly shopkeeper: Shopkeeper;
  readonly kitchen = new Kitchen(
    new Fridge(
      "Fridge 01",
      [
        new Storage("top", "Top shelf", SHELF_LIMIT_GRAMS),
        new Storage("lower", "Lower shelf", SHELF_LIMIT_GRAMS),
      ],
      FRIDGE_C,
    ),
    new Storage("crate", "Delivery crate"),
    new Storage("bin", "Bin"),
  );
  readonly guests = new Guests();
  readonly alerts = new Alerts();
  readonly story = new Story();
  /** What had been cooked or eaten of each food when the day began. */
  usedBefore: Grams = {};
  readonly day = new Day(STARTING_MINUTE);
  panel: Panel | null = null;
  /** Where the door being walked through leads. Time stands still meanwhile. */
  destination: SceneId | null = null;
  /** What the player is busy with. */
  work: Work | null = null;
  /** Trays ever made, to name the next one. */
  traysMade = 0;
  /** Goes up whenever a new snapshot would differ from the last. */
  changes = 0;

  constructor(
    /** Decides who comes to eat. Saved with the game. */
    public seed = 1,
    private readonly scenes = SCENES,
  ) {
    this.shopkeeper = new Shopkeeper(scenes.street);
  }

  dispatch(command: Command): Reply {
    const reply = this.carryOut(command);
    if (reply.ok) this.changes += 1;
    return reply;
  }

  /** Moves the game on by `seconds` of play. */
  tick(seconds: number): void {
    if (this.destination) return;
    if (!this.panel) this.walk(seconds);
    this.passMinutes(this.clock.minutesDue(seconds, this.day.secondsPerMinute));
  }

  snapshot(): GameSnapshot {
    const { clock, cashbook, orderBook, shopkeeper, kitchen, guests, day } = this;
    const { name, actualC, targetC, doorOpen, shelves } = kitchen.fridge;
    const { servings, brothReadyAt, pots } = kitchen.stove;
    const { now, minuteOfDay } = clock;
    return {
      now,
      day: clock.day,
      minuteOfDay,
      cashCents: cashbook.balanceCents,
      scene: shopkeeper.scene.id,
      prompt: this.panel || this.destination || this.work ? null : (offerAt(this)?.prompt ?? null),
      panel: this.panel,
      work: this.work,
      hands: shopkeeper.hands,
      trays: shopkeeper.trays,
      dish: shopkeeper.dish,
      tea: { cups: shopkeeper.tea, mayMake: this.teaRefusal() === null },
      fridge: { name, actualC, targetC, doorOpen, shelves: shelves.map(viewOf) },
      crate: viewOf(kitchen.crate),
      island: viewOf(kitchen.island),
      stove: {
        servings,
        brothReadyAt,
        pots: pots.map((pot) => ({
          id: pot.tray.id,
          potId: pot.tray.potId,
          readyAt: pot.readyAt,
          state: potState(pot, now),
        })),
      },
      dishes: kitchen.dishes.save(),
      recipe: { ...kitchen.recipe.save(), learned: kitchen.recipe.learned },
      guests: this.guestViews(),
      tableDirty: guests.tableDirty,
      shop: {
        phase: day.phase,
        practice: day.practice,
        closesAt: day.closesAt,
        mayOpen: day.mayOpen(minuteOfDay),
        stuck: this.stuck,
      },
      result: makeResult(guests, cashbook, kitchen, day),
      story: { ...this.story.data(), mayChoose: this.mayChooseWelcome, firstLunch: this.story.firstLunch },
      orders: orderBook.orders,
      report: makeReport(orderBook, cashbook, kitchen, shopkeeper),
      stock: this.stockView(),
    };
  }

  private stockView(): GameSnapshot["stock"] {
    const { alerts, kitchen, shopkeeper, orderBook } = this;
    const { daysOver } = this;
    return {
      taughtBy: alerts.taughtBy,
      mayStudy: !alerts.taughtBy && daysOver > 0,
      foods: foodIds.map((foodId) => {
        const grams = stockOf(foodId, kitchen, shopkeeper.hands);
        const comingGrams = comingOf(foodId, orderBook.orders);
        const level = alerts.levels[foodId] ?? null;
        return {
          foodId,
          grams,
          comingGrams,
          usedPerDay: daysOver ? Math.round((this.usedBefore[foodId] ?? 0) / daysOver) : 0,
          level,
          low: level !== null && grams + comingGrams <= level,
        };
      }),
    };
  }

  /** Mornings that have gone by, so 0 on the first day. */
  private get daysOver(): number {
    return Math.floor(this.day.startedAt / DAY_MINUTES);
  }

  private carryOut(command: Command): Reply {
    if (this.destination && command.type !== "arrive") return refuse("notNow");
    // A sheet can be put away meanwhile, or it would shut on the screen alone.
    if (this.work && command.type !== "closePanel" && !STORY_COMMANDS.includes(command.type)) return refuse("busy");
    switch (command.type) {
      case "walk":
        return this.walkTo(command.goal);
      case "approach": {
        const site = this.shopkeeper.scene.sites.find(({ id }) => id === command.id);
        return site ? this.walkTo(site.approach) : refuse("notFound");
      }
      case "interact":
        return this.interact();
      case "arrive":
        return this.arrive();
      case "closePanel":
        return this.closePanel();
      case "take":
        return this.take(command.from, command.lotId, command.grams);
      case "put":
        return this.put(command.to);
      case "takeTray":
        return this.takeTray(command.from, command.trayId);
      case "putTray":
        return this.putTray(command.to, command.trayId);
      case "setFridge":
        return this.setFridge(command.targetC);
      case "placeOrder":
        return this.placeOrder(command.supplierId, command.basket);
      case "waitForDelivery":
        return this.waitForDelivery();
      case "receiveOrder":
        return this.receiveOrder(command.orderId);
      case "studyStock":
        return this.studyStock();
      case "setAlert":
        return this.setAlert(command.foodId, command.grams);
      case "study":
        return this.study();
      case "practise":
        return this.practise(command.steps);
      case "cookBroth":
        return this.cookBroth();
      case "makeTray":
        return this.makeTray(command.potId);
      case "makeTea":
        return this.makeTea();
      case "putTeaAway":
        return this.putTeaAway();
      case "pourTea":
        return this.pourTea();
      case "heat":
        return this.heat();
      case "lift":
        return this.lift();
      case "takeOrder":
        return this.takeOrder(command.guestId, command.potId);
      case "turnAway":
        return this.turnAway(command.guestId);
      case "serve":
        return this.serve();
      case "collect":
        return this.collect();
      case "clearTable":
        return this.clearTable();
      case "wash":
        return this.wash();
      case "openShop":
        return this.openShop(command.hours);
      case "closeShop":
        return this.closeShop();
      case "sleep":
        return this.sleep();
      case "helpNextDoor":
        return this.helpNextDoor();
      case "startNextMorning":
        return this.startNextMorning();
      case "beginStory":
        return this.beginStory(command.shopName);
      case "declineStory":
        return this.declineStory();
      case "chooseWelcome":
        return this.chooseWelcome(command.welcome);
      case "readPage":
        return this.readPage(command.page);
    }
  }

  // Moving about

  private walkTo(goal: { x: number; y: number }): Reply {
    if (this.panel) return refuse("notNow");
    return this.shopkeeper.walkTo(goal) ? done : refuse("noWayThere");
  }

  private interact(): Reply {
    if (this.panel) return refuse("notNow");
    const offer = offerAt(this);
    if (!offer) return refuse("nothingHere");
    if (offer.act) return this.carryOut(offer.act);
    const { id } = offer.prompt;
    if (id === "entry") this.destination = "shop";
    else if (id === "exit") this.destination = "street";
    // The table and the sink only ever offer acts.
    else if (id !== "table" && id !== "sink") this.openPanel(id);
    return done;
  }

  private arrive(): Reply {
    if (!this.destination) return refuse("notNow");
    this.shopkeeper.enter(this.scenes[this.destination], ARRIVAL[this.destination]);
    this.destination = null;
    return done;
  }

  private openPanel(panel: Panel): void {
    this.panel = panel;
    if (panel === "fridge") this.kitchen.fridge.doorOpen = true;
  }

  private closePanel(): Reply {
    if (!this.panel) return refuse("notNow");
    this.shutPanel();
    return done;
  }

  private shutPanel(): void {
    this.panel = null;
    this.kitchen.fridge.doorOpen = false;
  }

  /** Whether they stand at this spot with no panel open, as an act needs. */
  private standsAt(id: ObjectId): boolean {
    return !this.panel && this.shopkeeper.site?.id === id;
  }

  // Food

  private take(from: string, lotId: string, grams: number): Reply {
    const { shopkeeper } = this;
    const { hands } = shopkeeper;
    // Food thrown away stays thrown away.
    const storage = from === "bin" ? undefined : this.inReach(from);
    const portion = storage?.find(lotId);
    if (!storage || !portion) return refuse("notFound");
    if (hands ? hands.lot.id !== lotId : !shopkeeper.emptyHanded) return refuse("handsFull");
    if (!Number.isInteger(grams) || grams <= 0 || grams > portion.grams) return refuse("badAmount");
    const taken = storage.remove(portion, grams);
    shopkeeper.hands = hands ? join(hands, taken) : taken;
    return done;
  }

  private put(to: string): Reply {
    const { shopkeeper, kitchen } = this;
    const { hands, dish } = shopkeeper;
    const storage = this.inReach(to);
    if (!storage) return refuse("notFound");
    if (dish) {
      // Cooked food cannot be put away again.
      if (to !== "bin") return refuse("noRoom");
      for (const portion of dish.tray.portions) storage.add(portion);
      kitchen.dishes.bringBack();
      shopkeeper.dish = null;
      return done;
    }
    if (!hands) return refuse("handsEmpty");
    if (!storage.hasRoomFor(hands.grams)) return refuse("noRoom");
    storage.add(hands);
    shopkeeper.hands = null;
    return done;
  }

  private takeTray(from: string, trayId: string): Reply {
    const { shopkeeper } = this;
    const storage = from === "bin" ? undefined : this.inReach(from);
    const tray = storage?.trays.find(({ id }) => id === trayId);
    if (!storage || !tray) return refuse("notFound");
    const { hands, dish, tea, trays } = shopkeeper;
    if (hands || dish || tea || trays.length >= TRAYS_AT_ONCE) {
      return refuse("handsFull");
    }
    storage.removeTray(tray);
    shopkeeper.trays = [...shopkeeper.trays, tray];
    return done;
  }

  private putTray(to: string, trayId: string): Reply {
    const { shopkeeper } = this;
    const storage = this.inReach(to);
    // The crate is for deliveries.
    if (!storage || to === "crate") return refuse("notFound");
    const tray = shopkeeper.trays.find(({ id }) => id === trayId);
    if (!tray) return refuse(shopkeeper.trays.length ? "notFound" : "handsEmpty");
    if (!storage.hasRoomFor(trayGrams(tray))) return refuse("noRoom");
    if (to === "bin") for (const portion of tray.portions) storage.add(portion);
    else storage.addTray(tray);
    shopkeeper.trays = shopkeeper.trays.filter((other) => other !== tray);
    return done;
  }

  private setFridge(targetC: number): Reply {
    if (this.panel !== "fridge") return refuse("notNow");
    if (!Number.isInteger(targetC) || targetC < COLDEST_C || targetC > WARMEST_C) return refuse("badAmount");
    this.kitchen.fridge.targetC = targetC;
    return done;
  }

  /** The storage with this id, if the open panel gives access to it. */
  private inReach(id: string): Storage | undefined {
    const { fridge, crate, bin, island } = this.kitchen;
    const open: Partial<Record<Panel, readonly Storage[]>> = {
      fridge: fridge.shelves,
      crate: [crate],
      bin: [bin],
      island: [island],
    };
    return this.panel ? open[this.panel]?.find((storage) => storage.id === id) : undefined;
  }

  // Buying

  private placeOrder(supplierId: string, basket: Basket): Reply {
    if (this.panel !== "orders") return refuse("notNow");
    const supplier = suppliers.find(({ id }) => id === supplierId);
    if (!supplier) return refuse("notFound");
    const quoted = quote(supplier, basket);
    if (!quoted) return refuse("badAmount");
    if (!quoted.lines.length) return refuse("emptyOrder");
    if (!this.cashbook.canAfford(quoted.totalCents)) return refuse("tooExpensive");
    const { now } = this.clock;
    const order = this.orderBook.place(supplier, quoted, now);
    this.cashbook.record({ id: order.id, at: now, reason: "order", cents: -order.totalCents });
    return done;
  }

  private waitForDelivery(): Reply {
    if (this.panel !== "orders") return refuse("notNow");
    const { now } = this.clock;
    const next = this.orderBook.nextArrival(now);
    if (next === null) return refuse("nothingComing");
    this.passMinutes(next - now);
    return done;
  }

  private receiveOrder(orderId: string): Reply {
    if (this.panel !== "crate") return refuse("notNow");
    const { now } = this.clock;
    const order = this.orderBook.waiting(now).find(({ id }) => id === orderId);
    if (!order) return refuse("notFound");
    const supplier = suppliers.find(({ id }) => id === order.supplierId)!;
    for (const portion of unpack(order, supplier, now)) this.kitchen.crate.add(portion);
    this.orderBook.markReceived(order, now);
    return done;
  }

  /** Reads the shelf count in the book, or asks the supplier from the telephone on the desk. */
  private studyStock(): Reply {
    const { alerts } = this;
    const teacher = this.panel === "book" ? "book" : this.panel === "orders" ? "supplier" : null;
    if (!teacher || alerts.taughtBy || !this.daysOver) return refuse("notNow");
    alerts.taughtBy = teacher;
    return this.workOn("studyStock", STOCK_STUDY_TIME);
  }

  private setAlert(foodId: FoodId, grams: number | null): Reply {
    if (this.panel !== "orders" || !this.alerts.taughtBy) return refuse("notNow");
    if (!isFoodId(foodId)) return refuse("notFound");
    if (grams !== null && !isLevel(grams)) return refuse("badAmount");
    this.alerts.set(foodId, grams);
    return done;
  }

  // Cooking

  /** Reads the cookbook, or asks the neighbour from the telephone on the desk. */
  private study(): Reply {
    const { recipe } = this.kitchen;
    const teacher = this.panel === "book" ? "book" : this.panel === "orders" ? "cook" : null;
    if (!teacher || recipe.taughtBy) return refuse("notNow");
    recipe.taughtBy = teacher;
    return this.workOn("study", STUDY_TIME);
  }

  /** A small batch from the pantry's samples. It costs time and nothing else. */
  private practise(steps: readonly BrothStep[]): Reply {
    const { recipe } = this.kitchen;
    if (this.panel !== "stove" || !recipe.taughtBy || recipe.learned) return refuse("notNow");
    if (!isBrothOrder(steps)) return refuse("badSteps");
    recipe.practise(steps);
    return this.workOn("practise", PRACTICE_TIME);
  }

  private cookBroth(): Reply {
    const { recipe, stove, island, used } = this.kitchen;
    if (this.panel !== "stove" || !recipe.learned) return refuse("notNow");
    if (!stove.hasRoomForBroth) return refuse("stoveFull");
    const food = island.weighOut(brothNeeds);
    if (!food) return refuse("missingFood");
    for (const portion of food) used.add(portion);
    stove.simmer(this.clock.now);
    return this.workOn("cookBroth", BROTH_TIME);
  }

  private makeTray(potId: PotId): Reply {
    if (this.panel !== "island") return refuse("notNow");
    if (!isPotId(potId)) return refuse("notFound");
    const { island } = this.kitchen;
    const portions = island.weighOut(menu[potId].needs);
    if (!portions) return refuse("missingFood");
    this.traysMade += 1;
    island.addTray({ id: `tray-${this.traysMade}`, potId, portions });
    return this.workOn("makeTray", TRAY_TIME);
  }

  // Tea

  /** Why no pot of tea can be made now, or null. Where they stand aside. */
  private teaRefusal(): "notNow" | "handsFull" | "tooExpensive" | null {
    if (!this.day.inService || this.story.welcome !== "tea") return "notNow";
    if (!this.shopkeeper.emptyHanded) return "handsFull";
    return this.cashbook.canAfford(TEA.costCents) ? null : "tooExpensive";
  }

  private makeTea(): Reply {
    const why = this.panel === "island" ? this.teaRefusal() : "notNow";
    if (why) return refuse(why);
    const { now } = this.clock;
    // Making one takes minutes, so no two are made in the same one.
    this.cashbook.record({ id: `tea-${now}`, at: now, reason: "tea", cents: -TEA.costCents });
    this.shopkeeper.tea = TEA.cups;
    return this.workOn("makeTea", TEA.minutes);
  }

  /** What is left is poured down the sink. No money comes back. */
  private putTeaAway(): Reply {
    if (this.panel !== "island") return refuse("notNow");
    if (!this.shopkeeper.tea) return refuse("handsEmpty");
    this.shopkeeper.tea = 0;
    return done;
  }

  private pourTea(): Reply {
    if (!this.standsAt("guests")) return refuse("notNow");
    const { shopkeeper, guests, clock } = this;
    if (!shopkeeper.tea) return refuse("handsEmpty");
    const poured = guests.pourTea(shopkeeper.tea, clock.now);
    if (!poured) return refuse("notFound");
    shopkeeper.tea -= poured;
    return done;
  }

  private heat(): Reply {
    if (!this.standsAt("stove")) return refuse("notNow");
    const { shopkeeper, kitchen, clock } = this;
    const { stove, dishes } = kitchen;
    const tray = this.trayToHeat();
    if (!tray) return refuse("handsEmpty");
    if (trayCondition(tray) === "Spoiled") return refuse("spoiled");
    if (!stove.servings) return refuse("noBroth");
    if (!stove.hasFreeBurner) return refuse("stoveFull");
    if (!dishes.clean) return refuse("noCleanDishes");
    dishes.use();
    stove.heat(tray, clock.now);
    shopkeeper.trays = shopkeeper.trays.filter((other) => other !== tray);
    return done;
  }

  /** The tray in hand for the oldest ticket nobody is cooking yet, or else the first. */
  private trayToHeat(): Tray | undefined {
    const { trays } = this.shopkeeper;
    const cooking = this.kitchen.stove.pots.map(({ tray }) => tray.potId);
    for (const { ticket } of this.guests.tickets()) {
      const already = cooking.indexOf(ticket!);
      if (already >= 0) cooking.splice(already, 1);
      else {
        const tray = trays.find(({ potId }) => potId === ticket);
        if (tray) return tray;
      }
    }
    return trays[0];
  }

  /** Takes the pot that has been ready longest. */
  private lift(): Reply {
    if (!this.standsAt("stove")) return refuse("notNow");
    const { shopkeeper, clock } = this;
    const { stove } = this.kitchen;
    if (!stove.pots.length) return refuse("notFound");
    if (!shopkeeper.emptyHanded) return refuse("handsFull");
    // Every pot heats as long, so the first on was the first ready.
    const [pot] = stove.pots;
    if (potState(pot, clock.now) === "heating") return refuse("notReady");
    shopkeeper.dish = stove.lift(pot, clock.now);
    return done;
  }

  private wash(): Reply {
    if (!this.standsAt("sink")) return refuse("notNow");
    const { dishes } = this.kitchen;
    if (!dishes.dirty) return refuse("notFound");
    if (!this.shopkeeper.emptyHanded) return refuse("handsFull");
    const minutes = dishes.dirty * WASH_TIME;
    dishes.wash();
    return this.workOn("wash", minutes);
  }

  // Guests

  private guestViews(): GuestView[] {
    const { now } = this.clock;
    const line = this.guests.line(now);
    return this.guests.present(now).map((guest) => {
      const place = line.indexOf(guest);
      return {
        id: guest.id,
        look: guest.look,
        state: guestState(guest, now) as GuestView["state"],
        place: place < 0 ? null : place,
        words: menu[guest.wants].words,
        ticket: guest.ticket,
        patienceEnds: patienceEnds(guest),
        ...(guest.teaAt === undefined ? {} : { cup: true as const }),
      };
    });
  }

  /** The guest with this id, if they are waiting to be asked and the player stands by. */
  private asked(guestId: string) {
    const { now } = this.clock;
    return this.guests.line(now).find((guest) => guest.id === guestId && guest.orderedAt === null);
  }

  private takeOrder(guestId: string, potId: PotId): Reply {
    if (this.panel !== "guests") return refuse("notNow");
    const guest = this.asked(guestId);
    if (!guest || !isPotId(potId)) return refuse("notFound");
    this.guests.takeOrder(guest, potId, this.clock.now);
    return done;
  }

  private turnAway(guestId: string): Reply {
    if (this.panel !== "guests") return refuse("notNow");
    const guest = this.asked(guestId);
    if (!guest) return refuse("notFound");
    this.guests.leave(guest, "turnedAway", this.clock.now);
    return done;
  }

  private serve(): Reply {
    if (!this.standsAt("table")) return refuse("notNow");
    const { shopkeeper, guests, clock, kitchen } = this;
    const { dish } = shopkeeper;
    const guest = guests.atTable(clock.now);
    if (!dish) return refuse("handsEmpty");
    if (!guest || guestState(guest, clock.now) !== "seated") return refuse("notFound");
    if (dish.overdone || trayCondition(dish.tray) === "Spoiled") return refuse("spoiled");
    if (dish.tray.potId !== guest.wants) return refuse("wrongPot");
    for (const portion of dish.tray.portions) kitchen.used.add(portion);
    shopkeeper.dish = null;
    guests.serve(guest, clock.now);
    return done;
  }

  private collect(): Reply {
    if (!this.standsAt("table")) return refuse("notNow");
    const { now } = this.clock;
    const guest = this.guests.atTable(now);
    if (!guest || guestState(guest, now) !== "done") return refuse("notFound");
    this.cashbook.record({ id: `sale-${guest.id}`, at: now, reason: "sale", cents: menu[guest.wants].priceCents });
    this.guests.leave(guest, "paid", now);
    return done;
  }

  private clearTable(): Reply {
    if (!this.standsAt("table")) return refuse("notNow");
    if (!this.guests.tableDirty) return refuse("notFound");
    if (!this.shopkeeper.emptyHanded) return refuse("handsFull");
    this.kitchen.dishes.bringBack();
    this.guests.clearTable(this.clock.now);
    return done;
  }

  // The day

  private openShop(hours: number): Reply {
    const { clock, day, guests, kitchen, seed } = this;
    if (this.panel !== "sign" || !day.mayOpen(clock.minuteOfDay)) return refuse("notNow");
    if (hours !== FULL_LUNCH_HOURS && hours !== SHORT_LUNCH_HOURS) return refuse("badAmount");
    if (!kitchen.stove.servings) return refuse("noBroth");
    day.open(clock.now, clock.minuteOfDay, hours);
    guests.list = day.practice
      ? practiceVisits(clock.day, clock.now)
      : drawVisits(seed, clock.day, clock.now, day.closesAt!, this.story.visitRules(day.practice));
    this.story.lunchOpened(clock.now);
    return done;
  }

  private closeShop(): Reply {
    if (this.panel !== "sign" || this.day.phase !== "open") return refuse("notNow");
    this.stopService();
    return done;
  }

  /** Nobody else comes. Those with a ticket are still served. */
  private stopService(): void {
    const { day, guests, clock } = this;
    guests.stopComing(clock.now);
    this.story.doorShut(clock.now);
    if (guests.present(clock.now).length) day.phase = "closing";
    else this.endLunch();
  }

  /** The one way a lunch ends, while its guests are still on the list. */
  private endLunch(): void {
    const { story, guests, clock, day, cashbook, shopkeeper } = this;
    const teaCents = cashbook.entries.reduce(
      (sum, { at, reason, cents }) => (reason === "tea" && at >= day.startedAt ? sum - cents : sum),
      0,
    );
    story.lunchEnded(this.shopDay, guests.list, clock.now, day.closesAt!, day.practice, teaCents);
    shopkeeper.tea = 0;
    day.phase = "closed";
  }

  private sleep(): Reply {
    if (this.panel !== "sign" || this.day.inService) return refuse("notNow");
    this.passNight();
    return done;
  }

  /** For a player who has been away for long. One night passes, however long it was. */
  private startNextMorning(): Reply {
    const { day, clock } = this;
    if (day.phase === "morning" && clock.now - day.startedAt <= FRESH_MORNING) return done;
    this.passNight();
    return done;
  }

  /** On to the next 7 AM, with the shop empty. */
  private passNight(): void {
    const { clock, day, guests, orderBook } = this;
    this.shutPanel();
    if (day.inService) {
      guests.sendHome(clock.now);
      this.endLunch();
    }
    const morning = clock.next(MORNING);
    orderBook.holdUntil(morning, clock.now);
    this.passMinutes(morning - clock.now);
  }

  private get stuck(): boolean {
    const { kitchen, shopkeeper, orderBook, cashbook, day } = this;
    const { servings, brothReadyAt } = kitchen.stove;
    return isStuck(
      [...kitchen.stores.flatMap(({ contents }) => contents), ...(shopkeeper.hands ? [shopkeeper.hands] : [])],
      [...kitchen.stores.flatMap(({ trays }) => trays), ...shopkeeper.trays],
      orderBook.orders,
      cashbook.balanceCents,
      // Once the day is over, the night pours it away.
      day.phase === "morning" && (servings > 0 || brothReadyAt !== null),
    );
  }

  /** A shift at the neighbour's café, for a player who cannot cook anything. It costs the lunch. */
  private helpNextDoor(): Reply {
    const { clock, day, cashbook } = this;
    if (this.panel !== "sign" || day.phase !== "morning" || clock.minuteOfDay >= LAST_CLOSING || !this.stuck) {
      return refuse("notNow");
    }
    day.phase = "closed";
    this.passMinutes(LAST_CLOSING - clock.minuteOfDay);
    cashbook.record({ id: `cafe-${clock.day}`, at: clock.now, reason: "cafe", cents: CAFE_PAY_CENTS });
    return done;
  }

  // The story

  /** The day of the shop, which runs from one 7 AM to the next. */
  private get shopDay(): number {
    return this.daysOver + 1;
  }

  private beginStory(shopName: string): Reply {
    const { story, day } = this;
    if (story.joined) return refuse("notNow");
    if (shopNameLength(shopName.trim()) > SHOP_NAME_LENGTH) return refuse("badAmount");
    // The practice lunch is behind them from the moment it closes.
    const practised = !day.practice || (day.phase === "closed" && day.closesAt !== null);
    story.begin(shopName, this.shopDay, practised);
    return done;
  }

  private declineStory(): Reply {
    if (this.story.joined !== null) return refuse("notNow");
    this.story.decline();
    return done;
  }

  private get mayChooseWelcome(): boolean {
    return this.story.lineSince !== null && !this.day.inService;
  }

  private chooseWelcome(welcome: Welcome): Reply {
    if (this.panel !== "sign" || !this.mayChooseWelcome) return refuse("notNow");
    if (!welcomes.includes(welcome)) return refuse("notFound");
    this.story.choose(welcome);
    return done;
  }

  private readPage(page: PageId): Reply {
    if (!this.story.pages.includes(page)) return refuse("notFound");
    this.story.turnPage(page);
    return done;
  }

  // Time

  private walk(seconds: number): void {
    const before = this.shopkeeper.site;
    this.shopkeeper.step(seconds);
    if (this.shopkeeper.site !== before) this.changes += 1;
  }

  private workOn(what: Work["what"], minutes: number): Reply {
    const { now } = this.clock;
    this.work = { what, from: now, until: now + minutes };
    return done;
  }

  private passMinutes(minutes: number): void {
    for (let i = 0; i < minutes; i++) this.passMinute();
    if (minutes) this.changes += 1;
  }

  private passMinute(): void {
    const { shopkeeper, kitchen, clock, guests, day } = this;
    clock.passMinute();
    const { now } = clock;
    kitchen.passMinute(now);
    shopkeeper.passMinute();
    if (this.work && now >= this.work.until) this.work = null;
    guests.passMinute(now);
    if (day.phase === "open" && now >= day.closesAt!) this.stopService();
    else if (day.phase === "closing" && !guests.present(now).length) this.endLunch();
    if (clock.minuteOfDay === MORNING) this.beginDay();
  }

  private beginDay(): void {
    const { guests, kitchen, clock, day } = this;
    // Only if somebody was kept all night.
    guests.sendHome(clock.now);
    if (day.inService) this.endLunch();
    guests.list = [];
    kitchen.stove.pourAway();
    day.begin(clock.now, costOf(kitchen.used.contents), kitchen.bin.grams);
    this.usedBefore = usedByFood(kitchen);
    this.story.morningBegan(this.shopDay);
  }
}

const viewOf = ({ id, name, grams, limitGrams, contents, trays }: Storage): StorageView => ({
  id, name, grams, limitGrams, contents, trays,
});
