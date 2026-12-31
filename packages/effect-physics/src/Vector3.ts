/**
 * Three-component vectors, as three.js's `Vector3`, laid out `[x, y, z]`.
 * Every operation writes into `out` and returns it; `out` may be one of the
 * inputs.
 */
import * as Schema from "effect/Schema";
import type { EulerOrder } from "./Euler.ts";
import {
  alloc,
  type Floats,
  type Precision,
  equals as equalsN,
  type ReadonlyFloats,
} from "./Floats.ts";
import { clamp as clampScalar_ } from "./MathUtils.ts";
import * as Quaternion from "./Quaternion.ts";
import { hypot3 } from "./internal/hypot.ts";

/** Three numbers, x, y and z, at indices 0–2. */
export type Vector3 = Floats;

/** A vector as an immutable record, for APIs, messages and saves. */
export const Record = Schema.Struct({ x: Schema.Finite, y: Schema.Finite, z: Schema.Finite });

/** A vector as an immutable record, for APIs, messages and saves. */
export type Record = typeof Record.Type;

/** A new vector (`f64` unless stated). */
export const make = (xCoord = 0, yCoord = 0, zCoord = 0, precision: Precision = "f64"): Vector3 => {
  const out = alloc(3, precision);
  out[0] = xCoord;
  out[1] = yCoord;
  out[2] = zCoord;
  return out;
};

/** A new vector with the same components. */
export const clone = (value: ReadonlyFloats): Vector3 => make(value[0], value[1], value[2]);

export const set = (out: Vector3, xCoord: number, yCoord: number, zCoord: number): Vector3 => {
  out[0] = xCoord;
  out[1] = yCoord;
  out[2] = zCoord;
  return out;
};

export const setScalar = (out: Vector3, scale: number): Vector3 => set(out, scale, scale, scale);

export const copy = (out: Vector3, value: ReadonlyFloats): Vector3 =>
  set(out, value[0], value[1], value[2]);

/** Reads three components from `array` at `offset`, as from an interleaved buffer. */
export const fromArray = (out: Vector3, array: ReadonlyFloats, offset = 0): Vector3 =>
  set(out, array[offset], array[offset + 1], array[offset + 2]);

/** Writes the components into `array` at `offset`. */
export const toArray = <A extends Floats>(value: ReadonlyFloats, array: A, offset = 0): A => {
  array[offset] = value[0];
  array[offset + 1] = value[1];
  array[offset + 2] = value[2];
  return array;
};

export const toRecord = (value: ReadonlyFloats): Record => ({
  x: value[0],
  y: value[1],
  z: value[2],
});

export const fromRecord = (out: Vector3, result: Record): Vector3 =>
  set(out, result.x, result.y, result.z);

/** `a + b` (three.js's `addVectors`). */
export const add = (out: Vector3, first: ReadonlyFloats, second: ReadonlyFloats): Vector3 =>
  set(out, first[0] + second[0], first[1] + second[1], first[2] + second[2]);

export const addScalar = (out: Vector3, value: ReadonlyFloats, scale: number): Vector3 =>
  set(out, value[0] + scale, value[1] + scale, value[2] + scale);

/** `a + b·s`. */
export const addScaledVector = (
  out: Vector3,
  first: ReadonlyFloats,
  second: ReadonlyFloats,
  scale: number,
): Vector3 =>
  set(
    out,
    first[0] + second[0] * scale,
    first[1] + second[1] * scale,
    first[2] + second[2] * scale,
  );

/** `a − b` (three.js's `subVectors`). */
export const sub = (out: Vector3, first: ReadonlyFloats, second: ReadonlyFloats): Vector3 =>
  set(out, first[0] - second[0], first[1] - second[1], first[2] - second[2]);

export const subScalar = (out: Vector3, value: ReadonlyFloats, scale: number): Vector3 =>
  set(out, value[0] - scale, value[1] - scale, value[2] - scale);

/** Component-wise product (three.js's `multiplyVectors`). */
export const multiply = (out: Vector3, first: ReadonlyFloats, second: ReadonlyFloats): Vector3 =>
  set(out, first[0] * second[0], first[1] * second[1], first[2] * second[2]);

export const multiplyScalar = (out: Vector3, value: ReadonlyFloats, scale: number): Vector3 =>
  set(out, value[0] * scale, value[1] * scale, value[2] * scale);

/** Component-wise quotient. */
export const divide = (out: Vector3, first: ReadonlyFloats, second: ReadonlyFloats): Vector3 =>
  set(out, first[0] / second[0], first[1] / second[1], first[2] / second[2]);

export const divideScalar = (out: Vector3, value: ReadonlyFloats, scale: number): Vector3 =>
  multiplyScalar(out, value, 1 / scale);

/** Component-wise minimum. */
export const min = (out: Vector3, first: ReadonlyFloats, second: ReadonlyFloats): Vector3 =>
  set(
    out,
    Math.min(first[0], second[0]),
    Math.min(first[1], second[1]),
    Math.min(first[2], second[2]),
  );

/** Component-wise maximum. */
export const max = (out: Vector3, first: ReadonlyFloats, second: ReadonlyFloats): Vector3 =>
  set(
    out,
    Math.max(first[0], second[0]),
    Math.max(first[1], second[1]),
    Math.max(first[2], second[2]),
  );

/** Each component limited to the matching components of `lo` and `hi`. */
export const clamp = (
  out: Vector3,
  value: ReadonlyFloats,
  lo: ReadonlyFloats,
  hi: ReadonlyFloats,
): Vector3 =>
  set(
    out,
    clampScalar_(value[0], lo[0], hi[0]),
    clampScalar_(value[1], lo[1], hi[1]),
    clampScalar_(value[2], lo[2], hi[2]),
  );

/** Each component limited to `[lo, hi]`. */
export const clampScalar = (out: Vector3, value: ReadonlyFloats, lo: number, hi: number): Vector3 =>
  set(
    out,
    clampScalar_(value[0], lo, hi),
    clampScalar_(value[1], lo, hi),
    clampScalar_(value[2], lo, hi),
  );

/** The same direction with its length limited to `[lo, hi]`. */
export const clampLength = (
  out: Vector3,
  value: ReadonlyFloats,
  lo: number,
  hi: number,
): Vector3 => {
  const lengthValue = length(value);
  return multiplyScalar(
    out,
    value,
    lengthValue === 0 ? 1 : clampScalar_(lengthValue, lo, hi) / lengthValue,
  );
};

export const floor = (out: Vector3, value: ReadonlyFloats): Vector3 =>
  set(out, Math.floor(value[0]), Math.floor(value[1]), Math.floor(value[2]));

export const ceil = (out: Vector3, value: ReadonlyFloats): Vector3 =>
  set(out, Math.ceil(value[0]), Math.ceil(value[1]), Math.ceil(value[2]));

export const round = (out: Vector3, value: ReadonlyFloats): Vector3 =>
  set(out, Math.round(value[0]), Math.round(value[1]), Math.round(value[2]));

export const negate = (out: Vector3, value: ReadonlyFloats): Vector3 =>
  set(out, -value[0], -value[1], -value[2]);

export const dot = (left: ReadonlyFloats, right: ReadonlyFloats): number =>
  left[0] * right[0] + left[1] * right[1] + left[2] * right[2];

export const lengthSq = (value: ReadonlyFloats): number => dot(value, value);

export const length = (value: ReadonlyFloats): number => Math.sqrt(lengthSq(value));

export const manhattanLength = (value: ReadonlyFloats): number =>
  Math.abs(value[0]) + Math.abs(value[1]) + Math.abs(value[2]);

/** The unit vector in the direction of `value`, or zero when `value` is zero. */
export const normalize = (out: Vector3, value: ReadonlyFloats): Vector3 =>
  divideScalar(out, value, length(value) || 1);

/** The direction of `value` with length `amount`. */
export const setLength = (out: Vector3, value: ReadonlyFloats, amount: number): Vector3 =>
  multiplyScalar(normalize(out, value), out, amount);

/** The point a fraction `time` of the way from `first` to `second` (three.js's `lerpVectors`). */
export const lerp = (
  out: Vector3,
  first: ReadonlyFloats,
  second: ReadonlyFloats,
  time: number,
): Vector3 =>
  set(
    out,
    first[0] + (second[0] - first[0]) * time,
    first[1] + (second[1] - first[1]) * time,
    first[2] + (second[2] - first[2]) * time,
  );

/** `a × b` (three.js's `crossVectors`). */
export const cross = (out: Vector3, first: ReadonlyFloats, second: ReadonlyFloats): Vector3 => {
  const ax = first[0],
    ay = first[1],
    az = first[2];
  const bx = second[0],
    by = second[1],
    bz = second[2];
  return set(out, ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx);
};

/** The part of `first` along `second`. */
export const projectOnVector = (
  out: Vector3,
  first: ReadonlyFloats,
  second: ReadonlyFloats,
): Vector3 => {
  const lengthSqValue = lengthSq(second);
  return lengthSqValue === 0
    ? set(out, 0, 0, 0)
    : multiplyScalar(out, second, dot(first, second) / lengthSqValue);
};

/** The part of `value` in the plane with the given unit normal. */
export const projectOnPlane = (
  out: Vector3,
  value: ReadonlyFloats,
  normal: ReadonlyFloats,
): Vector3 => addScaledVector(out, value, normal, -dot(value, normal));

/** `value` reflected off the plane with the given unit normal. */
export const reflect = (out: Vector3, value: ReadonlyFloats, normal: ReadonlyFloats): Vector3 =>
  addScaledVector(out, value, normal, -2 * dot(value, normal));

/** The angle between `left` and `right`, in radians; π/2 when either is zero. */
export const angleTo = (left: ReadonlyFloats, right: ReadonlyFloats): number => {
  const root = Math.sqrt(lengthSq(left) * lengthSq(right));
  return root === 0 ? Math.PI / 2 : Math.acos(clampScalar_(dot(left, right) / root, -1, 1));
};

export const distanceToSquared = (left: ReadonlyFloats, right: ReadonlyFloats): number => {
  const dx = left[0] - right[0],
    dy = left[1] - right[1],
    dz = left[2] - right[2];
  return dx * dx + dy * dy + dz * dz;
};

export const distanceTo = (left: ReadonlyFloats, right: ReadonlyFloats): number =>
  Math.sqrt(distanceToSquared(left, right));

export const manhattanDistanceTo = (left: ReadonlyFloats, right: ReadonlyFloats): number =>
  Math.abs(left[0] - right[0]) + Math.abs(left[1] - right[1]) + Math.abs(left[2] - right[2]);

/** `m·a` for a column-major 3×3 matrix. */
export const applyMatrix3 = (
  out: Vector3,
  value: ReadonlyFloats,
  matrix: ReadonlyFloats,
): Vector3 => {
  const xCoord = value[0],
    yCoord = value[1],
    zCoord = value[2];
  return set(
    out,
    matrix[0] * xCoord + matrix[3] * yCoord + matrix[6] * zCoord,
    matrix[1] * xCoord + matrix[4] * yCoord + matrix[7] * zCoord,
    matrix[2] * xCoord + matrix[5] * yCoord + matrix[8] * zCoord,
  );
};

/** A normal transformed by a normal matrix, then normalised. */
export const applyNormalMatrix = (
  out: Vector3,
  value: ReadonlyFloats,
  matrix: ReadonlyFloats,
): Vector3 => normalize(out, applyMatrix3(out, value, matrix));

/** `value` as a point through a column-major 4×4 matrix: with translation and the perspective divide. */
export const applyMatrix4 = (
  out: Vector3,
  value: ReadonlyFloats,
  matrix: ReadonlyFloats,
): Vector3 => {
  const xCoord = value[0],
    yCoord = value[1],
    zCoord = value[2];
  const quotient = 1 / (matrix[3] * xCoord + matrix[7] * yCoord + matrix[11] * zCoord + matrix[15]);
  return set(
    out,
    (matrix[0] * xCoord + matrix[4] * yCoord + matrix[8] * zCoord + matrix[12]) * quotient,
    (matrix[1] * xCoord + matrix[5] * yCoord + matrix[9] * zCoord + matrix[13]) * quotient,
    (matrix[2] * xCoord + matrix[6] * yCoord + matrix[10] * zCoord + matrix[14]) * quotient,
  );
};

/** `value` as a direction through a 4×4 matrix: no translation, then normalised. */
export const transformDirection = (
  out: Vector3,
  value: ReadonlyFloats,
  matrix: ReadonlyFloats,
): Vector3 => {
  const xCoord = value[0],
    yCoord = value[1],
    zCoord = value[2];
  return normalize(
    out,
    set(
      out,
      matrix[0] * xCoord + matrix[4] * yCoord + matrix[8] * zCoord,
      matrix[1] * xCoord + matrix[5] * yCoord + matrix[9] * zCoord,
      matrix[2] * xCoord + matrix[6] * yCoord + matrix[10] * zCoord,
    ),
  );
};

/** `value` rotated by the unit quaternion `quaternion` (`[x, y, z, w]`). */
export const applyQuaternion = (
  out: Vector3,
  value: ReadonlyFloats,
  quaternion: ReadonlyFloats,
): Vector3 => {
  const vx = value[0],
    vy = value[1],
    vz = value[2];
  const qx = quaternion[0],
    qy = quaternion[1],
    qz = quaternion[2],
    qw = quaternion[3];
  // t = 2(q.xyz × v); v' = v + w·t + q.xyz × t
  const tx = 2 * (qy * vz - qz * vy);
  const ty = 2 * (qz * vx - qx * vz);
  const tz = 2 * (qx * vy - qy * vx);
  return set(
    out,
    vx + qw * tx + qy * tz - qz * ty,
    vy + qw * ty + qz * tx - qx * tz,
    vz + qw * tz + qx * ty - qy * tx,
  );
};

const _q = Quaternion.make();

/** `value` rotated `angle` radians about the unit `axis`. */
export const applyAxisAngle = (
  out: Vector3,
  value: ReadonlyFloats,
  axis: ReadonlyFloats,
  angle: number,
): Vector3 => applyQuaternion(out, value, Quaternion.setFromAxisAngle(_q, axis, angle));

/** `value` rotated by Euler angles `elements` (`[x, y, z]`) applied in `order`. */
export const applyEuler = (
  out: Vector3,
  value: ReadonlyFloats,
  elements: ReadonlyFloats,
  order: EulerOrder = "XYZ",
): Vector3 => applyQuaternion(out, value, Quaternion.setFromEuler(_q, elements, order));

/** From world space to normalised device coordinates, given a camera's view (world-inverse) and projection matrices. */
export const project = (
  out: Vector3,
  value: ReadonlyFloats,
  view: ReadonlyFloats,
  projection: ReadonlyFloats,
): Vector3 => applyMatrix4(out, applyMatrix4(out, value, view), projection);

/** From normalised device coordinates back to world space, given the inverse projection and the camera's world matrix. */
export const unproject = (
  out: Vector3,
  value: ReadonlyFloats,
  projectionInverse: ReadonlyFloats,
  world: ReadonlyFloats,
): Vector3 => applyMatrix4(out, applyMatrix4(out, value, projectionInverse), world);

/** From spherical coordinates: `phi` from +y, `theta` around +y from +z. */
export const setFromSpherical = (
  out: Vector3,
  radius: number,
  phi: number,
  theta: number,
): Vector3 => {
  const product = Math.sin(phi) * radius;
  return set(out, product * Math.sin(theta), Math.cos(phi) * radius, product * Math.cos(theta));
};

/** The translation of a 4×4 matrix. */
export const setFromMatrixPosition = (out: Vector3, matrix: ReadonlyFloats): Vector3 =>
  set(out, matrix[12], matrix[13], matrix[14]);

/** Column `index` (0–3) of a 4×4 matrix. */
export const setFromMatrixColumn = (out: Vector3, matrix: ReadonlyFloats, index: number): Vector3 =>
  fromArray(out, matrix, index * 4);

/** Column `index` (0–2) of a 3×3 matrix. */
export const setFromMatrix3Column = (
  out: Vector3,
  matrix: ReadonlyFloats,
  index: number,
): Vector3 => fromArray(out, matrix, index * 3);

/** The scale along each axis of a 4×4 matrix: the lengths of its first three columns. */
export const setFromMatrixScale = (out: Vector3, matrix: ReadonlyFloats): Vector3 =>
  set(
    out,
    hypot3(matrix[0], matrix[1], matrix[2]),
    hypot3(matrix[4], matrix[5], matrix[6]),
    hypot3(matrix[8], matrix[9], matrix[10]),
  );

/** Exact equality of the three components. */
export const equals = (left: ReadonlyFloats, right: ReadonlyFloats): boolean =>
  equalsN(left, right, 3);

/** Whether every component differs by at most `epsilon`. */
export const approximatelyEquals = (
  first: ReadonlyFloats,
  second: ReadonlyFloats,
  epsilon = 1e-9,
): boolean =>
  Math.abs(first[0] - second[0]) <= epsilon &&
  Math.abs(first[1] - second[1]) <= epsilon &&
  Math.abs(first[2] - second[2]) <= epsilon;
