/** The light of the day, as tints for the painted layers. No Pixi here. */

export type Light = Readonly<{
  /** Tint of the base layer. */
  base: number;
  /** Tint of the sun layer. */
  sun: number;
  /** 0 at night. */
  sunAlpha: number;
  /** Windows and lamps. */
  glow: number;
  shadow: number;
  /** The backdrop, middle to edge. */
  sky: readonly [string, string, string];
}>;

/** The street under the sky, or the shop with its roof off and lamps on. */
type Look = Readonly<{ outside: Light; inside: Omit<Light, "sky"> }>;

/** The painted light: the daylight base tinted as tools/art rendered it for. */
const GOLDEN_HOUR: Light = {
  base: 0x9ea8bd,
  sun: 0xffffff,
  sunAlpha: 1,
  glow: 0.3,
  shadow: 0.75,
  sky: ["#f2d4a6", "#d8b88f", "#a58b6e"],
};

const SUNRISE: Look = {
  outside: {
    base: 0x9aa2c4, sun: 0xffc4c8, sunAlpha: 0.55, glow: 0.5, shadow: 0.5,
    sky: ["#f3d0c8", "#c9a9b4", "#7f7690"],
  },
  inside: { base: 0xaaa4b8, sun: 0xffd0c4, sunAlpha: 0.6, glow: 0.55, shadow: 0.6 },
};

const DAY: Look = {
  outside: {
    base: 0xd6dce4, sun: 0xfff8ee, sunAlpha: 0.62, glow: 0.05, shadow: 0.7,
    sky: ["#dfeaec", "#b7cdd3", "#7f9ba6"],
  },
  inside: { base: 0xd4d6da, sun: 0xfff6e8, sunAlpha: 0.6, glow: 0.12, shadow: 0.7 },
};

const GOLDEN: Look = { outside: GOLDEN_HOUR, inside: GOLDEN_HOUR };

const SUNSET: Look = {
  outside: {
    base: 0x8a7894, sun: 0xff8a60, sunAlpha: 0.6, glow: 0.7, shadow: 0.55,
    sky: ["#e8906a", "#a9606a", "#4e3a58"],
  },
  inside: { base: 0x9e8a92, sun: 0xffa878, sunAlpha: 0.65, glow: 0.7, shadow: 0.65 },
};

const NIGHT: Look = {
  outside: {
    base: 0x46568a, sun: 0x8090c0, sunAlpha: 0, glow: 1, shadow: 0.35,
    sky: ["#2b3a57", "#1b2740", "#0c1222"],
  },
  // Lamplight: warm, and the painted sun patches kept faint as pools of it.
  inside: { base: 0x948494, sun: 0xffb870, sunAlpha: 0.3, glow: 0.85, shadow: 0.55 },
};

/** In order through the day. Night holds from 21:00 round to 5:30. */
const TIMES: readonly (readonly [number, Look])[] = [
  [5 * 60 + 30, NIGHT],
  [7 * 60, SUNRISE],
  [9 * 60 + 30, DAY],
  [15 * 60, DAY],
  [17 * 60 + 30, GOLDEN],
  [19 * 60 + 30, SUNSET],
  [21 * 60, NIGHT],
];

const MINUTES_PER_DAY = 24 * 60;

/**
 * The light at this minute of the day, mixed from the two nearest times. Out of
 * doors, or in the shop if `inside`: the same, with its lamps.
 */
export function lightAt(minuteOfDay: number, inside = false): Light {
  const minute = ((minuteOfDay % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const next = TIMES.findIndex(([at]) => at > minute);
  // Before the first time or past the last, it is night on both sides.
  const [[from, a], [to, b]] = next > 0 ? [TIMES[next - 1], TIMES[next]] : [[0, NIGHT], [1, NIGHT]];
  const share = next > 0 ? (minute - from) / (to - from) : 0;
  const sky = mixSky(a.outside.sky, b.outside.sky, share);
  const [one, two] = inside ? [a.inside, b.inside] : [a.outside, b.outside];
  const number = (x: number, y: number) => x + (y - x) * share;
  return {
    base: mixColour(one.base, two.base, share),
    sun: mixColour(one.sun, two.sun, share),
    sunAlpha: number(one.sunAlpha, two.sunAlpha),
    glow: number(one.glow, two.glow),
    shadow: number(one.shadow, two.shadow),
    sky,
  };
}

/** Two colours mixed channel by channel, `share` of the way from the first. */
function mixColour(a: number, b: number, share: number): number {
  return [16, 8, 0].reduce((mixed, shift) => {
    const [x, y] = [(a >> shift) & 0xff, (b >> shift) & 0xff];
    return mixed | (Math.round(x + (y - x) * share) << shift);
  }, 0);
}

function mixSky(a: Light["sky"], b: Light["sky"], share: number): Light["sky"] {
  const [middle, between, edge] = a.map((colour, i) => {
    const mixed = mixColour(Number.parseInt(colour.slice(1), 16), Number.parseInt(b[i].slice(1), 16), share);
    return `#${mixed.toString(16).padStart(6, "0")}`;
  });
  return [middle, between, edge];
}
