import { expect, it } from "vitest";
import { Fridge } from "./fridge";
import { Kitchen } from "./kitchen";
import { mushrooms } from "./lot.fake";
import { Storage } from "./storage";

const pass = (what: { passMinute(now: number): void }, minutes: number) => {
  for (let i = 1; i <= minutes; i++) what.passMinute(i);
};
const newFridge = () => new Fridge("Fridge 01", [new Storage("top", "Top shelf", 3000)], 3);

it("starts at its target and stays there", () => {
  const fridge = newFridge();
  pass(fridge, 5000);
  expect(fridge.actualC).toBe(3);
});

it("moves a tenth of a degree a minute towards a new target, and stops on it", () => {
  const fridge = newFridge();
  fridge.targetC = 5;
  pass(fridge, 7);
  expect(fridge.actualC).toBe(3.7);
  pass(fridge, 13);
  expect(fridge.actualC).toBe(5);
  fridge.targetC = 1;
  pass(fridge, 400);
  expect(fridge.actualC).toBe(1);
});

it("warms to the room with its door open, whatever the target, and recovers after", () => {
  const fridge = newFridge();
  fridge.doorOpen = true;
  pass(fridge, 20);
  expect(fridge.actualC).toBe(5);
  pass(fridge, 1000);
  expect(fridge.actualC).toBe(20);
  fridge.doorOpen = false;
  pass(fridge, 170);
  expect(fridge.actualC).toBe(3);
});

it("wears food by how warm it really is, not by its target", () => {
  const fridge = newFridge();
  const [shelf] = fridge.shelves;
  shelf.add(mushrooms(500));
  pass(fridge, 100);
  expect(shelf.contents[0].wear).toBe(100);
  fridge.doorOpen = true;
  // 20 minutes to 5 degrees at 1 each, then 10 above it at 3 each.
  pass(fridge, 30);
  expect(shelf.contents[0].wear).toBe(150);
});

it("wears a delivery at room temperature, and leaves the bin alone", () => {
  const kitchen = new Kitchen(newFridge(), new Storage("crate", "Delivery crate"), new Storage("bin", "Bin"));
  kitchen.fridge.shelves[0].add(mushrooms(100));
  kitchen.crate.add(mushrooms(100));
  kitchen.bin.add(mushrooms(100));
  pass(kitchen, 10);
  const wear = [kitchen.fridge.shelves[0], kitchen.crate, kitchen.bin].map(({ contents }) => contents[0].wear);
  expect(wear).toEqual([10, 100, 0]);
});
