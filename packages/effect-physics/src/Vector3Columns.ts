/**
 * Batch forms of `Vector3` over structure-of-arrays storage: one column each
 * for x, y and z, so a loop over thousands of vectors reads memory in order
 * and maps one-to-one onto a GPU storage buffer per component. Every
 * operation covers the first `count` rows (all of the first input's, unless
 * given) and may write into one of its inputs.
 */
import { alloc, type Column, type Floats, type Precision, type ReadonlyColumn } from "./Floats.ts";
import * as Vector3 from "./Vector3.ts";

/** Many vectors, one column per component. */
export interface Vector3Columns {
  readonly x: Column;
  readonly y: Column;
  readonly z: Column;
}

/** Many vectors, read only. */
export interface ReadonlyVector3Columns {
  readonly x: ReadonlyColumn;
  readonly y: ReadonlyColumn;
  readonly z: ReadonlyColumn;
}

/** `count` zero vectors (`f64` unless stated). */
export const make = (count: number, precision: Precision = "f64"): Vector3Columns => ({
  x: alloc(count, precision),
  y: alloc(count, precision),
  z: alloc(count, precision),
});

/** Row `index`, written into `out`. */
export const get = (out: Floats, columns: ReadonlyVector3Columns, index: number): Floats =>
  Vector3.set(out, columns.x[index], columns.y[index], columns.z[index]);

/** Writes `v` into row `index`. */
export const put = (columns: Vector3Columns, index: number, v: ArrayLike<number>): void => {
  columns.x[index] = v[0];
  columns.y[index] = v[1];
  columns.z[index] = v[2];
};

/** Reads `count` vectors from an interleaved `[x, y, z, x, y, z, …]` array. */
export const fromInterleaved = (
  out: Vector3Columns,
  array: ArrayLike<number>,
  count: number = Math.floor(array.length / 3),
): Vector3Columns => {
  for (let i = 0; i < count; i++) {
    out.x[i] = array[i * 3];
    out.y[i] = array[i * 3 + 1];
    out.z[i] = array[i * 3 + 2];
  }
  return out;
};

/** Writes `count` vectors into an interleaved `[x, y, z, x, y, z, …]` array. */
export const toInterleaved = <A extends Floats>(
  columns: ReadonlyVector3Columns,
  array: A,
  count: number = columns.x.length,
): A => {
  for (let i = 0; i < count; i++) {
    array[i * 3] = columns.x[i];
    array[i * 3 + 1] = columns.y[i];
    array[i * 3 + 2] = columns.z[i];
  }
  return array;
};

/** `a + b`, row by row. */
export const add = (
  out: Vector3Columns,
  a: ReadonlyVector3Columns,
  b: ReadonlyVector3Columns,
  count: number = a.x.length,
): Vector3Columns => {
  for (let i = 0; i < count; i++) {
    out.x[i] = a.x[i] + b.x[i];
    out.y[i] = a.y[i] + b.y[i];
    out.z[i] = a.z[i] + b.z[i];
  }
  return out;
};

/** `a − b`, row by row. */
export const sub = (
  out: Vector3Columns,
  a: ReadonlyVector3Columns,
  b: ReadonlyVector3Columns,
  count: number = a.x.length,
): Vector3Columns => {
  for (let i = 0; i < count; i++) {
    out.x[i] = a.x[i] - b.x[i];
    out.y[i] = a.y[i] - b.y[i];
    out.z[i] = a.z[i] - b.z[i];
  }
  return out;
};

/** Every row of `a` scaled by `s`. */
export const multiplyScalar = (
  out: Vector3Columns,
  a: ReadonlyVector3Columns,
  s: number,
  count: number = a.x.length,
): Vector3Columns => {
  for (let i = 0; i < count; i++) {
    out.x[i] = a.x[i] * s;
    out.y[i] = a.y[i] * s;
    out.z[i] = a.z[i] * s;
  }
  return out;
};

/** `a + b·s`, row by row: an explicit Euler step when `b` is a rate and `s` the time step. */
export const addScaledVector = (
  out: Vector3Columns,
  a: ReadonlyVector3Columns,
  b: ReadonlyVector3Columns,
  s: number,
  count: number = a.x.length,
): Vector3Columns => {
  for (let i = 0; i < count; i++) {
    out.x[i] = a.x[i] + b.x[i] * s;
    out.y[i] = a.y[i] + b.y[i] * s;
    out.z[i] = a.z[i] + b.z[i] * s;
  }
  return out;
};

/** Each row the point a fraction `t` of the way from `a` to `b`. */
export const lerp = (
  out: Vector3Columns,
  a: ReadonlyVector3Columns,
  b: ReadonlyVector3Columns,
  t: number,
  count: number = a.x.length,
): Vector3Columns => {
  for (let i = 0; i < count; i++) {
    const ax = a.x[i],
      ay = a.y[i],
      az = a.z[i];
    out.x[i] = ax + (b.x[i] - ax) * t;
    out.y[i] = ay + (b.y[i] - ay) * t;
    out.z[i] = az + (b.z[i] - az) * t;
  }
  return out;
};

/** `a × b`, row by row. */
export const cross = (
  out: Vector3Columns,
  a: ReadonlyVector3Columns,
  b: ReadonlyVector3Columns,
  count: number = a.x.length,
): Vector3Columns => {
  for (let i = 0; i < count; i++) {
    const ax = a.x[i],
      ay = a.y[i],
      az = a.z[i];
    const bx = b.x[i],
      by = b.y[i],
      bz = b.z[i];
    out.x[i] = ay * bz - az * by;
    out.y[i] = az * bx - ax * bz;
    out.z[i] = ax * by - ay * bx;
  }
  return out;
};

/** `a · b` for each row, written into one column. */
export const dot = <C extends Column>(
  out: C,
  a: ReadonlyVector3Columns,
  b: ReadonlyVector3Columns,
  count: number = a.x.length,
): C => {
  for (let i = 0; i < count; i++) out[i] = a.x[i] * b.x[i] + a.y[i] * b.y[i] + a.z[i] * b.z[i];
  return out;
};

/** The length of each row, written into one column. */
export const length = <C extends Column>(
  out: C,
  a: ReadonlyVector3Columns,
  count: number = a.x.length,
): C => {
  for (let i = 0; i < count; i++) {
    const x = a.x[i],
      y = a.y[i],
      z = a.z[i];
    out[i] = Math.sqrt(x * x + y * y + z * z);
  }
  return out;
};

/** Each row as a unit vector; zero rows stay zero. */
export const normalize = (
  out: Vector3Columns,
  a: ReadonlyVector3Columns,
  count: number = a.x.length,
): Vector3Columns => {
  for (let i = 0; i < count; i++) {
    const x = a.x[i],
      y = a.y[i],
      z = a.z[i];
    const k = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
    out.x[i] = x * k;
    out.y[i] = y * k;
    out.z[i] = z * k;
  }
  return out;
};

/** Each row as a point through a column-major 4×4 matrix, with the perspective divide. */
export const applyMatrix4 = (
  out: Vector3Columns,
  a: ReadonlyVector3Columns,
  m: ArrayLike<number>,
  count: number = a.x.length,
): Vector3Columns => {
  const m0 = m[0],
    m1 = m[1],
    m2 = m[2],
    m3 = m[3],
    m4 = m[4],
    m5 = m[5],
    m6 = m[6],
    m7 = m[7],
    m8 = m[8],
    m9 = m[9],
    m10 = m[10],
    m11 = m[11],
    m12 = m[12],
    m13 = m[13],
    m14 = m[14],
    m15 = m[15];
  for (let i = 0; i < count; i++) {
    const x = a.x[i],
      y = a.y[i],
      z = a.z[i];
    const w = 1 / (m3 * x + m7 * y + m11 * z + m15);
    out.x[i] = (m0 * x + m4 * y + m8 * z + m12) * w;
    out.y[i] = (m1 * x + m5 * y + m9 * z + m13) * w;
    out.z[i] = (m2 * x + m6 * y + m10 * z + m14) * w;
  }
  return out;
};

/** Each row through a column-major 3×3 matrix. */
export const applyMatrix3 = (
  out: Vector3Columns,
  a: ReadonlyVector3Columns,
  m: ArrayLike<number>,
  count: number = a.x.length,
): Vector3Columns => {
  const m0 = m[0],
    m1 = m[1],
    m2 = m[2],
    m3 = m[3],
    m4 = m[4],
    m5 = m[5],
    m6 = m[6],
    m7 = m[7],
    m8 = m[8];
  for (let i = 0; i < count; i++) {
    const x = a.x[i],
      y = a.y[i],
      z = a.z[i];
    out.x[i] = m0 * x + m3 * y + m6 * z;
    out.y[i] = m1 * x + m4 * y + m7 * z;
    out.z[i] = m2 * x + m5 * y + m8 * z;
  }
  return out;
};

/** Each row rotated by one unit quaternion (`[x, y, z, w]`). */
export const applyQuaternion = (
  out: Vector3Columns,
  a: ReadonlyVector3Columns,
  q: ArrayLike<number>,
  count: number = a.x.length,
): Vector3Columns => {
  const qx = q[0],
    qy = q[1],
    qz = q[2],
    qw = q[3];
  for (let i = 0; i < count; i++) {
    const vx = a.x[i],
      vy = a.y[i],
      vz = a.z[i];
    const tx = 2 * (qy * vz - qz * vy);
    const ty = 2 * (qz * vx - qx * vz);
    const tz = 2 * (qx * vy - qy * vx);
    out.x[i] = vx + qw * tx + qy * tz - qz * ty;
    out.y[i] = vy + qw * ty + qz * tx - qx * tz;
    out.z[i] = vz + qw * tz + qx * ty - qy * tx;
  }
  return out;
};
