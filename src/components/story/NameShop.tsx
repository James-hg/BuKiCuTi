"use client";

import { useId, useState } from "react";
import { DEFAULT_SHOP_NAME, SHOP_NAME_LENGTH } from "../../game/content/story";
import type { GameSnapshot } from "../../game/core/snapshot";
import { shopNameLength } from "../../game/story/story";
import type { SaveProblem } from "../../save/keeper";
import { yuan } from "../format";
import { ignoreHeldEnter } from "../keys";
import { TROUBLE } from "../PauseScreen";
import { StoryCard } from "./StoryCard";
import styles from "./StoryCard.module.css";

/** Whether the name fits. Not `maxLength`, which counts an emoji as two. */
export const nameFits = (name: string): boolean => shopNameLength(name.trim()) <= SHOP_NAME_LENGTH;

/**
 * Asks for the shop's name. For a new game it is the first page, before the
 * street, and cannot be put away. An older game comes here by choice, and may
 * go `onBack`.
 */
export function NameShop({
  game,
  problem,
  onName,
  onBack,
}: Readonly<{
  game: GameSnapshot;
  /** Trouble with the save, which is still to be said. */
  problem: SaveProblem;
  onName: (shopName: string) => void;
  onBack?: () => void;
}>) {
  const [name, setName] = useState("");
  const fieldId = useId();
  const wrongId = useId();
  const fits = nameFits(name);

  return (
    <StoryCard title={onBack ? "Your shop" : "A shop of your own"}>
      {problem && problem !== "openElsewhere" && (
        <p className={styles.wrong} role={problem === "unavailable" ? "alert" : undefined}>
          {TROUBLE[problem]}
        </p>
      )}
      <p>
        {onBack
          ? "What is your shop called?"
          : `Jianyang, Sichuan, 1994. You have rented a small room with one table, and ${yuan(game.cashCents)} is left.`}
      </p>
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          if (fits) onName(name);
        }}
      >
        <label className={styles.label} htmlFor={fieldId}>
          Your shop&rsquo;s name
        </label>
        <input
          id={fieldId}
          className={styles.field}
          data-start
          type="text"
          autoComplete="off"
          placeholder={DEFAULT_SHOP_NAME}
          value={name}
          aria-invalid={!fits}
          aria-describedby={wrongId}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={ignoreHeldEnter}
        />
        <p id={wrongId} className={styles.wrong} role="status">
          {fits ? "" : `A name has at most ${SHOP_NAME_LENGTH} characters.`}
        </p>
        <button type="submit" className={styles.button} onKeyDown={ignoreHeldEnter}>
          {onBack ? "Begin" : "Open the door"}
        </button>
        {onBack && (
          <button type="button" className={styles.lesser} onClick={onBack} onKeyDown={ignoreHeldEnter}>
            Back
          </button>
        )}
      </form>
    </StoryCard>
  );
}
