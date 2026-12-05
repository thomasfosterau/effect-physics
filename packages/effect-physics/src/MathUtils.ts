/** Scalar helpers, as three.js's `MathUtils`. Angles are radians unless a name says otherwise. */

/** Multiply degrees by this to get radians. */
export const DEG2RAD = Math.PI / 180;

/** Multiply radians by this to get degrees. */
export const RAD2DEG = 180 / Math.PI;

/** `value` limited to `[min, max]`. */
export const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value));

/** `n` modulo `m`, always in `[0, m)` for positive `m`. */
export const euclideanModulo = (n: number, m: number): number => ((n % m) + m) % m;

/** The point a fraction `t` of the way from `x` to `y`. */
export const lerp = (x: number, y: number, t: number): number => (1 - t) * x + t * y;

/** The fraction of the way `value` is from `x` to `y`, or 0 when `x` equals `y`. */
export const inverseLerp = (x: number, y: number, value: number): number =>
  x === y ? 0 : (value - x) / (y - x);

/** Frame-rate independent smoothing of `x` towards `y`, at rate `lambda`, over `dt` seconds. */
export const damp = (x: number, y: number, lambda: number, dt: number): number =>
  lerp(x, y, 1 - Math.exp(-lambda * dt));

/** `x` mapped linearly from `[a1, a2]` to `[b1, b2]`. */
export const mapLinear = (x: number, a1: number, a2: number, b1: number, b2: number): number =>
  b1 + ((x - a1) * (b2 - b1)) / (a2 - a1);

/** 0 at `min`, 1 at `max`, smooth (cubic) in between. */
export const smoothstep = (x: number, min: number, max: number): number => {
  if (x <= min) return 0;
  if (x >= max) return 1;
  const t = (x - min) / (max - min);
  return t * t * (3 - 2 * t);
};

/** As `smoothstep`, with zero first and second derivatives at the ends (quintic). */
export const smootherstep = (x: number, min: number, max: number): number => {
  if (x <= min) return 0;
  if (x >= max) return 1;
  const t = (x - min) / (max - min);
  return t * t * t * (t * (t * 6 - 15) + 10);
};

/** Degrees to radians. */
export const degToRad = (degrees: number): number => degrees * DEG2RAD;

/** Radians to degrees. */
export const radToDeg = (radians: number): number => radians * RAD2DEG;

/** Whether a positive integer is a power of two. */
export const isPowerOfTwo = (value: number): boolean =>
  value > 0 && Number.isInteger(value) && (value & (value - 1)) === 0;

/** The smallest power of two at or above `value` (1 for anything up to 1). */
export const ceilPowerOfTwo = (value: number): number =>
  Math.pow(2, Math.max(0, Math.ceil(Math.log2(value))));

/** The largest power of two at or below `value` (1 for anything up to 1). */
export const floorPowerOfTwo = (value: number): number =>
  Math.pow(2, Math.max(0, Math.floor(Math.log2(value))));

/** The shortest signed angle from `from` to `to`, in `(-π, π]`. */
export const deltaAngle = (from: number, to: number): number => {
  const d = euclideanModulo(to - from, 2 * Math.PI);
  return d > Math.PI ? d - 2 * Math.PI : d;
};
