import { Graphics } from "pixi.js";
import { box, BRASS, CEDAR, INK, inked, PAPER, raised, STONE, stroke, TEAL, wash } from "./ink";

const HULL = 0xf1e8d2;

/** A cedar standing at a world point, drawn upward from its foot. */
export function drawCedar(x: number, y: number, height: number): Graphics {
  const g = new Graphics();
  const foot = raised(x, y);
  g.ellipse(foot.x + 8, foot.y + 2, 24, 9).fill({ color: INK, alpha: 0.25 });
  inked(g, [
    { x: foot.x - 6, y: foot.y },
    { x: foot.x + 6, y: foot.y },
    { x: foot.x + 3, y: foot.y - height * 0.45 },
    { x: foot.x - 3, y: foot.y - height * 0.45 },
  ], 0x7a4a31);

  const greens = [0x3d6645, 0x4a7650, 0x57845a, 0x689161];
  greens.forEach((color, tier) => {
    const base = foot.y - height * (0.2 + tier * 0.18);
    const half = height * (0.27 - tier * 0.045);
    const tip = base - height * (tier === greens.length - 1 ? 0.26 : 0.3);
    // Ragged boughs along the lower edge.
    const hem = [1, 0.66, 0.34, 0, -0.34, -0.66, -1].map((t, i) => ({
      x: foot.x + half * t,
      y: base + (i % 2 ? -height * 0.045 : height * 0.02),
    }));
    inked(g, [{ x: foot.x, y: tip }, ...hem], color);
    stroke(g, { x: foot.x, y: tip + 8 }, { x: foot.x - half * 0.45, y: base - 6 }, { width: 1, color: PAPER, alpha: 0.3 });
  });
  return g;
}

/** A small jade-striped ferry moored on the water cells. */
export function drawFerry(): Graphics {
  const g = new Graphics();
  const plan = [
    [10.3, 0.45],
    [12.6, 0.45],
    [13.25, 0.95],
    [12.6, 1.5],
    [10.3, 1.5],
  ] as const;
  wash(g, plan.map(([x, y]) => raised(x + 0.1, y + 0.18)), INK, 0.25); // reflection
  // Only the hull sides that face the camera: the bow quarter and the south side.
  for (const i of [2, 3]) {
    const [x, y] = plan[i];
    const [nx, ny] = plan[i + 1];
    inked(g, [raised(x, y), raised(nx, ny), raised(nx, ny, 16), raised(x, y, 16)], HULL);
    stroke(g, raised(x, y, 6), raised(nx, ny, 6), { width: 3, color: TEAL });
  }
  inked(g, plan.map(([x, y]) => raised(x, y, 16)), STONE);
  box(g, [10.6, 0.65, 12.4, 1.3], [16, 38], { south: HULL, east: 0xd5cbb4, lid: PAPER });
  for (let at = 10.75; at < 12.3; at += 0.3) {
    wash(g, [raised(at, 1.3, 23), raised(at + 0.17, 1.3, 23), raised(at + 0.17, 1.3, 32), raised(at, 1.3, 32)], 0x3f5f5c);
  }
  box(g, [11.1, 0.75, 11.8, 1.15], [38, 54], { south: HULL, east: 0xd5cbb4, lid: TEAL });
  box(g, [12.05, 0.85, 12.25, 1.05], [38, 58], { south: TEAL, east: 0x26665f, lid: INK });
  return g;
}

/** A cedar-plank dock with mooring posts and a harbour lamp. */
export function drawPier(): Graphics {
  const g = new Graphics();
  box(g, [13.7, 0.35, 14.9, 2], [2, 10], { south: 0x8c5f3b, east: 0x734c30, lid: CEDAR });
  for (let at = 0.6; at < 2; at += 0.25) {
    stroke(g, raised(13.7, at, 10), raised(14.9, at, 10), { width: 1, alpha: 0.45 });
  }
  for (const [x, y] of [[14.8, 0.45], [13.8, 1.25], [14.8, 1.25]] as const) {
    box(g, [x - 0.07, y - 0.07, x + 0.07, y + 0.07], [0, 28], { south: 0x8c5f3b, east: 0x734c30, lid: CEDAR });
  }
  const base = raised(13.9, 0.55, 10);
  const top = { x: base.x, y: base.y - 62 };
  stroke(g, base, top, { width: 6 });
  stroke(g, base, top, { width: 3, color: TEAL });
  g.circle(top.x, top.y - 5, 7).fill({ color: BRASS }).stroke({ width: 1.5, color: INK });
  g.poly([top.x - 10, top.y - 9, top.x + 10, top.y - 9, top.x, top.y - 17]).fill({ color: TEAL }).stroke({ width: 1.5, color: INK });
  return g;
}
