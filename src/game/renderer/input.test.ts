import { describe, expect, it, vi } from "vitest";
import { bindInput } from "./input";

/**
 * Just what `bindInput` touches. The canvas sits at (40,20), is 800×300 CSS px
 * and has a 2× backing store, as on a high-DPI display.
 */
class CanvasDouble extends EventTarget {
  width = 1600;
  height = 600;
  readonly captured = new Set<number>();
  getBoundingClientRect() {
    return { left: 40, top: 20, width: 800, height: 300 };
  }
  setPointerCapture(pointerId: number) {
    this.captured.add(pointerId);
  }
  hasPointerCapture(pointerId: number) {
    return this.captured.has(pointerId);
  }
  releasePointerCapture(pointerId: number) {
    this.captured.delete(pointerId);
  }
}

function send(canvas: CanvasDouble, type: string, fields: object) {
  const event = Object.assign(new Event(type, { cancelable: true }), fields);
  canvas.dispatchEvent(event);
  return event;
}

function setup() {
  const canvas = new CanvasDouble();
  const onTap = vi.fn();
  const onPan = vi.fn();
  const onZoom = vi.fn();
  const bind = () =>
    bindInput(
      canvas as unknown as HTMLCanvasElement,
      onTap,
      onPan,
      onZoom,
    );
  const add = vi.spyOn(canvas, "addEventListener");
  const dispose = bind();

  /** A primary left-button event at client (x,y) unless overridden. */
  const pointer = (
    type: string,
    x: number,
    y: number,
    fields: object = {},
  ) =>
    send(canvas, type, {
      pointerId: 1,
      isPrimary: true,
      button: 0,
      buttons: type === "pointerup" ? 0 : 1,
      clientX: x,
      clientY: y,
      ...fields,
    });
  const down = (x: number, y: number, fields?: object) =>
    pointer("pointerdown", x, y, fields);
  const move = (x: number, y: number, fields?: object) =>
    pointer("pointermove", x, y, fields);
  const up = (x: number, y: number, fields?: object) =>
    pointer("pointerup", x, y, fields);
  const wheel = (deltaY: number, deltaMode = 0, fields: object = {}) =>
    send(canvas, "wheel", {
      deltaY,
      deltaMode,
      clientX: 70,
      clientY: 65,
      ...fields,
    });
  const pans = () => onPan.mock.calls.map(([delta]) => delta);
  const factor = () => onZoom.mock.lastCall?.[1] as number;

  return {
    canvas,
    onTap,
    onPan,
    onZoom,
    add,
    bind,
    dispose,
    pointer,
    down,
    move,
    up,
    wheel,
    pans,
    factor,
  };
}

describe("tap", () => {
  it("reports CSS px from the canvas origin, not backing px", () => {
    const { down, up, onTap, onPan } = setup();
    down(70, 65);
    up(70, 65);
    expect(onTap.mock.calls).toEqual([[{ x: 30, y: 45 }]]);
    expect(onPan).not.toHaveBeenCalled();
  });

  it("still taps after travelling exactly 5 px", () => {
    const { down, move, up, onTap, onPan } = setup();
    down(100, 100);
    move(103, 104);
    up(103, 104);
    expect(onTap.mock.calls).toEqual([[{ x: 63, y: 84 }]]);
    expect(onPan).not.toHaveBeenCalled();
  });

  it("captures the pointer while pressed", () => {
    const { canvas, down, up } = setup();
    down(100, 100);
    expect([...canvas.captured]).toEqual([1]);
    up(100, 100);
    expect(canvas.captured.size).toBe(0);
  });

  it("does not tap when released outside the canvas", () => {
    const { down, up, onTap } = setup();
    down(838, 100);
    up(840, 100); // 2 px of travel, but past the right edge
    down(100, 22);
    up(100, 19);
    expect(onTap).not.toHaveBeenCalled();
  });
});

describe("drag", () => {
  it("starts at 6 px and never taps", () => {
    const { down, move, up, onTap, pans } = setup();
    down(100, 100);
    move(106, 100);
    up(106, 100);
    expect(pans()).toEqual([{ x: 6, y: 0 }]);
    expect(onTap).not.toHaveBeenCalled();
  });

  it("emits the initial displacement once, then increments", () => {
    const { down, move, up, pans } = setup();
    down(100, 100);
    move(103, 100);
    expect(pans()).toEqual([]);
    move(108, 100);
    move(111, 104);
    move(111, 104);
    up(112, 104);
    expect(pans()).toEqual([
      { x: 8, y: 0 },
      { x: 3, y: 4 },
      { x: 1, y: 0 },
    ]);
  });

  it("stays a drag after returning to where it started", () => {
    const { down, move, up, onTap, pans } = setup();
    down(100, 100);
    move(130, 100);
    move(100, 100);
    up(100, 100);
    expect(pans()).toEqual([
      { x: 30, y: 0 },
      { x: -30, y: 0 },
    ]);
    expect(onTap).not.toHaveBeenCalled();
  });

  it("pans, and does not tap, when only the release shows the movement", () => {
    const { down, up, onTap, pans } = setup();
    down(100, 100);
    up(120, 100);
    expect(pans()).toEqual([{ x: 20, y: 0 }]);
    expect(onTap).not.toHaveBeenCalled();
  });

  it("keeps panning outside the canvas and does not tap on release", () => {
    const { canvas, down, move, up, onTap, pans } = setup();
    down(830, 100);
    move(900, 100);
    up(900, 100);
    expect(pans()).toEqual([{ x: 70, y: 0 }]);
    expect(onTap).not.toHaveBeenCalled();
    expect(canvas.captured.size).toBe(0);
  });
});

describe("pointer ownership", () => {
  it("ignores other buttons and non-primary pointers", () => {
    const { canvas, down, move, up, onTap, onPan } = setup();
    for (const fields of [{ button: 2, buttons: 2 }, { isPrimary: false }]) {
      down(100, 100, fields);
      expect(canvas.captured.size).toBe(0);
      move(150, 100, fields);
      up(150, 100, fields);
    }
    expect(onTap).not.toHaveBeenCalled();
    expect(onPan).not.toHaveBeenCalled();
  });

  it("is undisturbed by an unrelated pointer mid-gesture", () => {
    const { canvas, pointer, down, move, up, onTap, onPan } = setup();
    const other = { pointerId: 2 };
    down(100, 100);
    down(300, 200, other);
    move(400, 200, other);
    up(400, 200, other);
    pointer("pointercancel", 400, 200, other);
    pointer("lostpointercapture", 400, 200, other);
    expect([...canvas.captured]).toEqual([1]);
    expect(onPan).not.toHaveBeenCalled();
    move(100, 100);
    up(100, 100);
    expect(onTap.mock.calls).toEqual([[{ x: 60, y: 80 }]]);
  });

  it.each(["pointercancel", "lostpointercapture"])(
    "drops the gesture on %s and accepts the next one",
    (type) => {
      const { canvas, pointer, down, move, up, onTap, onPan } = setup();
      down(100, 100);
      pointer(type, 100, 100);
      expect(canvas.captured.size).toBe(0);
      move(150, 100);
      up(150, 100);
      expect(onTap).not.toHaveBeenCalled();
      expect(onPan).not.toHaveBeenCalled();
      down(100, 100);
      up(100, 100);
      expect(onTap).toHaveBeenCalledTimes(1);
    },
  );

  it("ends the gesture when a move shows the left button is up", () => {
    const { canvas, down, move, up, onTap, onPan } = setup();
    down(100, 100);
    move(150, 100, { buttons: 2 });
    expect(canvas.captured.size).toBe(0);
    move(200, 100, { buttons: 2 });
    up(200, 100, { button: 2 });
    expect(onTap).not.toHaveBeenCalled();
    expect(onPan).not.toHaveBeenCalled();
  });

  it("restarts when the same pointer presses again without a release", () => {
    const { down, up, onTap, onPan } = setup();
    down(100, 100);
    down(300, 200);
    up(300, 200);
    expect(onTap.mock.calls).toEqual([[{ x: 260, y: 180 }]]);
    expect(onPan).not.toHaveBeenCalled();
  });
});

describe("wheel", () => {
  it("zooms in on wheel up and out on wheel down, at the cursor", () => {
    const { wheel, onZoom, factor } = setup();
    wheel(-100);
    expect(onZoom.mock.lastCall?.[0]).toEqual({ x: 30, y: 45 });
    expect(factor()).toBeGreaterThan(1);
    wheel(100);
    expect(factor()).toBeLessThan(1);
    expect(factor()).toBeGreaterThan(0);
  });

  it("treats a line as 16 px and a page as the canvas CSS height", () => {
    const { wheel, factor } = setup();
    const factorOf = (deltaY: number, deltaMode: number) => {
      wheel(deltaY, deltaMode);
      return factor();
    };
    expect(factorOf(-3, 1)).toBe(factorOf(-48, 0));
    expect(factorOf(1, 2)).toBe(factorOf(300, 0));
  });

  it("stays finite and positive for extreme deltas", () => {
    const { wheel, factor } = setup();
    for (const deltaY of [-Infinity, -1e12, 1e12, Infinity]) {
      wheel(deltaY);
      expect(Number.isFinite(factor())).toBe(true);
      expect(factor()).toBeGreaterThan(0);
    }
  });

  it("does not zoom for zero or unreadable deltas", () => {
    const { wheel, onZoom } = setup();
    wheel(0);
    wheel(-0);
    wheel(NaN);
    expect(onZoom).not.toHaveBeenCalled();
  });

  it("stops the page from scrolling, even without vertical movement", () => {
    const { wheel, add } = setup();
    expect(wheel(100).defaultPrevented).toBe(true);
    expect(wheel(0).defaultPrevented).toBe(true);
    expect(add).toHaveBeenCalledWith(
      "wheel",
      expect.any(Function),
      expect.objectContaining({ passive: false }),
    );
  });
});

/** Browsers report a trackpad pinch as a wheel event with `ctrlKey` set. */
describe("pinch", () => {
  const ctrl = { ctrlKey: true };

  it.each([2, 0.5])("zooms by the finger spread of %f×", (scale) => {
    const { wheel, onZoom } = setup();
    // Chrome splits a pinch into events whose deltas add up to -100 ln(scale).
    for (let i = 0; i < 17; i++) wheel((-100 * Math.log(scale)) / 17, 0, ctrl);
    const zoomed = onZoom.mock.calls.reduce((total, [, f]) => total * f, 1);
    expect(zoomed).toBeCloseTo(scale, 9);
  });

  it("caps a step at one wheel notch, so Ctrl + wheel does not jump", () => {
    const { wheel, factor } = setup();
    const factorOf = (deltaY: number, deltaMode: number, fields?: object) => {
      wheel(deltaY, deltaMode, fields);
      return factor();
    };
    for (const notch of [-100, 100]) {
      expect(factorOf(notch, 0, ctrl)).toBe(factorOf(notch, 0));
    }
    // Firefox reports a notch as 3 lines. It is held to the same cap.
    expect(factorOf(-3, 1, ctrl)).toBe(factorOf(-100, 0));
  });

  it("leaves a plain wheel as it was and stops the page zooming", () => {
    const { wheel, factor } = setup();
    wheel(-4);
    expect(factor()).toBeCloseTo(Math.exp(4 * 0.0015), 12);
    expect(wheel(-4, 0, ctrl).defaultPrevented).toBe(true);
  });
});

describe("dispose", () => {
  it("releases the active capture and removes every handler", () => {
    const t = setup();
    t.down(100, 100);
    t.dispose();
    expect(t.canvas.captured.size).toBe(0);
    t.dispose();

    t.move(150, 100);
    t.up(150, 100);
    t.down(100, 100);
    t.up(100, 100);
    expect(t.wheel(100).defaultPrevented).toBe(false);
    expect(t.canvas.captured.size).toBe(0);
    expect(t.onTap).not.toHaveBeenCalled();
    expect(t.onPan).not.toHaveBeenCalled();
    expect(t.onZoom).not.toHaveBeenCalled();
  });

  it("can be bound again without doubling events", () => {
    const t = setup();
    t.down(100, 100);
    t.dispose();
    const dispose = t.bind();

    t.up(100, 100); // the old press is forgotten
    expect(t.onTap).not.toHaveBeenCalled();
    t.down(100, 100);
    t.up(100, 100);
    t.wheel(100);
    expect(t.onTap).toHaveBeenCalledTimes(1);
    expect(t.onZoom).toHaveBeenCalledTimes(1);

    t.dispose(); // a stale disposer leaves the new binding alone
    t.wheel(100);
    expect(t.onZoom).toHaveBeenCalledTimes(2);
    dispose();
  });
});
