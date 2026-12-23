import { expect, it } from "vitest";
import { suppliers } from "../content/suppliers";
import { OrderBook, orderState } from "./orderBook";
import { quote } from "./quote";

const [harbour, valley] = suppliers;
const some = quote(harbour, { "harbour-mushrooms-500g": 1 })!;
const bulk = quote(valley, { "valley-mushrooms-2kg": 1 })!;

it("promises each order by its supplier's own time", () => {
  const book = new OrderBook();
  expect(book.place(harbour, some, 420)).toEqual({
    id: "order-1",
    supplierId: "harbour",
    lines: some.lines,
    totalCents: 400,
    placedAt: 420,
    arrivesAt: 540,
    receivedAt: null,
  });
  expect(book.place(valley, bulk, 430)).toMatchObject({ id: "order-2", arrivesAt: 910 });
});

it("follows an order from the road to the door to the kitchen", () => {
  const book = new OrderBook();
  const order = book.place(harbour, some, 420);
  expect([420, 539, 540, 9999].map((now) => orderState(order, now))).toEqual(["onTheWay", "onTheWay", "atDoor", "atDoor"]);
  expect(book.waiting(539)).toEqual([]);
  expect(book.waiting(540)).toEqual([order]);
  book.markReceived(order, 600);
  expect(book.waiting(9999)).toEqual([]);
  expect(orderState(book.orders[0], 9999)).toBe("received");
  // The order handed out before is a record of that moment.
  expect(order.receivedAt).toBeNull();
});

it("keeps two orders placed in the same minute apart", () => {
  const book = new OrderBook();
  const first = book.place(harbour, some, 420);
  book.place(harbour, some, 420);
  book.markReceived(first, 540);
  expect(book.waiting(540).map(({ id }) => id)).toEqual(["order-2"]);
});

it("knows when the next one comes", () => {
  const book = new OrderBook();
  expect(book.nextArrival(420)).toBeNull();
  book.place(valley, bulk, 420);
  book.place(harbour, some, 430);
  expect([430, 549, 550, 899, 900].map((now) => book.nextArrival(now))).toEqual([550, 550, 900, 900, null]);
});
