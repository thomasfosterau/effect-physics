/**
 * Four-component vectors, as three.js's `Vector4`, laid out `[x, y, z, w]`.
 * Every operation writes into `out` and returns it; `out` may be one of the
 * inputs.
 */
import * as Schema from "effect/Schema";
import {
  alloc,
  type Floats,
  type Precision,
  equals as equalsN,
  type ReadonlyFloats,
} from "./Floats.ts";

/** Four numbers, x, y, z and w, at indices 0–3. */
export type Vector4 = Floats;

/** A vector as an immutable record, for APIs, messages and saves. */
export const Record = Schema.Struct({
  x: Schema.Finite,
  y: Schema.Finite,
  z: Schema.Finite,
  w: Schema.Finite,
});

/** A vector as an immutable record, for APIs, messages and saves. */
export type Record = typeof Record.Type;

/** A new vector, `w` 1 unless given (`f64` unless stated). */
export const make = (x = 0, y = 0, z = 0, w = 1, precision: Precision = "f64"): Vector4 =>
  set(alloc(4, precision), x, y, z, w);

export const clone = (a: ReadonlyFloats): Vector4 => make(a[0], a[1], a[2], a[3]);

export const set = (out: Vector4, x: number, y: number, z: number, w: number): Vector4 => {
  out[0] = x;
  out[1] = y;
  out[2] = z;
  out[3] = w;
  return out;
};

export const setScalar = (out: Vector4, s: number): Vector4 => set(out, s, s, s, s);

export const copy = (out: Vector4, a: ReadonlyFloats): Vector4 => set(out, a[0], a[1], a[2], a[3]);

export const fromArray = (out: Vector4, array: ReadonlyFloats, offset = 0): Vector4 =>
  set(out, array[offset], array[offset + 1], array[offset + 2], array[offset + 3]);

export const toArray = <A extends Floats>(a: ReadonlyFloats, array: A, offset = 0): A => {
  array[offset] = a[0];
  array[offset + 1] = a[1];
  array[offset + 2] = a[2];
  array[offset + 3] = a[3];
  return array;
};

export const toRecord = (a: ReadonlyFloats): Record => ({ x: a[0], y: a[1], z: a[2], w: a[3] });

export const fromRecord = (out: Vector4, r: Record): Vector4 => set(out, r.x, r.y, r.z, r.w);

export const add = (out: Vector4, a: ReadonlyFloats, b: ReadonlyFloats): Vector4 =>
  set(out, a[0] + b[0], a[1] + b[1], a[2] + b[2], a[3] + b[3]);

export const sub = (out: Vector4, a: ReadonlyFloats, b: ReadonlyFloats): Vector4 =>
  set(out, a[0] - b[0], a[1] - b[1], a[2] - b[2], a[3] - b[3]);

export const multiplyScalar = (out: Vector4, a: ReadonlyFloats, s: number): Vector4 =>
  set(out, a[0] * s, a[1] * s, a[2] * s, a[3] * s);

export const divideScalar = (out: Vector4, a: ReadonlyFloats, s: number): Vector4 =>
  multiplyScalar(out, a, 1 / s);

export const dot = (a: ReadonlyFloats, b: ReadonlyFloats): number =>
  a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];

export const lengthSq = (a: ReadonlyFloats): number => dot(a, a);

export const length = (a: ReadonlyFloats): number => Math.sqrt(lengthSq(a));

/** The unit vector in the direction of `a`, or zero when `a` is zero. */
export const normalize = (out: Vector4, a: ReadonlyFloats): Vector4 =>
  divideScalar(out, a, length(a) || 1);

/** The point a fraction `t` of the way from `a` to `b`. */
export const lerp = (out: Vector4, a: ReadonlyFloats, b: ReadonlyFloats, t: number): Vector4 =>
  set(
    out,
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
    a[3] + (b[3] - a[3]) * t,
  );

/** `m·a` for a column-major 4×4 matrix, with no perspective divide. */
export const applyMatrix4 = (out: Vector4, a: ReadonlyFloats, m: ReadonlyFloats): Vector4 => {
  const x = a[0],
    y = a[1],
    z = a[2],
    w = a[3];
  return set(
    out,
    m[0] * x + m[4] * y + m[8] * z + m[12] * w,
    m[1] * x + m[5] * y + m[9] * z + m[13] * w,
    m[2] * x + m[6] * y + m[10] * z + m[14] * w,
    m[3] * x + m[7] * y + m[11] * z + m[15] * w,
  );
};

export const equals = (a: ReadonlyFloats, b: ReadonlyFloats): boolean => equalsN(a, b, 4);
