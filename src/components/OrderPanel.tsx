"use client";

import { useEffect, useEffectEvent, useId, useRef, useState } from "react";
import type { Supplier } from "../game/content/suppliers";
import { quote, type Basket } from "../game/trade/purchase";
import { ignoreHeldEnter } from "./keys";
import styles from "./OrderPanel.module.css";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const dollars = (cents: number) => money.format(cents / 100);
const weight = (grams: number) => (grams < 1000 ? `${grams} g` : `${grams / 1000} kg`);
const wait = (minutes: number) => (minutes % 60 ? `${minutes} min` : `${minutes / 60} h`);

/**
 * The order sheet as a modal, shown as soon as it mounts. `onPlace` asks for an
 * order; the basket empties once `cashCents` shows it was charged. `onClose`
 * runs once when the player closes the sheet, and never because it unmounted.
 */
export function OrderPanel({
  suppliers,
  cashCents,
  onPlace,
  onClose,
}: {
  suppliers: readonly Supplier[];
  cashCents: number;
  onPlace: (supplierId: string, basket: Basket) => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const firstRef = useRef<HTMLInputElement>(null);
  const headingId = useId();
  const reasonId = useId();
  const groupName = useId();
  // The latest `onClose`, without reopening the dialog when it changes.
  const closed = useEffectEvent(() => onClose());

  const [chosen, setChosen] = useState(suppliers[0].id);
  const [filled, setFilled] = useState<{ basket: Basket; cashCents: number }>({
    basket: {},
    cashCents,
  });
  // A change of cash empties the basket, before anything shows the old one.
  if (filled.cashCents !== cashCents) setFilled({ basket: {}, cashCents });
  const fill = (basket: Basket) => setFilled({ basket, cashCents });

  const supplier = suppliers.find((each) => each.id === chosen) ?? suppliers[0];
  const basket = filled.basket;
  const total = quote(supplier, basket)?.totalCents ?? 0;
  const reason =
    total === 0
      ? "Add packs to place an order."
      : total > cashCents
        ? `${dollars(total - cashCents)} more than you have`
        : "";

  useEffect(() => {
    const dialog = dialogRef.current!;
    // Strict Mode closes and reopens the dialog while the first "close" is
    // still queued. Only a dialog that is really shut counts.
    const onShut = () => {
      if (!dialog.open) closed();
    };
    dialog.addEventListener("close", onShut);
    dialog.showModal();
    firstRef.current!.focus();
    return () => {
      dialog.removeEventListener("close", onShut);
      dialog.close();
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className={styles.panel}
      aria-labelledby={headingId}
      // Game keys listen on window and must not act behind the panel.
      onKeyDown={(event) => event.stopPropagation()}
    >
      <header className={styles.header}>
        <h2 id={headingId} className={styles.title}>
          Order ingredients
        </h2>
      </header>
      <div className={styles.body}>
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
                // Offers differ between suppliers, so the basket starts again.
                onChange={() => {
                  setChosen(each.id);
                  fill({});
                }}
              />
              <span>
                <span className={styles.supplierName}>{each.name}</span>
                <span>{`${each.quality} · Arrives in ${wait(each.leadMinutes)}`}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <h3 className={styles.heading}>Offers</h3>
        <ul className={styles.offers}>
          {supplier.offers.map((offer) => {
            const packs = basket[offer.id] ?? 0;
            const name = `${offer.label}, ${weight(offer.grams)}`;
            // Spent buttons stay focusable: focus lost to the page would let
            // keys reach the game behind the sheet.
            const step = (by: number) => {
              const next = packs + by;
              const wanted = { ...basket, [offer.id]: next };
              if (quote(supplier, wanted)) fill(wanted);
            };
            return (
              <li key={offer.id} className={styles.offer}>
                <p className={styles.details}>
                  <span className={styles.name}>{name}</span>
                  <span>{dollars(offer.priceCents)}</span>
                  <span className={styles.unit}>
                    {`${dollars((offer.priceCents * 100) / offer.grams)} per 100 g`}
                  </span>
                </p>
                <div className={styles.stepper} role="group" aria-label={`Packs of ${name}`}>
                  <button
                    type="button"
                    className={styles.step}
                    aria-label={`One fewer: ${name}`}
                    aria-disabled={packs === 0}
                    onClick={() => step(-1)}
                    onKeyDown={ignoreHeldEnter}
                  >
                    −
                  </button>
                  <output className={styles.count}>{packs}</output>
                  <button
                    type="button"
                    className={styles.step}
                    aria-label={`One more: ${name}`}
                    aria-disabled={quote(supplier, { [offer.id]: packs + 1 }) === null}
                    onClick={() => step(1)}
                    onKeyDown={ignoreHeldEnter}
                  >
                    +
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
      <footer className={styles.footer}>
        <dl className={styles.sums}>
          <div>
            <dt>Total</dt>
            <dd>{dollars(total)}</dd>
          </div>
          <div>
            <dt>Cash</dt>
            <dd>{dollars(cashCents)}</dd>
          </div>
          <div>
            <dt>Cash left</dt>
            <dd>{dollars(cashCents - total)}</dd>
          </div>
        </dl>
        <p id={reasonId} className={styles.reason} role="status">
          {reason}
        </p>
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.place}
            aria-disabled={reason !== ""}
            aria-describedby={reasonId}
            onClick={() => {
              if (!reason) onPlace(supplier.id, basket);
            }}
            onKeyDown={ignoreHeldEnter}
          >
            Place order
          </button>
          <button
            type="button"
            className={styles.close}
            onClick={() => dialogRef.current?.close()}
            onKeyDown={ignoreHeldEnter}
          >
            Close
          </button>
        </div>
      </footer>
    </dialog>
  );
}
