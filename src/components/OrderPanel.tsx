"use client";

import { useId, useRef, useState } from "react";
import { foods } from "../game/content/foods";
import { suppliers } from "../game/content/suppliers";
import type { GameSnapshot } from "../game/core/snapshot";
import { orderState, type Order } from "../game/trade/orderBook";
import { quote, type Basket } from "../game/trade/quote";
import { CookCall } from "./CookCall";
import { dollars, duration, weight, when } from "./format";
import { ignoreHeldEnter } from "./keys";
import type { Dispatch, PanelProps } from "./panels";
import { Sheet } from "./Sheet";
import { StockAlerts } from "./StockAlerts";
import { StockCall } from "./StockLesson";
import { StockReport } from "./StockReport";
import styles from "./OrderPanel.module.css";

/** What the player has filled in, and what became of the last order sent from it. */
export type OrderForm = Readonly<{
  supplierId: string;
  basket: Basket;
  /** Where in `game.orders` the order just placed is, or that the game said no. */
  sent: number | "refused" | null;
}>;

/** A form with nothing in it. */
export const emptyForm = (supplierId: string): OrderForm => ({
  supplierId,
  basket: {},
  sent: null,
});

const supplierOf = (id: string) => suppliers.find((each) => each.id === id)!;

const totalOf = ({ supplierId, basket }: OrderForm) =>
  quote(supplierOf(supplierId), basket)?.totalCents ?? 0;

/** Why the basket cannot be sent, or "" if it can. */
function holdUp(totalCents: number, cashCents: number): string {
  if (totalCents === 0) return "Add packs to place an order.";
  return totalCents > cashCents
    ? `${dollars(totalCents - cashCents)} more than you have`
    : "";
}

/** The form with one pack fewer or more. The same form at either end. */
function stepPacks(form: OrderForm, offerId: string, by: -1 | 1): OrderForm {
  const basket = { ...form.basket, [offerId]: (form.basket[offerId] ?? 0) + by };
  return quote(supplierOf(form.supplierId), basket)
    ? { ...form, basket, sent: null }
    : form;
}

/**
 * Asks the game for what is in the basket, and says what the form holds next.
 * `game` is the snapshot from before. Nothing is sent while something holds the
 * basket up, and a refused basket stays.
 */
function sendOrder(
  game: GameSnapshot,
  dispatch: Dispatch,
  form: OrderForm,
): OrderForm {
  if (game.work || holdUp(totalOf(form), game.cashCents)) return form;
  const { supplierId, basket } = form;
  return dispatch({ type: "placeOrder", supplierId, basket }).ok
    ? { ...emptyForm(supplierId), sent: game.orders.length }
    : { ...form, sent: "refused" };
}

/** What the sheet says above Place order. */
function statusOf(game: GameSnapshot, form: OrderForm): string {
  if (game.work) return "You can order once the telephone call is over.";
  if (form.sent === "refused") return "The order was not placed.";
  const placed = form.sent === null ? undefined : game.orders[form.sent];
  if (!placed) return holdUp(totalOf(form), game.cashCents);
  // Told as of when it was placed, so the words stay the same past midnight.
  const { supplierId, placedAt, arrivesAt } = placed;
  return `Order placed. ${supplierOf(supplierId).name} arrives ${when(placedAt, arrivesAt)}.`;
}

/** Still to be checked in: those on the way, soonest first, then those at the door. */
function coming(orders: readonly Order[], now: number): readonly Order[] {
  const atDoor = (order: Order) => Number(orderState(order, now) === "atDoor");
  return orders
    .filter((order) => orderState(order, now) !== "received")
    .sort((a, b) => atDoor(a) - atDoor(b) || a.arrivesAt - b.arrivesAt);
}

/** The order sheet: choose a supplier and packs, and see what is coming. */
export function OrderPanel({ game, dispatch }: PanelProps) {
  const [form, setForm] = useState(() => emptyForm(suppliers[0].id));
  // Only what arrives after this is news.
  const [openedAt] = useState(game.now);
  return (
    <OrderSheet
      game={game}
      dispatch={dispatch}
      form={form}
      onForm={setForm}
      openedAt={openedAt}
    />
  );
}

/** The sheet for one state of the form, apart so that tests can show any of them. */
export function OrderSheet({
  game,
  dispatch,
  form,
  onForm,
  openedAt,
}: PanelProps &
  Readonly<{
    form: OrderForm;
    onForm: (form: OrderForm) => void;
    openedAt: number;
  }>) {
  const firstRef = useRef<HTMLInputElement>(null);
  const reasonId = useId();
  const groupName = useId();
  const supplier = supplierOf(form.supplierId);
  const total = totalOf(form);
  const orders = coming(game.orders, game.now);
  // On the telephone to the cook: the form stays as it is until the call ends.
  const busy = game.work !== null;

  return (
    <Sheet
      title="Order ingredients"
      closeLabel="Close"
      startOn={firstRef}
      onClose={() => dispatch({ type: "closePanel" })}
      footer={
        <>
          <dl className={styles.sums}>
            <div>
              <dt>Total</dt>
              <dd>{dollars(total)}</dd>
            </div>
            <div>
              <dt>Cash</dt>
              <dd>{dollars(game.cashCents)}</dd>
            </div>
            <div>
              <dt>Cash left</dt>
              <dd>{dollars(game.cashCents - total)}</dd>
            </div>
          </dl>
          <p id={reasonId} className={styles.reason} role="status">
            {statusOf(game, form)}
          </p>
          <button
            type="button"
            className={styles.place}
            aria-disabled={busy || holdUp(total, game.cashCents) !== ""}
            aria-describedby={reasonId}
            // The second click of a double click is not a new order.
            onClick={(event) => {
              if (event.detail < 2) onForm(sendOrder(game, dispatch, form));
            }}
            onKeyDown={ignoreHeldEnter}
          >
            Place order
          </button>
        </>
      }
    >
      <fieldset className={styles.suppliers}>
        <legend className={styles.heading}>Supplier</legend>
        {suppliers.map((each, index) => (
          <label key={each.id} className={styles.supplier}>
            <input
              ref={index === 0 ? firstRef : undefined}
              type="radio"
              name={groupName}
              value={each.id}
              checked={each.id === supplier.id}
              aria-disabled={busy}
              // Offers differ between suppliers, so the basket starts again.
              onChange={() => {
                if (!busy) onForm(emptyForm(each.id));
              }}
            />
            <span>
              <span className={styles.name}>{each.name}</span>
              <span>{`${each.quality} · Arrives in ${duration(each.leadMinutes)}`}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <h3 className={styles.heading}>Offers</h3>
      <ul className={styles.offers}>
        {supplier.offers.map((offer) => {
          const packs = form.basket[offer.id] ?? 0;
          const name = `${foods[offer.foodId].name}, ${weight(offer.grams)}`;
          const most = stepPacks(form, offer.id, 1) === form;
          const mostId = `${reasonId}-${offer.id}`;
          const low = game.stock.foods.find(({ foodId }) => foodId === offer.foodId)!.low;
          return (
            <li key={offer.id} className={styles.offer}>
              <p className={styles.details}>
                <span className={styles.name}>{name}</span>
                {low && <span className={styles.low}>Running low</span>}
                <span>{dollars(offer.priceCents)}</span>
                <span className={styles.small}>
                  {`${dollars((offer.priceCents * 100) / offer.grams)} per 100 g`}
                </span>
              </p>
              <div className={styles.stepper} role="group" aria-label={`Packs of ${name}`}>
                {/* Not `disabled` at an end: focus would be lost to the page. */}
                <button
                  type="button"
                  className={styles.step}
                  aria-label={`One fewer: ${name}`}
                  aria-disabled={busy || packs === 0}
                  onClick={() => {
                    if (!busy) onForm(stepPacks(form, offer.id, -1));
                  }}
                  onKeyDown={ignoreHeldEnter}
                >
                  −
                </button>
                <output className={styles.count}>{packs}</output>
                <button
                  type="button"
                  className={styles.step}
                  aria-label={`One more: ${name}`}
                  aria-disabled={busy || most}
                  aria-describedby={most ? mostId : undefined}
                  onClick={() => {
                    if (!busy) onForm(stepPacks(form, offer.id, 1));
                  }}
                  onKeyDown={ignoreHeldEnter}
                >
                  +
                </button>
              </div>
              {most && (
                <p id={mostId} className={styles.most}>
                  That is the most in one order.
                </p>
              )}
            </li>
          );
        })}
      </ul>
      <section className={styles.coming}>
        <h3 className={styles.heading}>Your orders</h3>
        {orders.length ? (
          <ul className={styles.orders}>
            {orders.map((order) => (
              <li key={order.id} className={styles.order}>
                <p className={styles.from}>
                  <span className={styles.name}>{supplierOf(order.supplierId).name}</span>
                  <span>{dollars(order.totalCents)}</span>
                </p>
                <p className={styles.small}>
                  {order.lines
                    .map(({ foodId, grams }) => `${foods[foodId].name}, ${weight(grams)}`)
                    .join(" · ")}
                </p>
                <p>
                  {`${orderState(order, game.now) === "atDoor" ? "At the door since" : "Arrives"} ${when(game.now, order.arrivesAt)}`}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.nothing}>Nothing on the way.</p>
        )}
        {/* Always here, so a screen reader hears each arrival as it is added.
            Its words never change, so it is said once. */}
        <div className={styles.spoken} aria-live="polite">
          {orders
            .filter(
              (order) => order.arrivesAt > openedAt && orderState(order, game.now) === "atDoor",
            )
            .map((order) => (
              <p key={order.id}>
                {`${supplierOf(order.supplierId).name}: at the door since ${when(order.arrivesAt, order.arrivesAt)}.`}
              </p>
            ))}
        </div>
      </section>
      <CookCall game={game} dispatch={dispatch} />
      <StockCall game={game} dispatch={dispatch} />
      <StockAlerts game={game} dispatch={dispatch} />
      <StockReport game={game} />
    </Sheet>
  );
}
