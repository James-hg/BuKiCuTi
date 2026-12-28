import type { Supplier } from "../content/suppliers";
import type { OrderLine, Quote } from "./quote";

export type Order = Readonly<{
  id: string;
  supplierId: string;
  lines: readonly OrderLine[];
  totalCents: number;
  placedAt: number;
  arrivesAt: number;
  /** Null until the player has checked it in. */
  receivedAt: number | null;
}>;

export type OrderState = "onTheWay" | "atDoor" | "received";

/** Read from its times, so it can never disagree with them. */
export function orderState({ arrivesAt, receivedAt }: Order, now: number): OrderState {
  if (receivedAt !== null) return "received";
  return arrivesAt <= now ? "atDoor" : "onTheWay";
}

/** Every order ever placed, oldest first. */
export class OrderBook {
  private list: Order[] = [];

  get orders(): readonly Order[] {
    return this.list;
  }

  place(supplier: Supplier, { lines, totalCents }: Quote, now: number): Order {
    const order: Order = {
      id: `order-${this.list.length + 1}`,
      supplierId: supplier.id,
      lines,
      totalCents,
      placedAt: now,
      arrivesAt: now + supplier.leadMinutes,
      receivedAt: null,
    };
    this.list = [...this.list, order];
    return order;
  }

  /** Delivered, and still to be checked in. */
  waiting(now: number): readonly Order[] {
    return this.list.filter((order) => orderState(order, now) === "atDoor");
  }

  /** When the next delivery comes, or null if nothing is on its way. */
  nextArrival(now: number): number | null {
    const times = this.list.map(({ arrivesAt }) => arrivesAt).filter((at) => at > now);
    return times.length ? Math.min(...times) : null;
  }

  markReceived(received: Order, now: number): void {
    this.list = this.list.map((order) =>
      order === received ? { ...order, receivedAt: now } : order,
    );
  }

  /** Whatever would come after `now`, while the shop is empty, comes at `morning`. */
  holdUntil(morning: number, now: number): void {
    this.list = this.list.map((order) =>
      order.arrivesAt > now && order.arrivesAt < morning ? { ...order, arrivesAt: morning } : order,
    );
  }

  load(orders: readonly Order[]): void {
    this.list = [...orders];
  }
}
