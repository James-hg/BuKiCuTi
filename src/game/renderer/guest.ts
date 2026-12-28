import { Container, Polygon } from "pixi.js";
import { guestPlaces } from "../content/scenes";
import type { Point } from "../types";
import { lit } from "./art";
import { project } from "./projection";

export type GuestLook = 0 | 1 | 2;
export type GuestArt = Container & { setSeated(seated: boolean): void };

/** Points on a standing guest, in projected px from the feet, as ACTOR_BODY. */
export const GUEST_BODY: readonly Point[] = Object.freeze(
  [
    { x: -4, y: -6 },
    { x: 4, y: -6 },
    { x: -7, y: -26 },
    { x: 7, y: -26 },
    { x: 0, y: -39 },
    { x: 0, y: -52 },
  ].map((point) => Object.freeze(point)),
);

/** Round a standing guest of any look, head to feet, in projected px. */
const OUTLINE = new Polygon([-8, -62, 8, -62, 14, -44, 13, 2, -13, 2, -14, -44]);

/** Whether a tap, in projected px from the feet, landed on a standing guest. */
export function isGuestHit(px: Point): boolean {
  return OUTLINE.contains(px.x, px.y);
}

/**
 * One of the three guests, standing when drawn. Place it with its feet on a
 * cell, or seated on `guestPlaces.seat`, as `placeActor` places the shopkeeper.
 * Needs the art loaded.
 */
export function drawGuest(look: GuestLook): GuestArt {
  const standing = new Container({ label: "standing" });
  // The same shadow as the shopkeeper's.
  standing.addChild(lit("shadow"), lit(`guest-${look}` as "guest-0"));

  // Painted on the stool where it stands in the room, so moved back to the seat.
  const seated = new Container({ label: "seated", visible: false });
  const seat = project(guestPlaces.seat);
  seated.position.set(-seat.x, -seat.y);
  seated.addChild(lit(`guest-${look}-seated` as "guest-0-seated"));

  const art = new Container({ label: `guest-${look}` });
  art.addChild(standing, seated);
  return Object.assign(art, {
    setSeated(next: boolean) {
      seated.visible = next;
      standing.visible = !next;
    },
  });
}
