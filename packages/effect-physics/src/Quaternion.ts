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
export const make = (x = 0, y = 0, z = 0, w = 1, precision: Precision = "f64"): Quaternion =>
  set(alloc(4, precision), x, y, z, w);

export const clone = (q: ReadonlyFloats): Quaternion => make(q[0], q[1], q[2], q[3]);

export const set = (out: Quaternion, x: number, y: number, z: number, w: number): Quaternion => {
  out[0] = x;
  out[1] = y;
  out[2] = z;
  out[3] = w;
  return out;
};

export const copy = (out: Quaternion, q: ReadonlyFloats): Quaternion =>
  set(out, q[0], q[1], q[2], q[3]);

export const identity = (out: Quaternion): Quaternion => set(out, 0, 0, 0, 1);

export const fromArray = (out: Quaternion, array: ReadonlyFloats, offset = 0): Quaternion =>
  set(out, array[offset], array[offset + 1], array[offset + 2], array[offset + 3]);

export const toArray = <A extends Floats>(q: ReadonlyFloats, array: A, offset = 0): A => {
  array[offset] = q[0];
  array[offset + 1] = q[1];
  array[offset + 2] = q[2];
  array[offset + 3] = q[3];
  return array;
};

export const toRecord = (q: ReadonlyFloats): Record => ({ x: q[0], y: q[1], z: q[2], w: q[3] });

export const fromRecord = (out: Quaternion, r: Record): Quaternion => set(out, r.x, r.y, r.z, r.w);

/** The rotation of Euler angles `e` (`[x, y, z]`, radians) applied in `order`. */
export const setFromEuler = (
  out: Quaternion,
  e: ReadonlyFloats,
  order: EulerOrder = "XYZ",
): Quaternion => {
  const c1 = Math.cos(e[0] / 2),
    c2 = Math.cos(e[1] / 2),
    c3 = Math.cos(e[2] / 2);
  const s1 = Math.sin(e[0] / 2),
    s2 = Math.sin(e[1] / 2),
    s3 = Math.sin(e[2] / 2);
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
  const s = Math.sin(angle / 2);
  return set(out, axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2));
};

/** The rotation in the upper 3×3 of a column-major 4×4 matrix, which must be unscaled. */
export const setFromRotationMatrix = (out: Quaternion, m: ReadonlyFloats): Quaternion => {
  const m11 = m[0],
    m12 = m[4],
    m13 = m[8];
  const m21 = m[1],
    m22 = m[5],
    m23 = m[9];
  const m31 = m[2],
    m32 = m[6],
    m33 = m[10];
  const trace = m11 + m22 + m33;
  if (trace > 0) {
    const s = 0.5 / Math.sqrt(trace + 1);
    return set(out, (m32 - m23) * s, (m13 - m31) * s, (m21 - m12) * s, 0.25 / s);
  }
  if (m11 > m22 && m11 > m33) {
    const s = 2 * Math.sqrt(1 + m11 - m22 - m33);
    return set(out, 0.25 * s, (m12 + m21) / s, (m13 + m31) / s, (m32 - m23) / s);
  }
  if (m22 > m33) {
    const s = 2 * Math.sqrt(1 + m22 - m11 - m33);
    return set(out, (m12 + m21) / s, 0.25 * s, (m23 + m32) / s, (m13 - m31) / s);
  }
  const s = 2 * Math.sqrt(1 + m33 - m11 - m22);
  return set(out, (m13 + m31) / s, (m23 + m32) / s, 0.25 * s, (m21 - m12) / s);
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
  const r = fx * tx + fy * ty + fz * tz + 1;
  if (r < 1e-8)
    // Opposite: a half turn about any perpendicular axis.
    return normalize(
      out,
      Math.abs(fx) > Math.abs(fz) ? set(out, -fy, fx, 0, 0) : set(out, 0, -fz, fy, 0),
    );
  return normalize(out, set(out, fy * tz - fz * ty, fz * tx - fx * tz, fx * ty - fy * tx, r));
};

export const dot = (a: ReadonlyFloats, b: ReadonlyFloats): number =>
  a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];

export const lengthSq = (q: ReadonlyFloats): number => dot(q, q);

export const length = (q: ReadonlyFloats): number => Math.sqrt(lengthSq(q));

/** `q` scaled to unit length, or the identity when `q` is zero. */
export const normalize = (out: Quaternion, q: ReadonlyFloats): Quaternion => {
  const l = length(q);
  if (l === 0) return identity(out);
  const k = 1 / l;
  return set(out, q[0] * k, q[1] * k, q[2] * k, q[3] * k);
};

/** The conjugate: the inverse of a unit quaternion. */
export const conjugate = (out: Quaternion, q: ReadonlyFloats): Quaternion =>
  set(out, -q[0], -q[1], -q[2], q[3]);

/** The inverse rotation (of a unit quaternion, as three.js). */
export const invert = conjugate;

/** The angle between two unit quaternions' rotations, in radians. */
export const angleTo = (a: ReadonlyFloats, b: ReadonlyFloats): number =>
  2 * Math.acos(Math.abs(clamp(dot(a, b), -1, 1)));

/** `a·b`: the rotation `b` followed by `a` (three.js's `multiplyQuaternions`). */
export const multiply = (out: Quaternion, a: ReadonlyFloats, b: ReadonlyFloats): Quaternion => {
  const ax = a[0],
    ay = a[1],
    az = a[2],
    aw = a[3];
  const bx = b[0],
    by = b[1],
    bz = b[2],
    bw = b[3];
  return set(
    out,
    ax * bw + aw * bx + ay * bz - az * by,
    ay * bw + aw * by + az * bx - ax * bz,
    az * bw + aw * bz + ax * by - ay * bx,
    aw * bw - ax * bx - ay * by - az * bz,
  );
};

/**
 * Spherical interpolation from `a` to `b` by `t`, along the shorter arc
 * (three.js's `slerpQuaternions`). Rotations less than about 3.6° apart are
 * interpolated linearly and renormalised, which is indistinguishable and stable.
 */
export const slerp = (
  out: Quaternion,
  a: ReadonlyFloats,
  b: ReadonlyFloats,
  t: number,
): Quaternion => {
  const ax = a[0],
    ay = a[1],
    az = a[2],
    aw = a[3];
  let bx = b[0],
    by = b[1],
    bz = b[2],
    bw = b[3];
  let cos = ax * bx + ay * by + az * bz + aw * bw;
  if (cos < 0) {
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
    cos = -cos;
  }
  if (cos >= 0.9995) {
    const s = 1 - t;
    return normalize(
      out,
      set(out, ax * s + bx * t, ay * s + by * t, az * s + bz * t, aw * s + bw * t),
    );
  }
  const theta = Math.acos(cos);
  const sin = Math.sin(theta);
  const ka = Math.sin((1 - t) * theta) / sin;
  const kb = Math.sin(t * theta) / sin;
  return set(out, ax * ka + bx * kb, ay * ka + by * kb, az * ka + bz * kb, aw * ka + bw * kb);
};

/** `a` turned towards `b` by at most `step` radians. */
export const rotateTowards = (
  out: Quaternion,
  a: ReadonlyFloats,
  b: ReadonlyFloats,
  step: number,
): Quaternion => {
  const angle = angleTo(a, b);
  return angle === 0 ? copy(out, a) : slerp(out, a, b, Math.min(1, step / angle));
};

/**
 * `q` turned by the angular velocity `omega` (radians per second, about the
 * frame `q` maps into) for `dt` seconds, renormalised.
 */
export const integrate = (
  out: Quaternion,
  q: ReadonlyFloats,
  omega: ReadonlyFloats,
  dt: number,
): Quaternion => {
  const wx = omega[0],
    wy = omega[1],
    wz = omega[2];
  const rate = Math.sqrt(wx * wx + wy * wy + wz * wz);
  const angle = rate * dt;
  if (angle < 1e-12) return copy(out, q);
  const s = Math.sin(angle / 2) / rate;
  const qx = q[0],
    qy = q[1],
    qz = q[2],
    qw = q[3];
  const dx = wx * s,
    dy = wy * s,
    dz = wz * s,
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

export const equals = (a: ReadonlyFloats, b: ReadonlyFloats): boolean => equalsN(a, b, 4);
