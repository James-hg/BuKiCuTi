"use client";

import { suppliers } from "../game/content/suppliers";
import type { GameSnapshot } from "../game/core/snapshot";
import { orderState, type OrderState } from "../game/trade/orderBook";
import { foodBalance } from "../game/trade/report";
import { yuan, weight, when } from "./format";
import { ignoreHeldEnter } from "./keys";
import styles from "./StockReport.module.css";

const STATES: Record<OrderState, string> = {
  onTheWay: "On the way",
  atDoor: "At the door",
  received: "Received",
};

/** A share of `whole`, in per cent. Some of it is never called 0%. */
function share(part: number, whole: number): string {
  const percent = Math.round((part * 100) / whole);
  return part && !percent ? "less than 1%" : `${percent}%`;
}

/** Whether the grams received are all still somewhere, and if not by how much. */
function balance(missing: number): string {
  if (missing > 0) return `${weight(missing)} is missing.`;
  if (missing < 0) return `${weight(-missing)} more than was received.`;
  return "Every gram is accounted for.";
}

/** A name, its figure, and what may be said of the figure under it. */
type Row = readonly [name: string, value: string, note?: string];

function Sums({ caption, rows }: Readonly<{ caption: string; rows: readonly Row[] }>) {
  return (
    <table className={styles.sums}>
      <caption className={styles.heading}>{caption}</caption>
      <tbody>
        {rows.map(([name, value, note]) => (
          <tr key={name}>
            <th scope="row">{name}</th>
            <td>
              {value}
              {note && <span className={styles.note}>{note}</span>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * Where every gram and cent went, shut until asked for. Every figure is read
 * from the snapshot: nothing is counted here that the game could count.
 */
export function StockReport({ game }: { game: GameSnapshot }) {
  const { report, orders, now } = game;
  const { receivedGrams, storedGrams, carriedGrams, heatingGrams, usedGrams, binnedGrams } = report;
  const uncollected = orders
    .filter((order) => orderState(order, now) !== "received")
    .flatMap(({ lines }) => lines)
    .reduce((sum, { grams }) => sum + grams, 0);
  const missing = foodBalance(report);
  const ofReceived = receivedGrams
    ? `${share(binnedGrams, receivedGrams)} of received`
    : undefined;

  return (
    <details className={styles.report}>
      <summary className={styles.summary} onKeyDown={ignoreHeldEnter}>
        Stock and cash
      </summary>
      <Sums
        caption="Food"
        rows={[
          ["Paid for, not collected yet", weight(uncollected)],
          ["Received", weight(receivedGrams)],
          ["Stored in the shop", weight(storedGrams)],
          ["In hand", weight(carriedGrams)],
          ["On the stove", weight(heatingGrams)],
          ["Cooked and served", weight(usedGrams)],
          ["Thrown away", weight(binnedGrams), ofReceived],
        ]}
      />
      <p className={missing ? styles.wrong : styles.balance}>{balance(missing)}</p>
      <Sums
        caption="Cash"
        rows={[
          ["Started with", yuan(report.openingCents)],
          ["Spent on orders", yuan(report.spentCents)],
          ...(report.teaCents ? [["Spent on tea", yuan(report.teaCents)] as const] : []),
          ["Earned", yuan(report.earnedCents)],
          ["Cash now", yuan(report.cashCents)],
        ]}
      />
      <h4 className={styles.heading}>All orders</h4>
      {orders.length ? (
        <ul className={styles.orders}>
          {orders.map((order) => (
            <li key={order.id} className={styles.order}>
              <p className={styles.from}>
                <span className={styles.name}>
                  {suppliers.find(({ id }) => id === order.supplierId)!.name}
                </span>
                <span>{yuan(order.totalCents)}</span>
              </p>
              <p className={styles.small}>
                {`Ordered ${when(now, order.placedAt)} · ${STATES[orderState(order, now)]}`}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.none}>No orders yet.</p>
      )}
    </details>
  );
}
