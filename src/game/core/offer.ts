import type { Site } from "../types";
import type { Act } from "./commands";
import { potState } from "../kitchen/stove";
import { guestState } from "../service/guests";
import type { Game } from "./game";

/** What E does at the spot in reach. Without an act it opens the door or panel there. */
export type Offer = Readonly<{ prompt: Site; act: Act | null }>;

/** The offer where the shopkeeper stands, or null if there is nothing to do. */
export function offerAt(game: Game): Offer | null {
  const { shopkeeper, kitchen, guests, clock } = game;
  const { site, trays, dish, emptyHanded } = shopkeeper;
  if (!site) return null;
  const { stove, dishes } = kitchen;
  const plain: Offer = { prompt: site, act: null };
  const act = (type: Act["type"], label: string): Offer => ({ prompt: labelled(site, label), act: { type } });

  switch (site.id) {
    case "guests":
      if (shopkeeper.tea && guests.withoutTea(clock.now).length) return act("pourTea", "Pour tea");
      return guests.toAsk(clock.now) ? plain : null;
    case "table": {
      const guest = guests.atTable(clock.now);
      const state = guest && guestState(guest, clock.now);
      if (state === "seated" && dish && !dish.overdone) return act("serve", "Serve");
      if (state === "done") return act("collect", "Take payment");
      return guests.tableDirty && emptyHanded ? act("clearTable", "Clear the table") : null;
    }
    case "stove":
      if (trays.length && stove.servings && stove.hasFreeBurner && dishes.clean) {
        return act("heat", "Heat the pot");
      }
      if (emptyHanded && stove.pots.some((pot) => potState(pot, clock.now) !== "heating")) {
        return act("lift", "Lift the pot");
      }
      return plain;
    case "sink":
      return dishes.dirty && emptyHanded ? act("wash", "Wash up") : null;
    default:
      return plain;
  }
}

const known = new Map<string, Site>();

/**
 * `site` under another label. The same two always give the same object, because
 * the screen tells a new prompt from an old one by comparing them.
 */
function labelled(site: Site, label: string): Site {
  const key = `${site.id}/${label}`;
  const prompt = known.get(key) ?? Object.freeze({ ...site, label });
  known.set(key, prompt);
  return prompt;
}
