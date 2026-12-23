import { expect, it } from "vitest";
import { shop, street } from "../content/scenes";
import { mushrooms } from "../kitchen/lot.fake";
import { Shopkeeper } from "./shopkeeper";

it("starts still at the scene's spawn, with empty hands", () => {
  const { actor, hands, site } = new Shopkeeper(street);
  expect(actor).toEqual({ position: { x: 8.5, y: 10.5 }, route: [] });
  expect([hands, site]).toEqual([null, null]);
});

it("walks three tiles a second and can use what it stops at", () => {
  const shopkeeper = new Shopkeeper(street);
  expect(shopkeeper.walkTo({ x: 8, y: 7 })).toBe(true);
  shopkeeper.step(0.5);
  expect(shopkeeper.actor.position.y).toBeCloseTo(9);
  expect(shopkeeper.site).toBeNull();
  shopkeeper.step(0.5);
  expect(shopkeeper.actor.position).toEqual({ x: 8.5, y: 7.5 });
  expect(shopkeeper.site?.id).toBe("entry");
});

it("keeps walking where it was going when there is no way to a new place", () => {
  const shopkeeper = new Shopkeeper(street);
  shopkeeper.walkTo({ x: 8, y: 7 });
  const { actor } = shopkeeper;
  expect(shopkeeper.walkTo({ x: 6, y: 4 })).toBe(false);
  expect(shopkeeper.actor).toBe(actor);
});

it("carries food through a door, and leaves its route behind", () => {
  const shopkeeper = new Shopkeeper(street);
  shopkeeper.hands = mushrooms(200);
  shopkeeper.walkTo({ x: 2, y: 10 });
  shopkeeper.enter(shop, shop.spawn);
  expect(shopkeeper.actor).toEqual({ position: { x: 2.5, y: 6.5 }, route: [] });
  expect([shopkeeper.scene.id, shopkeeper.hands]).toEqual(["shop", mushrooms(200)]);
});
