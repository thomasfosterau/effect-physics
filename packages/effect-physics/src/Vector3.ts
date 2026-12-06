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
export const make = (x = 0, y = 0, z = 0, precision: Precision = "f64"): Vector3 => {
  const out = alloc(3, precision);
  out[0] = x;
  out[1] = y;
  out[2] = z;
  return out;
};

/** A new vector with the same components. */
export const clone = (a: ReadonlyFloats): Vector3 => make(a[0], a[1], a[2]);

export const set = (out: Vector3, x: number, y: number, z: number): Vector3 => {
  out[0] = x;
  out[1] = y;
  out[2] = z;
  return out;
};

export const setScalar = (out: Vector3, s: number): Vector3 => set(out, s, s, s);

export const copy = (out: Vector3, a: ReadonlyFloats): Vector3 => set(out, a[0], a[1], a[2]);

/** Reads three components from `array` at `offset`, as from an interleaved buffer. */
export const fromArray = (out: Vector3, array: ReadonlyFloats, offset = 0): Vector3 =>
  set(out, array[offset], array[offset + 1], array[offset + 2]);

/** Writes the components into `array` at `offset`. */
export const toArray = <A extends Floats>(a: ReadonlyFloats, array: A, offset = 0): A => {
  array[offset] = a[0];
  array[offset + 1] = a[1];
  array[offset + 2] = a[2];
  return array;
};

export const toRecord = (a: ReadonlyFloats): Record => ({ x: a[0], y: a[1], z: a[2] });

export const fromRecord = (out: Vector3, r: Record): Vector3 => set(out, r.x, r.y, r.z);

/** `a + b` (three.js's `addVectors`). */
export const add = (out: Vector3, a: ReadonlyFloats, b: ReadonlyFloats): Vector3 =>
  set(out, a[0] + b[0], a[1] + b[1], a[2] + b[2]);

export const addScalar = (out: Vector3, a: ReadonlyFloats, s: number): Vector3 =>
  set(out, a[0] + s, a[1] + s, a[2] + s);

/** `a + b·s`. */
export const addScaledVector = (
  out: Vector3,
  a: ReadonlyFloats,
  b: ReadonlyFloats,
  s: number,
): Vector3 => set(out, a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s);

/** `a − b` (three.js's `subVectors`). */
export const sub = (out: Vector3, a: ReadonlyFloats, b: ReadonlyFloats): Vector3 =>
  set(out, a[0] - b[0], a[1] - b[1], a[2] - b[2]);

export const subScalar = (out: Vector3, a: ReadonlyFloats, s: number): Vector3 =>
  set(out, a[0] - s, a[1] - s, a[2] - s);

/** Component-wise product (three.js's `multiplyVectors`). */
export const multiply = (out: Vector3, a: ReadonlyFloats, b: ReadonlyFloats): Vector3 =>
  set(out, a[0] * b[0], a[1] * b[1], a[2] * b[2]);

export const multiplyScalar = (out: Vector3, a: ReadonlyFloats, s: number): Vector3 =>
  set(out, a[0] * s, a[1] * s, a[2] * s);

/** Component-wise quotient. */
export const divide = (out: Vector3, a: ReadonlyFloats, b: ReadonlyFloats): Vector3 =>
  set(out, a[0] / b[0], a[1] / b[1], a[2] / b[2]);

export const divideScalar = (out: Vector3, a: ReadonlyFloats, s: number): Vector3 =>
  multiplyScalar(out, a, 1 / s);

/** Component-wise minimum. */
export const min = (out: Vector3, a: ReadonlyFloats, b: ReadonlyFloats): Vector3 =>
  set(out, Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2]));

/** Component-wise maximum. */
export const max = (out: Vector3, a: ReadonlyFloats, b: ReadonlyFloats): Vector3 =>
  set(out, Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2]));

/** Each component limited to the matching components of `lo` and `hi`. */
export const clamp = (
  out: Vector3,
  a: ReadonlyFloats,
  lo: ReadonlyFloats,
  hi: ReadonlyFloats,
): Vector3 =>
  set(
    out,
    clampScalar_(a[0], lo[0], hi[0]),
    clampScalar_(a[1], lo[1], hi[1]),
    clampScalar_(a[2], lo[2], hi[2]),
  );

/** Each component limited to `[lo, hi]`. */
export const clampScalar = (out: Vector3, a: ReadonlyFloats, lo: number, hi: number): Vector3 =>
  set(out, clampScalar_(a[0], lo, hi), clampScalar_(a[1], lo, hi), clampScalar_(a[2], lo, hi));

/** The same direction with its length limited to `[lo, hi]`. */
export const clampLength = (out: Vector3, a: ReadonlyFloats, lo: number, hi: number): Vector3 => {
  const l = length(a);
  return multiplyScalar(out, a, l === 0 ? 1 : clampScalar_(l, lo, hi) / l);
};

export const floor = (out: Vector3, a: ReadonlyFloats): Vector3 =>
  set(out, Math.floor(a[0]), Math.floor(a[1]), Math.floor(a[2]));

export const ceil = (out: Vector3, a: ReadonlyFloats): Vector3 =>
  set(out, Math.ceil(a[0]), Math.ceil(a[1]), Math.ceil(a[2]));

export const round = (out: Vector3, a: ReadonlyFloats): Vector3 =>
  set(out, Math.round(a[0]), Math.round(a[1]), Math.round(a[2]));

export const negate = (out: Vector3, a: ReadonlyFloats): Vector3 => set(out, -a[0], -a[1], -a[2]);

export const dot = (a: ReadonlyFloats, b: ReadonlyFloats): number =>
  a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export const lengthSq = (a: ReadonlyFloats): number => dot(a, a);

export const length = (a: ReadonlyFloats): number => Math.sqrt(lengthSq(a));

export const manhattanLength = (a: ReadonlyFloats): number =>
  Math.abs(a[0]) + Math.abs(a[1]) + Math.abs(a[2]);

/** The unit vector in the direction of `a`, or zero when `a` is zero. */
export const normalize = (out: Vector3, a: ReadonlyFloats): Vector3 =>
  divideScalar(out, a, length(a) || 1);

/** The direction of `a` with length `l`. */
export const setLength = (out: Vector3, a: ReadonlyFloats, l: number): Vector3 =>
  multiplyScalar(normalize(out, a), out, l);

/** The point a fraction `t` of the way from `a` to `b` (three.js's `lerpVectors`). */
export const lerp = (out: Vector3, a: ReadonlyFloats, b: ReadonlyFloats, t: number): Vector3 =>
  set(out, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t);

/** `a × b` (three.js's `crossVectors`). */
export const cross = (out: Vector3, a: ReadonlyFloats, b: ReadonlyFloats): Vector3 => {
  const ax = a[0],
    ay = a[1],
    az = a[2];
  const bx = b[0],
    by = b[1],
    bz = b[2];
  return set(out, ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx);
};

/** The part of `a` along `b`. */
export const projectOnVector = (out: Vector3, a: ReadonlyFloats, b: ReadonlyFloats): Vector3 => {
  const d = lengthSq(b);
  return d === 0 ? set(out, 0, 0, 0) : multiplyScalar(out, b, dot(a, b) / d);
};

/** The part of `a` in the plane with the given unit normal. */
export const projectOnPlane = (out: Vector3, a: ReadonlyFloats, normal: ReadonlyFloats): Vector3 =>
  addScaledVector(out, a, normal, -dot(a, normal));

/** `a` reflected off the plane with the given unit normal. */
export const reflect = (out: Vector3, a: ReadonlyFloats, normal: ReadonlyFloats): Vector3 =>
  addScaledVector(out, a, normal, -2 * dot(a, normal));

/** The angle between `a` and `b`, in radians; π/2 when either is zero. */
export const angleTo = (a: ReadonlyFloats, b: ReadonlyFloats): number => {
  const d = Math.sqrt(lengthSq(a) * lengthSq(b));
  return d === 0 ? Math.PI / 2 : Math.acos(clampScalar_(dot(a, b) / d, -1, 1));
};

export const distanceToSquared = (a: ReadonlyFloats, b: ReadonlyFloats): number => {
  const dx = a[0] - b[0],
    dy = a[1] - b[1],
    dz = a[2] - b[2];
  return dx * dx + dy * dy + dz * dz;
};

export const distanceTo = (a: ReadonlyFloats, b: ReadonlyFloats): number =>
  Math.sqrt(distanceToSquared(a, b));

export const manhattanDistanceTo = (a: ReadonlyFloats, b: ReadonlyFloats): number =>
  Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);

/** `m·a` for a column-major 3×3 matrix. */
export const applyMatrix3 = (out: Vector3, a: ReadonlyFloats, m: ReadonlyFloats): Vector3 => {
  const x = a[0],
    y = a[1],
    z = a[2];
  return set(
    out,
    m[0] * x + m[3] * y + m[6] * z,
    m[1] * x + m[4] * y + m[7] * z,
    m[2] * x + m[5] * y + m[8] * z,
  );
};

/** A normal transformed by a normal matrix, then normalised. */
export const applyNormalMatrix = (out: Vector3, a: ReadonlyFloats, m: ReadonlyFloats): Vector3 =>
  normalize(out, applyMatrix3(out, a, m));

/** `a` as a point through a column-major 4×4 matrix: with translation and the perspective divide. */
export const applyMatrix4 = (out: Vector3, a: ReadonlyFloats, m: ReadonlyFloats): Vector3 => {
  const x = a[0],
    y = a[1],
    z = a[2];
  const w = 1 / (m[3] * x + m[7] * y + m[11] * z + m[15]);
  return set(
    out,
    (m[0] * x + m[4] * y + m[8] * z + m[12]) * w,
    (m[1] * x + m[5] * y + m[9] * z + m[13]) * w,
    (m[2] * x + m[6] * y + m[10] * z + m[14]) * w,
  );
};

/** `a` as a direction through a 4×4 matrix: no translation, then normalised. */
export const transformDirection = (out: Vector3, a: ReadonlyFloats, m: ReadonlyFloats): Vector3 => {
  const x = a[0],
    y = a[1],
    z = a[2];
  return normalize(
    out,
    set(
      out,
      m[0] * x + m[4] * y + m[8] * z,
      m[1] * x + m[5] * y + m[9] * z,
      m[2] * x + m[6] * y + m[10] * z,
    ),
  );
};

/** `a` rotated by the unit quaternion `q` (`[x, y, z, w]`). */
export const applyQuaternion = (out: Vector3, a: ReadonlyFloats, q: ReadonlyFloats): Vector3 => {
  const vx = a[0],
    vy = a[1],
    vz = a[2];
  const qx = q[0],
    qy = q[1],
    qz = q[2],
    qw = q[3];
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

/** `a` rotated `angle` radians about the unit `axis`. */
export const applyAxisAngle = (
  out: Vector3,
  a: ReadonlyFloats,
  axis: ReadonlyFloats,
  angle: number,
): Vector3 => applyQuaternion(out, a, Quaternion.setFromAxisAngle(_q, axis, angle));

/** `a` rotated by Euler angles `e` (`[x, y, z]`) applied in `order`. */
export const applyEuler = (
  out: Vector3,
  a: ReadonlyFloats,
  e: ReadonlyFloats,
  order: EulerOrder = "XYZ",
): Vector3 => applyQuaternion(out, a, Quaternion.setFromEuler(_q, e, order));

/** From world space to normalised device coordinates, given a camera's view (world-inverse) and projection matrices. */
export const project = (
  out: Vector3,
  a: ReadonlyFloats,
  view: ReadonlyFloats,
  projection: ReadonlyFloats,
): Vector3 => applyMatrix4(out, applyMatrix4(out, a, view), projection);

/** From normalised device coordinates back to world space, given the inverse projection and the camera's world matrix. */
export const unproject = (
  out: Vector3,
  a: ReadonlyFloats,
  projectionInverse: ReadonlyFloats,
  world: ReadonlyFloats,
): Vector3 => applyMatrix4(out, applyMatrix4(out, a, projectionInverse), world);

/** From spherical coordinates: `phi` from +y, `theta` around +y from +z. */
export const setFromSpherical = (
  out: Vector3,
  radius: number,
  phi: number,
  theta: number,
): Vector3 => {
  const r = Math.sin(phi) * radius;
  return set(out, r * Math.sin(theta), Math.cos(phi) * radius, r * Math.cos(theta));
};

/** The translation of a 4×4 matrix. */
export const setFromMatrixPosition = (out: Vector3, m: ReadonlyFloats): Vector3 =>
  set(out, m[12], m[13], m[14]);

/** Column `index` (0–3) of a 4×4 matrix. */
export const setFromMatrixColumn = (out: Vector3, m: ReadonlyFloats, index: number): Vector3 =>
  fromArray(out, m, index * 4);

/** Column `index` (0–2) of a 3×3 matrix. */
export const setFromMatrix3Column = (out: Vector3, m: ReadonlyFloats, index: number): Vector3 =>
  fromArray(out, m, index * 3);

/** The scale along each axis of a 4×4 matrix: the lengths of its first three columns. */
export const setFromMatrixScale = (out: Vector3, m: ReadonlyFloats): Vector3 =>
  set(out, hypot3(m[0], m[1], m[2]), hypot3(m[4], m[5], m[6]), hypot3(m[8], m[9], m[10]));

/** Exact equality of the three components. */
export const equals = (a: ReadonlyFloats, b: ReadonlyFloats): boolean => equalsN(a, b, 3);

/** Whether every component differs by at most `epsilon`. */
export const approximatelyEquals = (
  a: ReadonlyFloats,
  b: ReadonlyFloats,
  epsilon = 1e-9,
): boolean =>
  Math.abs(a[0] - b[0]) <= epsilon &&
  Math.abs(a[1] - b[1]) <= epsilon &&
  Math.abs(a[2] - b[2]) <= epsilon;
