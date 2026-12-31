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

/** A new vector, `wCoord` 1 unless given (`f64` unless stated). */
export const make = (
  xCoord = 0,
  yCoord = 0,
  zCoord = 0,
  wCoord = 1,
  precision: Precision = "f64",
): Vector4 => set(alloc(4, precision), xCoord, yCoord, zCoord, wCoord);

export const clone = (value: ReadonlyFloats): Vector4 =>
  make(value[0], value[1], value[2], value[3]);

export const set = (
  out: Vector4,
  xCoord: number,
  yCoord: number,
  zCoord: number,
  wCoord: number,
): Vector4 => {
  out[0] = xCoord;
  out[1] = yCoord;
  out[2] = zCoord;
  out[3] = wCoord;
  return out;
};

export const setScalar = (out: Vector4, scale: number): Vector4 =>
  set(out, scale, scale, scale, scale);

export const copy = (out: Vector4, value: ReadonlyFloats): Vector4 =>
  set(out, value[0], value[1], value[2], value[3]);

export const fromArray = (out: Vector4, array: ReadonlyFloats, offset = 0): Vector4 =>
  set(out, array[offset], array[offset + 1], array[offset + 2], array[offset + 3]);

export const toArray = <A extends Floats>(value: ReadonlyFloats, array: A, offset = 0): A => {
  array[offset] = value[0];
  array[offset + 1] = value[1];
  array[offset + 2] = value[2];
  array[offset + 3] = value[3];
  return array;
};

export const toRecord = (value: ReadonlyFloats): Record => ({
  x: value[0],
  y: value[1],
  z: value[2],
  w: value[3],
});

export const fromRecord = (out: Vector4, result: Record): Vector4 =>
  set(out, result.x, result.y, result.z, result.w);

export const add = (out: Vector4, first: ReadonlyFloats, second: ReadonlyFloats): Vector4 =>
  set(out, first[0] + second[0], first[1] + second[1], first[2] + second[2], first[3] + second[3]);

export const sub = (out: Vector4, first: ReadonlyFloats, second: ReadonlyFloats): Vector4 =>
  set(out, first[0] - second[0], first[1] - second[1], first[2] - second[2], first[3] - second[3]);

export const multiplyScalar = (out: Vector4, value: ReadonlyFloats, scale: number): Vector4 =>
  set(out, value[0] * scale, value[1] * scale, value[2] * scale, value[3] * scale);

export const divideScalar = (out: Vector4, value: ReadonlyFloats, scale: number): Vector4 =>
  multiplyScalar(out, value, 1 / scale);

export const dot = (left: ReadonlyFloats, right: ReadonlyFloats): number =>
  left[0] * right[0] + left[1] * right[1] + left[2] * right[2] + left[3] * right[3];

export const lengthSq = (value: ReadonlyFloats): number => dot(value, value);

export const length = (value: ReadonlyFloats): number => Math.sqrt(lengthSq(value));

/** The unit vector in the direction of `value`, or zero when `value` is zero. */
export const normalize = (out: Vector4, value: ReadonlyFloats): Vector4 =>
  divideScalar(out, value, length(value) || 1);

/** The point a fraction `time` of the way from `first` to `second`. */
export const lerp = (
  out: Vector4,
  first: ReadonlyFloats,
  second: ReadonlyFloats,
  time: number,
): Vector4 =>
  set(
    out,
    first[0] + (second[0] - first[0]) * time,
    first[1] + (second[1] - first[1]) * time,
    first[2] + (second[2] - first[2]) * time,
    first[3] + (second[3] - first[3]) * time,
  );

/** `m·a` for a column-major 4×4 matrix, with no perspective divide. */
export const applyMatrix4 = (
  out: Vector4,
  value: ReadonlyFloats,
  matrix: ReadonlyFloats,
): Vector4 => {
  const xCoord = value[0],
    yCoord = value[1],
    zCoord = value[2],
    wCoord = value[3];
  return set(
    out,
    matrix[0] * xCoord + matrix[4] * yCoord + matrix[8] * zCoord + matrix[12] * wCoord,
    matrix[1] * xCoord + matrix[5] * yCoord + matrix[9] * zCoord + matrix[13] * wCoord,
    matrix[2] * xCoord + matrix[6] * yCoord + matrix[10] * zCoord + matrix[14] * wCoord,
    matrix[3] * xCoord + matrix[7] * yCoord + matrix[11] * zCoord + matrix[15] * wCoord,
  );
};

export const equals = (left: ReadonlyFloats, right: ReadonlyFloats): boolean =>
  equalsN(left, right, 4);
