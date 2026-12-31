/** Scalar helpers, as three.js's `MathUtils`. Angles are radians unless a name says otherwise. */

/** Multiply degrees by this to get radians. */
export const DEG2RAD = Math.PI / 180;

/** Multiply radians by this to get degrees. */
export const RAD2DEG = 180 / Math.PI;

/** `value` limited to `[min, max]`. */
export const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value));

/** `n` modulo `m`, always in `[0, m)` for positive `m`. */
export const euclideanModulo = (count: number, size: number): number =>
  ((count % size) + size) % size;

/** The point a fraction `time` of the way from `xCoord` to `yCoord`. */
export const lerp = (xCoord: number, yCoord: number, time: number): number =>
  (1 - time) * xCoord + time * yCoord;

/** The fraction of the way `value` is from `xCoord` to `yCoord`, or 0 when `xCoord` equals `yCoord`. */
export const inverseLerp = (xCoord: number, yCoord: number, value: number): number =>
  xCoord === yCoord ? 0 : (value - xCoord) / (yCoord - xCoord);

/** Frame-rate independent smoothing of `xCoord` towards `yCoord`, at rate `lambda`, over `dt` seconds. */
export const damp = (xCoord: number, yCoord: number, lambda: number, dt: number): number =>
  lerp(xCoord, yCoord, 1 - Math.exp(-lambda * dt));

/** `xCoord` mapped linearly from `[a1, a2]` to `[b1, b2]`. */
export const mapLinear = (xCoord: number, a1: number, a2: number, b1: number, b2: number): number =>
  b1 + ((xCoord - a1) * (b2 - b1)) / (a2 - a1);

/** 0 at `min`, 1 at `max`, smooth (cubic) in between. */
export const smoothstep = (xCoord: number, min: number, max: number): number => {
  if (xCoord <= min) return 0;
  if (xCoord >= max) return 1;
  const quotient = (xCoord - min) / (max - min);
  return quotient * quotient * (3 - 2 * quotient);
};

/** As `smoothstep`, with zero first and second derivatives at the ends (quintic). */
export const smootherstep = (xCoord: number, min: number, max: number): number => {
  if (xCoord <= min) return 0;
  if (xCoord >= max) return 1;
  const quotient = (xCoord - min) / (max - min);
  return quotient * quotient * quotient * (quotient * (quotient * 6 - 15) + 10);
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
  const euclideanModuloValue = euclideanModulo(to - from, 2 * Math.PI);
  return euclideanModuloValue > Math.PI ? euclideanModuloValue - 2 * Math.PI : euclideanModuloValue;
};
