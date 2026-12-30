import { describe, expect, it } from "vitest";
import { mushrooms } from "../game/kitchen/lot.fake";
import { lotName, lotOrigin } from "./lotText";

const AT_9_05 = 9 * 60 + 5;
const lot = mushrooms(1, 0, {
  grams: 2000,
  costCents: 1400,
  arrivedAt: AT_9_05,
}).lot;

describe("lot texts", () => {
  it("names a lot by its food", () => {
    expect(lotName(lot)).toBe("Mushrooms");
    expect(lotName({ ...lot, foodId: "napaCabbage" })).toBe("Napa cabbage");
  });

  it("says who sold it, when it came, and what was bought for how much", () => {
    expect(lotOrigin(lot, AT_9_05)).toBe("Riverside Produce, 9:05 AM · 2 kg for ¥14.00");
    expect(lotOrigin({ ...lot, supplierId: "valley", costCents: 1100 }, AT_9_05)).toBe(
      "Valley Wholesale, 9:05 AM · 2 kg for ¥11.00",
    );
  });

  it("names the day once it is not today", () => {
    expect(lotOrigin(lot, AT_9_05 + 24 * 60)).toBe(
      "Riverside Produce, yesterday, 9:05 AM · 2 kg for ¥14.00",
    );
  });
});
