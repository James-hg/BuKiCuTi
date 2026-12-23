import type { Supplier } from "../content/suppliers";

/** Packs wanted, by offer id. */
export type Basket = Readonly<Record<string, number>>;
/** `grams` and `costCents` are for all the packs together. */
export type OrderLine = Readonly<{
  offerId: string;
  label: string;
  packs: number;
  grams: number;
  costCents: number;
}>;
export type PurchaseOrder = Readonly<{
  id: string;
  supplierId: string;
  lines: readonly OrderLine[];
  totalCents: number;
  leadMinutes: number;
}>;
export type Books = Readonly<{ cashCents: number; orders: readonly PurchaseOrder[] }>;
export type Refusal = "empty" | "invalid" | "unaffordable";
export type Placed = Readonly<{ ok: true; books: Books } | { ok: false; reason: Refusal }>;

const MOST_PACKS = 99;

/** Lines in the supplier's own order, without zeros. Null if the basket is invalid. */
export function quote(
  supplier: Supplier,
  basket: Basket,
): Readonly<{ lines: readonly OrderLine[]; totalCents: number }> | null {
  const valid = Object.entries(basket).every(
    ([id, packs]) =>
      supplier.offers.some((offer) => offer.id === id) &&
      Number.isInteger(packs) &&
      packs >= 0 &&
      packs <= MOST_PACKS,
  );
  if (!valid) return null;

  const lines: OrderLine[] = supplier.offers.flatMap((offer) => {
    const packs = basket[offer.id] ?? 0;
    if (packs === 0) return [];
    return [
      {
        offerId: offer.id,
        label: offer.label,
        packs,
        grams: packs * offer.grams,
        costCents: packs * offer.priceCents,
      },
    ];
  });
  return { lines, totalCents: lines.reduce((sum, line) => sum + line.costCents, 0) };
}

/**
 * Charges for the basket and records the order. An `orderId` already on the
 * books changes nothing, so a repeated action never charges twice.
 */
export function placeOrder(
  books: Books,
  supplier: Supplier,
  basket: Basket,
  orderId: string,
): Placed {
  if (books.orders.some((order) => order.id === orderId)) return { ok: true, books };

  const quoted = quote(supplier, basket);
  if (!quoted) return { ok: false, reason: "invalid" };
  if (!quoted.lines.length) return { ok: false, reason: "empty" };
  if (quoted.totalCents > books.cashCents) return { ok: false, reason: "unaffordable" };

  const order: PurchaseOrder = {
    id: orderId,
    supplierId: supplier.id,
    lines: quoted.lines,
    totalCents: quoted.totalCents,
    leadMinutes: supplier.leadMinutes,
  };
  return {
    ok: true,
    books: {
      cashCents: books.cashCents - order.totalCents,
      orders: [...books.orders, order],
    },
  };
}
