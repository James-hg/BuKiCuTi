type Point = Readonly<{ x: number; y: number }>;

/** CSS px the pointer may travel from its press and still count as a tap. */
const DRAG_THRESHOLD_PX = 5;
/** CSS px in one wheel line (`WheelEvent.DOM_DELTA_LINE`). */
const LINE_PX = 16;
/** Zoom exponent per wheel px: a 100 px notch zooms about 16%. */
const ZOOM_PER_PX = 0.0015;
/**
 * Exponent per px when `ctrlKey` is set, as for a trackpad pinch: its deltas
 * add up to -100 × ln(finger spread), so this zooms by the spread itself.
 */
const PINCH_PER_PX = 0.01;
/** Ctrl + mouse wheel sets `ctrlKey` too, so one event zooms at most a notch. */
const MAX_PINCH_STEP = 100 * ZOOM_PER_PX;
/** Far beyond a real wheel step. Only keeps the zoom factor finite and positive. */
const MAX_WHEEL_PX = 10_000;

type Gesture = {
  pointerId: number;
  /** Client coordinates, so a canvas that moves mid-gesture cannot fake a drag. */
  start: Point;
  last: Point;
  dragging: boolean;
};

/**
 * Turns pointer and wheel events on `canvas` into taps, pans and zooms. Points
 * are CSS px from the canvas's top-left corner and pan deltas are CSS px,
 * whatever the backing resolution. Returns an idempotent disposer.
 */
export function bindInput(
  canvas: HTMLCanvasElement,
  onTap: (px: Point) => void,
  onPan: (delta: Point) => void,
  onZoom: (px: Point, factor: number) => void,
): () => void {
  let gesture: Gesture | null = null;
  const listeners = new AbortController();
  const { signal } = listeners;

  const toCanvas = (event: MouseEvent, rect: DOMRect): Point => ({
    x: event.clientX - rect.left,
    y: event.clientY - rect.top,
  });

  const endGesture = () => {
    if (!gesture) return;
    const { pointerId } = gesture;
    gesture = null;
    if (canvas.hasPointerCapture(pointerId)) {
      canvas.releasePointerCapture(pointerId);
    }
  };

  /** Moves the gesture to the event's position and returns the pan that makes. */
  const track = (active: Gesture, event: PointerEvent): Point | null => {
    const at = { x: event.clientX, y: event.clientY };
    active.dragging ||=
      Math.hypot(at.x - active.start.x, at.y - active.start.y) >
      DRAG_THRESHOLD_PX;
    if (!active.dragging) return null;
    // `last` stays at the press until now, so the first pan covers it all.
    const delta = { x: at.x - active.last.x, y: at.y - active.last.y };
    active.last = at;
    return delta.x === 0 && delta.y === 0 ? null : delta;
  };

  const onPointerDown = (event: PointerEvent) => {
    if (!event.isPrimary || event.button !== 0) return;
    // A second press by the tracked pointer means its release never arrived.
    if (gesture && gesture.pointerId !== event.pointerId) return;
    canvas.setPointerCapture(event.pointerId);
    const at = { x: event.clientX, y: event.clientY };
    gesture = {
      pointerId: event.pointerId,
      start: at,
      last: at,
      dragging: false,
    };
  };

  const onPointerMove = (event: PointerEvent) => {
    if (gesture?.pointerId !== event.pointerId) return;
    // With another button held, releasing the left one only reports a move.
    if ((event.buttons & 1) === 0) return endGesture();
    const delta = track(gesture, event);
    if (delta) onPan(delta);
  };

  const onPointerUp = (event: PointerEvent) => {
    if (gesture?.pointerId !== event.pointerId) return;
    const released = gesture;
    const delta = track(released, event);
    const rect = canvas.getBoundingClientRect();
    const point = toCanvas(event, rect);
    const inside =
      point.x >= 0 &&
      point.y >= 0 &&
      point.x < rect.width &&
      point.y < rect.height;
    // Reset before calling out, so a callback sees no half-finished gesture.
    endGesture();
    if (delta) onPan(delta);
    else if (!released.dragging && inside) onTap(point);
  };

  const onPointerAbort = (event: PointerEvent) => {
    if (gesture?.pointerId === event.pointerId) endGesture();
  };

  const onWheel = (event: WheelEvent) => {
    event.preventDefault();
    const rect = canvas.getBoundingClientRect();
    // Read deltaMode before deltaY: Firefox picks deltaY's unit by that order.
    const unit =
      event.deltaMode === 1
        ? LINE_PX
        : event.deltaMode === 2
          ? rect.height
          : 1;
    const deltaPx = Math.max(
      -MAX_WHEEL_PX,
      Math.min(MAX_WHEEL_PX, event.deltaY * unit),
    );
    if (!deltaPx) return;
    const exponent = event.ctrlKey
      ? Math.max(
          -MAX_PINCH_STEP,
          Math.min(MAX_PINCH_STEP, -deltaPx * PINCH_PER_PX),
        )
      : -deltaPx * ZOOM_PER_PX;
    onZoom(toCanvas(event, rect), Math.exp(exponent));
  };

  canvas.addEventListener("pointerdown", onPointerDown, { signal });
  canvas.addEventListener("pointermove", onPointerMove, { signal });
  canvas.addEventListener("pointerup", onPointerUp, { signal });
  canvas.addEventListener("pointercancel", onPointerAbort, { signal });
  canvas.addEventListener("lostpointercapture", onPointerAbort, { signal });
  canvas.addEventListener("wheel", onWheel, { signal, passive: false });

  return () => {
    listeners.abort();
    endGesture();
  };
}
