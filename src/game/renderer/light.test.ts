import { describe, expect, it } from "vitest";
import table from "../../../public/art/sprites.json";
import { lightAt, type Light } from "./light";

const at = (hours: number, minutes = 0) => hours * 60 + minutes;
const day = Array.from({ length: 24 * 60 }, (_, minute) => minute);
const channels = (colour: number) => [(colour >> 16) & 0xff, (colour >> 8) & 0xff, colour & 0xff];
const sky = (light: Light) => light.sky.map((colour) => Number.parseInt(colour.slice(1), 16));
/** Every number of a light, colours by channel from 0 to 255. */
const parts = (light: Light) => [
  ...[light.base, light.sun, ...sky(light)].flatMap(channels),
  ...[light.sunAlpha, light.glow, light.shadow].map((share) => share * 255),
];
const brightness = (light: Light) => channels(light.base).reduce((sum, c) => sum + c);

describe("lightAt", () => {
  it("is the golden hour the art was painted for at 17:30, to the digit", () => {
    const golden = {
      base: Number.parseInt(table.baseTint.slice(1), 16),
      sun: 0xffffff,
      sunAlpha: 1,
      glow: 0.3,
      shadow: 0.75,
    };
    expect(lightAt(at(17, 30))).toEqual({ ...golden, sky: ["#f2d4a6", "#d8b88f", "#a58b6e"] });
    expect(lightAt(at(17, 30), true)).toMatchObject(golden);
  });

  it.each([false, true])("gives whole tints within range all day, inside %s", (inside) => {
    for (const minute of day) {
      const light = lightAt(minute, inside);
      for (const tint of [light.base, light.sun]) {
        expect(Number.isInteger(tint) && tint >= 0 && tint <= 0xffffff).toBe(true);
      }
      for (const colour of light.sky) expect(colour).toMatch(/^#[0-9a-f]{6}$/);
      for (const share of [light.sunAlpha, light.glow, light.shadow]) {
        expect(share).toBeGreaterThanOrEqual(0);
        expect(share).toBeLessThanOrEqual(1);
      }
    }
  });

  it.each([false, true])("never jumps from one minute to the next, inside %s", (inside) => {
    for (const minute of day) {
      const [now, next] = [lightAt(minute, inside), lightAt(minute + 1, inside)].map(parts);
      now.forEach((part, i) => expect(Math.abs(next[i] - part)).toBeLessThanOrEqual(4));
    }
  });

  it("holds night from 21:00 to 5:30, with no sun and the windows full", () => {
    const night = lightAt(at(21));
    expect(night).toMatchObject({ sunAlpha: 0, glow: 1 });
    for (const minute of [at(23, 59), at(0), at(3), at(5, 30)]) expect(lightAt(minute)).toEqual(night);
    expect(lightAt(at(5, 31))).not.toEqual(night);
    expect(lightAt(at(20, 59))).not.toEqual(night);
  });

  it("holds a clear day from 9:30 to 15:00, with the least glow", () => {
    expect(lightAt(at(9, 30))).toEqual(lightAt(at(15)));
    expect(lightAt(at(12))).toEqual(lightAt(at(15)));
    expect(Math.min(...day.map((minute) => lightAt(minute).glow))).toBe(lightAt(at(12)).glow);
  });

  it("counts the minute of any day", () => {
    expect(lightAt(at(24 + 12))).toEqual(lightAt(at(12)));
  });

  it("lights the shop by its lamps after dark, brighter than the street", () => {
    for (const minute of [at(19, 30), at(22), at(3)]) {
      expect(brightness(lightAt(minute, true))).toBeGreaterThan(brightness(lightAt(minute)));
    }
  });
});
