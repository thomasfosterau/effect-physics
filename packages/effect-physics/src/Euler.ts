/**
 * Euler angles, as three.js's `Euler`: rotations about x, y and z, in
 * radians, laid out `[x, y, z]`. The order the axes are applied in is passed
 * alongside (`"XYZ"` unless stated), so the angles fit the same storage as a
 * `Vector3`.
 */
import * as Schema from "effect/Schema";
import { alloc, type Floats, type Precision, type ReadonlyFloats } from "./Floats.ts";
import * as Matrix4 from "./Matrix4.ts";
import { clamp } from "./MathUtils.ts";
import * as Quaternion from "./Quaternion.ts";

/** Three angles, about x, y and z, at indices 0–2. */
export type Euler = Floats;

/** The order the three rotations are applied in, as three.js names them. */
export const EulerOrder = Schema.Literals(["XYZ", "YXZ", "ZXY", "ZYX", "YZX", "XZY"]);

/** The order the three rotations are applied in, as three.js names them. */
export type EulerOrder = typeof EulerOrder.Type;

/** Angles and their order as an immutable record, for APIs, messages and saves. */
export const Record = Schema.Struct({
  x: Schema.Finite,
  y: Schema.Finite,
  z: Schema.Finite,
  order: EulerOrder,
});

/** Angles and their order as an immutable record, for APIs, messages and saves. */
export type Record = typeof Record.Type;

/** New angles (`f64` unless stated). */
export const make = (xCoord = 0, yCoord = 0, zCoord = 0, precision: Precision = "f64"): Euler => {
  const out = alloc(3, precision);
  out[0] = xCoord;
  out[1] = yCoord;
  out[2] = zCoord;
  return out;
};

export const toRecord = (elements: ReadonlyFloats, order: EulerOrder = "XYZ"): Record => ({
  x: elements[0],
  y: elements[1],
  z: elements[2],
  order,
});

export const fromRecord = (out: Euler, result: Record): Euler => {
  out[0] = result.x;
  out[1] = result.y;
  out[2] = result.z;
  return out;
};

const set = (out: Euler, xCoord: number, yCoord: number, zCoord: number): Euler => {
  out[0] = xCoord;
  out[1] = yCoord;
  out[2] = zCoord;
  return out;
};

// Beyond this, the middle rotation is ±90° and the outer two share an axis (gimbal lock).
const notLocked = (vCoord: number) => Math.abs(vCoord) < 0.9999999;

/** The angles, in `order`, of the rotation in the upper 3×3 of an unscaled column-major 4×4 matrix. */
export const setFromRotationMatrix = (
  out: Euler,
  matrix: ReadonlyFloats,
  order: EulerOrder = "XYZ",
): Euler => {
  const m11 = matrix[0],
    m12 = matrix[4],
    m13 = matrix[8];
  const m21 = matrix[1],
    m22 = matrix[5],
    m23 = matrix[9];
  const m31 = matrix[2],
    m32 = matrix[6],
    m33 = matrix[10];
  switch (order) {
    case "XYZ":
      return notLocked(m13)
        ? set(out, Math.atan2(-m23, m33), Math.asin(clamp(m13, -1, 1)), Math.atan2(-m12, m11))
        : set(out, Math.atan2(m32, m22), Math.asin(clamp(m13, -1, 1)), 0);
    case "YXZ":
      return notLocked(m23)
        ? set(out, Math.asin(-clamp(m23, -1, 1)), Math.atan2(m13, m33), Math.atan2(m21, m22))
        : set(out, Math.asin(-clamp(m23, -1, 1)), Math.atan2(-m31, m11), 0);
    case "ZXY":
      return notLocked(m32)
        ? set(out, Math.asin(clamp(m32, -1, 1)), Math.atan2(-m31, m33), Math.atan2(-m12, m22))
        : set(out, Math.asin(clamp(m32, -1, 1)), 0, Math.atan2(m21, m11));
    case "ZYX":
      return notLocked(m31)
        ? set(out, Math.atan2(m32, m33), Math.asin(-clamp(m31, -1, 1)), Math.atan2(m21, m11))
        : set(out, 0, Math.asin(-clamp(m31, -1, 1)), Math.atan2(-m12, m22));
    case "YZX":
      return notLocked(m21)
        ? set(out, Math.atan2(-m23, m22), Math.atan2(-m31, m11), Math.asin(clamp(m21, -1, 1)))
        : set(out, 0, Math.atan2(m13, m33), Math.asin(clamp(m21, -1, 1)));
    case "XZY":
      return notLocked(m12)
        ? set(out, Math.atan2(m32, m22), Math.atan2(m13, m11), Math.asin(-clamp(m12, -1, 1)))
        : set(out, Math.atan2(-m23, m33), 0, Math.asin(-clamp(m12, -1, 1)));
  }
};

const _m = Matrix4.make();
const _q = Quaternion.make();

/** The angles, in `order`, of the rotation of a unit quaternion. */
export const setFromQuaternion = (
  out: Euler,
  quaternion: ReadonlyFloats,
  order: EulerOrder = "XYZ",
): Euler => setFromRotationMatrix(out, Matrix4.makeRotationFromQuaternion(_m, quaternion), order);

/** The same rotation as angles `elements` in order `from`, expressed in order `to`. */
export const reorder = (
  out: Euler,
  elements: ReadonlyFloats,
  from: EulerOrder,
  to: EulerOrder,
): Euler => setFromQuaternion(out, Quaternion.setFromEuler(_q, elements, from), to);
