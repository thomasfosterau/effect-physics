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
export const make = (xCoord = 0, yCoord = 0, precision: Precision = "f64"): Vector2 =>
  set(alloc(2, precision), xCoord, yCoord);

export const clone = (value: ReadonlyFloats): Vector2 => make(value[0], value[1]);

export const set = (out: Vector2, xCoord: number, yCoord: number): Vector2 => {
  out[0] = xCoord;
  out[1] = yCoord;
  return out;
};

export const setScalar = (out: Vector2, scale: number): Vector2 => set(out, scale, scale);

export const copy = (out: Vector2, value: ReadonlyFloats): Vector2 => set(out, value[0], value[1]);

export const fromArray = (out: Vector2, array: ReadonlyFloats, offset = 0): Vector2 =>
  set(out, array[offset], array[offset + 1]);

export const toArray = <A extends Floats>(value: ReadonlyFloats, array: A, offset = 0): A => {
  array[offset] = value[0];
  array[offset + 1] = value[1];
  return array;
};

export const toRecord = (value: ReadonlyFloats): Record => ({ x: value[0], y: value[1] });

export const fromRecord = (out: Vector2, result: Record): Vector2 => set(out, result.x, result.y);

export const add = (out: Vector2, first: ReadonlyFloats, second: ReadonlyFloats): Vector2 =>
  set(out, first[0] + second[0], first[1] + second[1]);

export const addScalar = (out: Vector2, value: ReadonlyFloats, scale: number): Vector2 =>
  set(out, value[0] + scale, value[1] + scale);

/** `a + b·s`. */
export const addScaledVector = (
  out: Vector2,
  first: ReadonlyFloats,
  second: ReadonlyFloats,
  scale: number,
): Vector2 => set(out, first[0] + second[0] * scale, first[1] + second[1] * scale);

export const sub = (out: Vector2, first: ReadonlyFloats, second: ReadonlyFloats): Vector2 =>
  set(out, first[0] - second[0], first[1] - second[1]);

export const multiply = (out: Vector2, first: ReadonlyFloats, second: ReadonlyFloats): Vector2 =>
  set(out, first[0] * second[0], first[1] * second[1]);

export const multiplyScalar = (out: Vector2, value: ReadonlyFloats, scale: number): Vector2 =>
  set(out, value[0] * scale, value[1] * scale);

export const divide = (out: Vector2, first: ReadonlyFloats, second: ReadonlyFloats): Vector2 =>
  set(out, first[0] / second[0], first[1] / second[1]);

export const divideScalar = (out: Vector2, value: ReadonlyFloats, scale: number): Vector2 =>
  multiplyScalar(out, value, 1 / scale);

export const min = (out: Vector2, first: ReadonlyFloats, second: ReadonlyFloats): Vector2 =>
  set(out, Math.min(first[0], second[0]), Math.min(first[1], second[1]));

export const max = (out: Vector2, first: ReadonlyFloats, second: ReadonlyFloats): Vector2 =>
  set(out, Math.max(first[0], second[0]), Math.max(first[1], second[1]));

/** Each component limited to the matching components of `lo` and `hi`. */
export const clamp = (
  out: Vector2,
  value: ReadonlyFloats,
  lo: ReadonlyFloats,
  hi: ReadonlyFloats,
): Vector2 => set(out, clampScalar(value[0], lo[0], hi[0]), clampScalar(value[1], lo[1], hi[1]));

export const floor = (out: Vector2, value: ReadonlyFloats): Vector2 =>
  set(out, Math.floor(value[0]), Math.floor(value[1]));

export const round = (out: Vector2, value: ReadonlyFloats): Vector2 =>
  set(out, Math.round(value[0]), Math.round(value[1]));

export const negate = (out: Vector2, value: ReadonlyFloats): Vector2 =>
  set(out, -value[0], -value[1]);

export const dot = (left: ReadonlyFloats, right: ReadonlyFloats): number =>
  left[0] * right[0] + left[1] * right[1];

/** The z component of the 3D cross product: positive when `right` is anticlockwise of `left`. */
export const cross = (left: ReadonlyFloats, right: ReadonlyFloats): number =>
  left[0] * right[1] - left[1] * right[0];

export const lengthSq = (value: ReadonlyFloats): number => dot(value, value);

export const length = (value: ReadonlyFloats): number => Math.sqrt(lengthSq(value));

/** The unit vector in the direction of `value`, or zero when `value` is zero. */
export const normalize = (out: Vector2, value: ReadonlyFloats): Vector2 =>
  divideScalar(out, value, length(value) || 1);

export const setLength = (out: Vector2, value: ReadonlyFloats, amount: number): Vector2 =>
  multiplyScalar(normalize(out, value), out, amount);

/** The angle from +x, in `[0, 2π)`. */
export const angle = (value: ReadonlyFloats): number => Math.atan2(-value[1], -value[0]) + Math.PI;

export const distanceToSquared = (left: ReadonlyFloats, right: ReadonlyFloats): number => {
  const dx = left[0] - right[0],
    dy = left[1] - right[1];
  return dx * dx + dy * dy;
};

export const distanceTo = (left: ReadonlyFloats, right: ReadonlyFloats): number =>
  Math.sqrt(distanceToSquared(left, right));

/** The point a fraction `time` of the way from `first` to `second`. */
export const lerp = (
  out: Vector2,
  first: ReadonlyFloats,
  second: ReadonlyFloats,
  time: number,
): Vector2 =>
  set(out, first[0] + (second[0] - first[0]) * time, first[1] + (second[1] - first[1]) * time);

/** `value` rotated `angle` radians anticlockwise about `center`. */
export const rotateAround = (
  out: Vector2,
  value: ReadonlyFloats,
  center: ReadonlyFloats,
  angle: number,
): Vector2 => {
  const cosine = Math.cos(angle),
    sine = Math.sin(angle);
  const cx = center[0],
    cy = center[1];
  const difference = value[0] - cx,
    yCoord = value[1] - cy;
  return set(
    out,
    difference * cosine - yCoord * sine + cx,
    difference * sine + yCoord * cosine + cy,
  );
};

/** `value` as a point through a column-major 3×3 matrix (a 2D affine or projective transform). */
export const applyMatrix3 = (
  out: Vector2,
  value: ReadonlyFloats,
  matrix: ReadonlyFloats,
): Vector2 => {
  const xCoord = value[0],
    yCoord = value[1];
  return set(
    out,
    matrix[0] * xCoord + matrix[3] * yCoord + matrix[6],
    matrix[1] * xCoord + matrix[4] * yCoord + matrix[7],
  );
};

export const equals = (left: ReadonlyFloats, right: ReadonlyFloats): boolean =>
  equalsN(left, right, 2);
