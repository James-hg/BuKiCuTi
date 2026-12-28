import { FRIDGE_C, ROOM_C, SHELF_LIMIT_GRAMS, STARTING_CASH_CENTS, STARTING_MINUTE } from "../content/newGame";
import { shop, street } from "../content/scenes";
import { suppliers } from "../content/suppliers";
import { wearPerMinute } from "../kitchen/food";
import { COLDEST_C, Fridge, WARMEST_C } from "../kitchen/fridge";
import { Kitchen } from "../kitchen/kitchen";
import { join, Storage } from "../kitchen/storage";
import { Cashbook } from "../trade/cashbook";
import { unpack } from "../trade/delivery";
import { OrderBook } from "../trade/orderBook";
import { quote, type Basket } from "../trade/quote";
import { makeReport } from "../trade/report";
import type { SceneId } from "../types";
import { Shopkeeper } from "../world/shopkeeper";
import { Clock } from "./clock";
import { done, refuse, type Command, type Reply } from "./commands";
import type { GameSnapshot, Panel, StorageView } from "./snapshot";

const SCENES = { street, shop };
const ARRIVAL = {
  shop: shop.spawn,
  street: street.sites.find(({ id }) => id === "entry")!.approach,
};

/** One whole game. The screen sends it commands and draws its snapshots. */
export class Game {
  readonly clock = new Clock(STARTING_MINUTE);
  readonly cashbook = new Cashbook(STARTING_CASH_CENTS, STARTING_MINUTE);
  readonly orderBook = new OrderBook();
  readonly shopkeeper = new Shopkeeper(street);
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
  panel: Panel | null = null;
  /** Where the door being walked through leads. Time stands still meanwhile. */
  destination: SceneId | null = null;
  /** Goes up whenever a new snapshot would differ from the last. */
  changes = 0;

  dispatch(command: Command): Reply {
    const reply = this.carryOut(command);
    if (reply.ok) this.changes += 1;
    return reply;
  }

  /** Moves the game on by `seconds` of play. */
  tick(seconds: number): void {
    if (this.destination) return;
    if (!this.panel) this.walk(seconds);
    this.passMinutes(this.clock.minutesDue(seconds));
  }

  snapshot(): GameSnapshot {
    const { clock, cashbook, orderBook, shopkeeper, kitchen } = this;
    const { name, actualC, targetC, doorOpen, shelves } = kitchen.fridge;
    return {
      now: clock.now,
      day: clock.day,
      minuteOfDay: clock.minuteOfDay,
      cashCents: cashbook.balanceCents,
      scene: shopkeeper.scene.id,
      prompt: this.panel || this.destination ? null : shopkeeper.site,
      panel: this.panel,
      hands: shopkeeper.hands,
      fridge: { name, actualC, targetC, doorOpen, shelves: shelves.map(viewOf) },
      crate: viewOf(kitchen.crate),
      orders: orderBook.orders,
      report: makeReport(orderBook, cashbook, kitchen, shopkeeper.hands),
    };
  }

  private carryOut(command: Command): Reply {
    if (this.destination && command.type !== "arrive") return refuse("notNow");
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
      case "setFridge":
        return this.setFridge(command.targetC);
      case "placeOrder":
        return this.placeOrder(command.supplierId, command.basket);
      case "waitForDelivery":
        return this.waitForDelivery();
      case "receiveOrder":
        return this.receiveOrder(command.orderId);
    }
  }

  // Moving about

  private walkTo(goal: { x: number; y: number }): Reply {
    if (this.panel) return refuse("notNow");
    return this.shopkeeper.walkTo(goal) ? done : refuse("noWayThere");
  }

  private interact(): Reply {
    if (this.panel) return refuse("notNow");
    const site = this.shopkeeper.site;
    if (!site || site.id === "table") return refuse("nothingHere");
    if (site.id === "entry") this.destination = "shop";
    else if (site.id === "exit") this.destination = "street";
    else this.openPanel(site.id);
    return done;
  }

  private arrive(): Reply {
    if (!this.destination) return refuse("notNow");
    this.shopkeeper.enter(SCENES[this.destination], ARRIVAL[this.destination]);
    this.destination = null;
    return done;
  }

  private openPanel(panel: Panel): void {
    this.panel = panel;
    if (panel === "fridge") this.kitchen.fridge.doorOpen = true;
  }

  private closePanel(): Reply {
    if (!this.panel) return refuse("notNow");
    this.panel = null;
    this.kitchen.fridge.doorOpen = false;
    return done;
  }

  // Food

  private take(from: string, lotId: string, grams: number): Reply {
    const { shopkeeper } = this;
    const { hands } = shopkeeper;
    // Food thrown away stays thrown away.
    const storage = from === "bin" ? undefined : this.inReach(from);
    const portion = storage?.find(lotId);
    if (!storage || !portion) return refuse("notFound");
    if (hands && hands.lot.id !== lotId) return refuse("handsFull");
    if (!Number.isInteger(grams) || grams <= 0 || grams > portion.grams) return refuse("badAmount");
    const taken = storage.remove(portion, grams);
    shopkeeper.hands = hands ? join(hands, taken) : taken;
    return done;
  }

  private put(to: string): Reply {
    const { shopkeeper } = this;
    const { hands } = shopkeeper;
    const storage = this.inReach(to);
    if (!storage) return refuse("notFound");
    if (!hands) return refuse("handsEmpty");
    if (!storage.hasRoomFor(hands.grams)) return refuse("noRoom");
    storage.add(hands);
    shopkeeper.hands = null;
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
    const { fridge, crate, bin } = this.kitchen;
    const open: Partial<Record<Panel, readonly Storage[]>> = {
      fridge: fridge.shelves,
      crate: [crate],
      bin: [bin],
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

  // Time

  private walk(seconds: number): void {
    const before = this.shopkeeper.site;
    this.shopkeeper.step(seconds);
    if (this.shopkeeper.site !== before) this.changes += 1;
  }

  private passMinutes(minutes: number): void {
    const { shopkeeper, kitchen, clock } = this;
    for (let i = 0; i < minutes; i++) {
      clock.passMinute();
      kitchen.passMinute();
      const { hands } = shopkeeper;
      if (hands) shopkeeper.hands = { ...hands, wear: hands.wear + wearPerMinute(ROOM_C) };
    }
    if (minutes) this.changes += 1;
  }
}

const viewOf = ({ id, name, grams, limitGrams, contents }: Storage): StorageView => ({
  id, name, grams, limitGrams, contents,
});
