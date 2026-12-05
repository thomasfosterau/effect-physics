/**
 * Two-component vectors, as three.js's `Vector2`, laid out `[x, y]`. Every
 * operation writes into `out` and returns it; `out` may be one of the inputs.
 */
import * as Schema from "effect/Schema";
import {
  alloc,
  type Floats,
  type Precision,
  equals as equalsN,
  type ReadonlyFloats,
} from "./Floats.ts";
import { clamp as clampScalar } from "./MathUtils.ts";

/** Two numbers, x and y, at indices 0–1. */
export type Vector2 = Floats;

/** A vector as an immutable record, for APIs, messages and saves. */
export const Record = Schema.Struct({ x: Schema.Finite, y: Schema.Finite });

/** A vector as an immutable record, for APIs, messages and saves. */
export type Record = typeof Record.Type;

/** A new vector (`f64` unless stated). */
export const make = (x = 0, y = 0, precision: Precision = "f64"): Vector2 =>
  set(alloc(2, precision), x, y);

export const clone = (a: ReadonlyFloats): Vector2 => make(a[0], a[1]);

export const set = (out: Vector2, x: number, y: number): Vector2 => {
  out[0] = x;
  out[1] = y;
  return out;
};

export const setScalar = (out: Vector2, s: number): Vector2 => set(out, s, s);

export const copy = (out: Vector2, a: ReadonlyFloats): Vector2 => set(out, a[0], a[1]);

export const fromArray = (out: Vector2, array: ReadonlyFloats, offset = 0): Vector2 =>
  set(out, array[offset], array[offset + 1]);

export const toArray = <A extends Floats>(a: ReadonlyFloats, array: A, offset = 0): A => {
  array[offset] = a[0];
  array[offset + 1] = a[1];
  return array;
};

export const toRecord = (a: ReadonlyFloats): Record => ({ x: a[0], y: a[1] });

export const fromRecord = (out: Vector2, r: Record): Vector2 => set(out, r.x, r.y);

export const add = (out: Vector2, a: ReadonlyFloats, b: ReadonlyFloats): Vector2 =>
  set(out, a[0] + b[0], a[1] + b[1]);

export const addScalar = (out: Vector2, a: ReadonlyFloats, s: number): Vector2 =>
  set(out, a[0] + s, a[1] + s);

/** `a + b·s`. */
export const addScaledVector = (
  out: Vector2,
  a: ReadonlyFloats,
  b: ReadonlyFloats,
  s: number,
): Vector2 => set(out, a[0] + b[0] * s, a[1] + b[1] * s);

export const sub = (out: Vector2, a: ReadonlyFloats, b: ReadonlyFloats): Vector2 =>
  set(out, a[0] - b[0], a[1] - b[1]);

export const multiply = (out: Vector2, a: ReadonlyFloats, b: ReadonlyFloats): Vector2 =>
  set(out, a[0] * b[0], a[1] * b[1]);

export const multiplyScalar = (out: Vector2, a: ReadonlyFloats, s: number): Vector2 =>
  set(out, a[0] * s, a[1] * s);

export const divide = (out: Vector2, a: ReadonlyFloats, b: ReadonlyFloats): Vector2 =>
  set(out, a[0] / b[0], a[1] / b[1]);

export const divideScalar = (out: Vector2, a: ReadonlyFloats, s: number): Vector2 =>
  multiplyScalar(out, a, 1 / s);

export const min = (out: Vector2, a: ReadonlyFloats, b: ReadonlyFloats): Vector2 =>
  set(out, Math.min(a[0], b[0]), Math.min(a[1], b[1]));

export const max = (out: Vector2, a: ReadonlyFloats, b: ReadonlyFloats): Vector2 =>
  set(out, Math.max(a[0], b[0]), Math.max(a[1], b[1]));

/** Each component limited to the matching components of `lo` and `hi`. */
export const clamp = (
  out: Vector2,
  a: ReadonlyFloats,
  lo: ReadonlyFloats,
  hi: ReadonlyFloats,
): Vector2 => set(out, clampScalar(a[0], lo[0], hi[0]), clampScalar(a[1], lo[1], hi[1]));

export const floor = (out: Vector2, a: ReadonlyFloats): Vector2 =>
  set(out, Math.floor(a[0]), Math.floor(a[1]));

export const round = (out: Vector2, a: ReadonlyFloats): Vector2 =>
  set(out, Math.round(a[0]), Math.round(a[1]));

export const negate = (out: Vector2, a: ReadonlyFloats): Vector2 => set(out, -a[0], -a[1]);

export const dot = (a: ReadonlyFloats, b: ReadonlyFloats): number => a[0] * b[0] + a[1] * b[1];

/** The z component of the 3D cross product: positive when `b` is anticlockwise of `a`. */
export const cross = (a: ReadonlyFloats, b: ReadonlyFloats): number => a[0] * b[1] - a[1] * b[0];

export const lengthSq = (a: ReadonlyFloats): number => dot(a, a);

export const length = (a: ReadonlyFloats): number => Math.sqrt(lengthSq(a));

/** The unit vector in the direction of `a`, or zero when `a` is zero. */
export const normalize = (out: Vector2, a: ReadonlyFloats): Vector2 =>
  divideScalar(out, a, length(a) || 1);

export const setLength = (out: Vector2, a: ReadonlyFloats, l: number): Vector2 =>
  multiplyScalar(normalize(out, a), out, l);

/** The angle from +x, in `[0, 2π)`. */
export const angle = (a: ReadonlyFloats): number => Math.atan2(-a[1], -a[0]) + Math.PI;

export const distanceToSquared = (a: ReadonlyFloats, b: ReadonlyFloats): number => {
  const dx = a[0] - b[0],
    dy = a[1] - b[1];
  return dx * dx + dy * dy;
};

export const distanceTo = (a: ReadonlyFloats, b: ReadonlyFloats): number =>
  Math.sqrt(distanceToSquared(a, b));

/** The point a fraction `t` of the way from `a` to `b`. */
export const lerp = (out: Vector2, a: ReadonlyFloats, b: ReadonlyFloats, t: number): Vector2 =>
  set(out, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t);

/** `a` rotated `angle` radians anticlockwise about `center`. */
export const rotateAround = (
  out: Vector2,
  a: ReadonlyFloats,
  center: ReadonlyFloats,
  angle: number,
): Vector2 => {
  const c = Math.cos(angle),
    s = Math.sin(angle);
  const cx = center[0],
    cy = center[1];
  const x = a[0] - cx,
    y = a[1] - cy;
  return set(out, x * c - y * s + cx, x * s + y * c + cy);
};

/** `a` as a point through a column-major 3×3 matrix (a 2D affine or projective transform). */
export const applyMatrix3 = (out: Vector2, a: ReadonlyFloats, m: ReadonlyFloats): Vector2 => {
  const x = a[0],
    y = a[1];
  return set(out, m[0] * x + m[3] * y + m[6], m[1] * x + m[4] * y + m[7]);
};

export const equals = (a: ReadonlyFloats, b: ReadonlyFloats): boolean => equalsN(a, b, 2);
