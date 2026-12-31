/**
 * Quaternions for rotations, as three.js's `Quaternion`, laid out
 * `[x, y, z, w]` like WGSL's `vec4`. Operations write into `out` and return it;
 * `out` may be one of the inputs.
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
import { clamp } from "./MathUtils.ts";

/** Four numbers, x, y, z and w, at indices 0–3. */
export type Quaternion = Floats;

/** A quaternion as an immutable record, for APIs, messages and saves. */
export const Record = Schema.Struct({
  x: Schema.Finite,
  y: Schema.Finite,
  z: Schema.Finite,
  w: Schema.Finite,
});

/** A quaternion as an immutable record, for APIs, messages and saves. */
export type Record = typeof Record.Type;

/** A new quaternion, the identity unless given components (`f64` unless stated). */
export const make = (
  xCoord = 0,
  yCoord = 0,
  zCoord = 0,
  wCoord = 1,
  precision: Precision = "f64",
): Quaternion => set(alloc(4, precision), xCoord, yCoord, zCoord, wCoord);

export const clone = (quaternion: ReadonlyFloats): Quaternion =>
  make(quaternion[0], quaternion[1], quaternion[2], quaternion[3]);

export const set = (
  out: Quaternion,
  xCoord: number,
  yCoord: number,
  zCoord: number,
  wCoord: number,
): Quaternion => {
  out[0] = xCoord;
  out[1] = yCoord;
  out[2] = zCoord;
  out[3] = wCoord;
  return out;
};

export const copy = (out: Quaternion, quaternion: ReadonlyFloats): Quaternion =>
  set(out, quaternion[0], quaternion[1], quaternion[2], quaternion[3]);

export const identity = (out: Quaternion): Quaternion => set(out, 0, 0, 0, 1);

export const fromArray = (out: Quaternion, array: ReadonlyFloats, offset = 0): Quaternion =>
  set(out, array[offset], array[offset + 1], array[offset + 2], array[offset + 3]);

export const toArray = <A extends Floats>(quaternion: ReadonlyFloats, array: A, offset = 0): A => {
  array[offset] = quaternion[0];
  array[offset + 1] = quaternion[1];
  array[offset + 2] = quaternion[2];
  array[offset + 3] = quaternion[3];
  return array;
};

export const toRecord = (quaternion: ReadonlyFloats): Record => ({
  x: quaternion[0],
  y: quaternion[1],
  z: quaternion[2],
  w: quaternion[3],
});

export const fromRecord = (out: Quaternion, result: Record): Quaternion =>
  set(out, result.x, result.y, result.z, result.w);

/** The rotation of Euler angles `elements` (`[x, y, z]`, radians) applied in `order`. */
export const setFromEuler = (
  out: Quaternion,
  elements: ReadonlyFloats,
  order: EulerOrder = "XYZ",
): Quaternion => {
  const c1 = Math.cos(elements[0] / 2),
    c2 = Math.cos(elements[1] / 2),
    c3 = Math.cos(elements[2] / 2);
  const s1 = Math.sin(elements[0] / 2),
    s2 = Math.sin(elements[1] / 2),
    s3 = Math.sin(elements[2] / 2);
  switch (order) {
    case "XYZ":
      return set(
        out,
        s1 * c2 * c3 + c1 * s2 * s3,
        c1 * s2 * c3 - s1 * c2 * s3,
        c1 * c2 * s3 + s1 * s2 * c3,
        c1 * c2 * c3 - s1 * s2 * s3,
      );
    case "YXZ":
      return set(
        out,
        s1 * c2 * c3 + c1 * s2 * s3,
        c1 * s2 * c3 - s1 * c2 * s3,
        c1 * c2 * s3 - s1 * s2 * c3,
        c1 * c2 * c3 + s1 * s2 * s3,
      );
    case "ZXY":
      return set(
        out,
        s1 * c2 * c3 - c1 * s2 * s3,
        c1 * s2 * c3 + s1 * c2 * s3,
        c1 * c2 * s3 + s1 * s2 * c3,
        c1 * c2 * c3 - s1 * s2 * s3,
      );
    case "ZYX":
      return set(
        out,
        s1 * c2 * c3 - c1 * s2 * s3,
        c1 * s2 * c3 + s1 * c2 * s3,
        c1 * c2 * s3 - s1 * s2 * c3,
        c1 * c2 * c3 + s1 * s2 * s3,
      );
    case "YZX":
      return set(
        out,
        s1 * c2 * c3 + c1 * s2 * s3,
        c1 * s2 * c3 + s1 * c2 * s3,
        c1 * c2 * s3 - s1 * s2 * c3,
        c1 * c2 * c3 - s1 * s2 * s3,
      );
    case "XZY":
      return set(
        out,
        s1 * c2 * c3 - c1 * s2 * s3,
        c1 * s2 * c3 - s1 * c2 * s3,
        c1 * c2 * s3 + s1 * s2 * c3,
        c1 * c2 * c3 + s1 * s2 * s3,
      );
  }
};

/** The rotation of `angle` radians about the unit `axis`. */
export const setFromAxisAngle = (
  out: Quaternion,
  axis: ReadonlyFloats,
  angle: number,
): Quaternion => {
  const sine = Math.sin(angle / 2);
  return set(out, axis[0] * sine, axis[1] * sine, axis[2] * sine, Math.cos(angle / 2));
};

/** The rotation in the upper 3×3 of a column-major 4×4 matrix, which must be unscaled. */
export const setFromRotationMatrix = (out: Quaternion, matrix: ReadonlyFloats): Quaternion => {
  const m11 = matrix[0],
    m12 = matrix[4],
    m13 = matrix[8];
  const m21 = matrix[1],
    m22 = matrix[5],
    m23 = matrix[9];
  const m31 = matrix[2],
    m32 = matrix[6],
    m33 = matrix[10];
  const trace = m11 + m22 + m33;
  if (trace > 0) {
    const quotient = 0.5 / Math.sqrt(trace + 1);
    return set(
      out,
      (m32 - m23) * quotient,
      (m13 - m31) * quotient,
      (m21 - m12) * quotient,
      0.25 / quotient,
    );
  }
  if (m11 > m22 && m11 > m33) {
    const scale = 2 * Math.sqrt(1 + m11 - m22 - m33);
    return set(out, 0.25 * scale, (m12 + m21) / scale, (m13 + m31) / scale, (m32 - m23) / scale);
  }
  if (m22 > m33) {
    const scale = 2 * Math.sqrt(1 + m22 - m11 - m33);
    return set(out, (m12 + m21) / scale, 0.25 * scale, (m23 + m32) / scale, (m13 - m31) / scale);
  }
  const product = 2 * Math.sqrt(1 + m33 - m11 - m22);
  return set(
    out,
    (m13 + m31) / product,
    (m23 + m32) / product,
    0.25 * product,
    (m21 - m12) / product,
  );
};

/** The shortest rotation taking unit vector `from` onto unit vector `to`. */
export const setFromUnitVectors = (
  out: Quaternion,
  from: ReadonlyFloats,
  to: ReadonlyFloats,
): Quaternion => {
  const fx = from[0],
    fy = from[1],
    fz = from[2];
  const tx = to[0],
    ty = to[1],
    tz = to[2];
  const sum = fx * tx + fy * ty + fz * tz + 1;
  if (sum < 1e-8)
    // Opposite: a half turn about any perpendicular axis.
    return normalize(
      out,
      Math.abs(fx) > Math.abs(fz) ? set(out, -fy, fx, 0, 0) : set(out, 0, -fz, fy, 0),
    );
  return normalize(out, set(out, fy * tz - fz * ty, fz * tx - fx * tz, fx * ty - fy * tx, sum));
};

export const dot = (left: ReadonlyFloats, right: ReadonlyFloats): number =>
  left[0] * right[0] + left[1] * right[1] + left[2] * right[2] + left[3] * right[3];

export const lengthSq = (quaternion: ReadonlyFloats): number => dot(quaternion, quaternion);

export const length = (quaternion: ReadonlyFloats): number => Math.sqrt(lengthSq(quaternion));

/** `quaternion` scaled to unit length, or the identity when `quaternion` is zero. */
export const normalize = (out: Quaternion, quaternion: ReadonlyFloats): Quaternion => {
  const lengthValue = length(quaternion);
  if (lengthValue === 0) return identity(out);
  const quotient = 1 / lengthValue;
  return set(
    out,
    quaternion[0] * quotient,
    quaternion[1] * quotient,
    quaternion[2] * quotient,
    quaternion[3] * quotient,
  );
};

/** The conjugate: the inverse of a unit quaternion. */
export const conjugate = (out: Quaternion, quaternion: ReadonlyFloats): Quaternion =>
  set(out, -quaternion[0], -quaternion[1], -quaternion[2], quaternion[3]);

/** The inverse rotation (of a unit quaternion, as three.js). */
export const invert = conjugate;

/** The angle between two unit quaternions' rotations, in radians. */
export const angleTo = (left: ReadonlyFloats, right: ReadonlyFloats): number =>
  2 * Math.acos(Math.abs(clamp(dot(left, right), -1, 1)));

/** `a·b`: the rotation `second` followed by `first` (three.js's `multiplyQuaternions`). */
export const multiply = (
  out: Quaternion,
  first: ReadonlyFloats,
  second: ReadonlyFloats,
): Quaternion => {
  const ax = first[0],
    ay = first[1],
    az = first[2],
    aw = first[3];
  const bx = second[0],
    by = second[1],
    bz = second[2],
    bw = second[3];
  return set(
    out,
    ax * bw + aw * bx + ay * bz - az * by,
    ay * bw + aw * by + az * bx - ax * bz,
    az * bw + aw * bz + ax * by - ay * bx,
    aw * bw - ax * bx - ay * by - az * bz,
  );
};

/**
 * Spherical interpolation from `first` to `second` by `time`, along the shorter arc
 * (three.js's `slerpQuaternions`). Rotations less than about 3.6° apart are
 * interpolated linearly and renormalised, which is indistinguishable and stable.
 */
export const slerp = (
  out: Quaternion,
  first: ReadonlyFloats,
  second: ReadonlyFloats,
  time: number,
): Quaternion => {
  const ax = first[0],
    ay = first[1],
    az = first[2],
    aw = first[3];
  let bx = second[0],
    by = second[1],
    bz = second[2],
    bw = second[3];
  let cos = ax * bx + ay * by + az * bz + aw * bw;
  if (cos < 0) {
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
    cos = -cos;
  }
  if (cos >= 0.9995) {
    const difference = 1 - time;
    return normalize(
      out,
      set(
        out,
        ax * difference + bx * time,
        ay * difference + by * time,
        az * difference + bz * time,
        aw * difference + bw * time,
      ),
    );
  }
  const theta = Math.acos(cos);
  const sin = Math.sin(theta);
  const ka = Math.sin((1 - time) * theta) / sin;
  const kb = Math.sin(time * theta) / sin;
  return set(out, ax * ka + bx * kb, ay * ka + by * kb, az * ka + bz * kb, aw * ka + bw * kb);
};

/** `first` turned towards `second` by at most `step` radians. */
export const rotateTowards = (
  out: Quaternion,
  first: ReadonlyFloats,
  second: ReadonlyFloats,
  step: number,
): Quaternion => {
  const angle = angleTo(first, second);
  return angle === 0 ? copy(out, first) : slerp(out, first, second, Math.min(1, step / angle));
};

/**
 * `quaternion` turned by the angular velocity `omega` (radians per second, about the
 * frame `quaternion` maps into) for `dt` seconds, renormalised.
 */
export const integrate = (
  out: Quaternion,
  quaternion: ReadonlyFloats,
  omega: ReadonlyFloats,
  dt: number,
): Quaternion => {
  const wx = omega[0],
    wy = omega[1],
    wz = omega[2];
  const rate = Math.sqrt(wx * wx + wy * wy + wz * wz);
  const angle = rate * dt;
  if (angle < 1e-12) return copy(out, quaternion);
  const quotient = Math.sin(angle / 2) / rate;
  const qx = quaternion[0],
    qy = quaternion[1],
    qz = quaternion[2],
    qw = quaternion[3];
  const dx = wx * quotient,
    dy = wy * quotient,
    dz = wz * quotient,
    dw = Math.cos(angle / 2);
  return normalize(
    out,
    set(
      out,
      dx * qw + dw * qx + dy * qz - dz * qy,
      dy * qw + dw * qy + dz * qx - dx * qz,
      dz * qw + dw * qz + dx * qy - dy * qx,
      dw * qw - dx * qx - dy * qy - dz * qz,
    ),
  );
};

export const equals = (left: ReadonlyFloats, right: ReadonlyFloats): boolean =>
  equalsN(left, right, 4);
