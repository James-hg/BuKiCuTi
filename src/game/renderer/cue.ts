import { Container, Graphics } from "pixi.js";
import type { Point } from "../types";
import { PAPER } from "./ink";

const TERRACOTTA = 0xad4836;
/** Half the cross's reach each way, in px at zoom 1. About 14 px wide drawn. */
const ARM = 4.5;
/** Contour widths: a paper halo keeps the stroke readable on any ground. */
const HALO = 5;
const STROKE = 2.5;
/** Frame times summing this close to the end count as the end. */
const TOLERANCE = 1e-9;

/** Seconds a rejected tap stays marked. */
export const CUE_SECONDS = 0.45;

export type RejectCue = Readonly<{
  /** Hidden until the first `show`. */
  art: Container;
  /** Marks `at`, in projected px, at a constant size on screen. */
  show(at: Point, zoom: number): void;
  /** Fades the mark out, and hides it after CUE_SECONDS. */
  tick(seconds: number): void;
}>;

/** A small cross for "you cannot go there": one piece of art, reused. */
export function createRejectCue(): RejectCue {
  const art = new Graphics({ label: "reject-cue", visible: false });
  for (const [width, color] of [[HALO, PAPER], [STROKE, TERRACOTTA]]) {
    art.moveTo(-ARM, -ARM)
      .lineTo(ARM, ARM)
      .moveTo(ARM, -ARM)
      .lineTo(-ARM, ARM)
      .stroke({ width, color, cap: "round" });
  }
  let remaining = 0;

  return {
    art,
    show(at, zoom) {
      remaining = CUE_SECONDS;
      art.position.set(at.x, at.y);
      art.scale.set(1 / zoom);
      art.alpha = 1;
      art.visible = true;
    },
    tick(seconds) {
      if (!art.visible || !Number.isFinite(seconds) || seconds <= 0) return;
      remaining -= seconds;
      if (remaining <= TOLERANCE) art.visible = false;
      else art.alpha = remaining / CUE_SECONDS;
    },
  };
}
