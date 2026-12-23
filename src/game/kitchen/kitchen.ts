import { ROOM_C } from "../content/newGame";
import { wearPerMinute } from "./food";
import type { Fridge } from "./fridge";
import type { Storage } from "./storage";

/** Everything in the restaurant that holds food. */
export class Kitchen {
  constructor(
    readonly fridge: Fridge,
    /** Deliveries wait here until they are put away. */
    readonly crate: Storage,
    readonly bin: Storage,
  ) {}

  passMinute(): void {
    this.fridge.passMinute();
    this.crate.wearBy(wearPerMinute(ROOM_C));
  }
}
