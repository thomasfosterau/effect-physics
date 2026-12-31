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

/** Writes `vector` into row `index`. */
export const put = (columns: Vector3Columns, index: number, vector: ArrayLike<number>): void => {
  columns.x[index] = vector[0];
  columns.y[index] = vector[1];
  columns.z[index] = vector[2];
};

/** Reads `count` vectors from an interleaved `[x, y, z, x, y, z, …]` array. */
export const fromInterleaved = (
  out: Vector3Columns,
  array: ArrayLike<number>,
  count: number = Math.floor(array.length / 3),
): Vector3Columns => {
  for (let index = 0; index < count; index++) {
    out.x[index] = array[index * 3];
    out.y[index] = array[index * 3 + 1];
    out.z[index] = array[index * 3 + 2];
  }
  return out;
};

/** Writes `count` vectors into an interleaved `[x, y, z, x, y, z, …]` array. */
export const toInterleaved = <A extends Floats>(
  columns: ReadonlyVector3Columns,
  array: A,
  count: number = columns.x.length,
): A => {
  for (let index = 0; index < count; index++) {
    array[index * 3] = columns.x[index];
    array[index * 3 + 1] = columns.y[index];
    array[index * 3 + 2] = columns.z[index];
  }
  return array;
};

/** `a + b`, row by row. */
export const add = (
  out: Vector3Columns,
  firstReadonlyVector3Columns: ReadonlyVector3Columns,
  secondReadonlyVector3Columns: ReadonlyVector3Columns,
  count: number = firstReadonlyVector3Columns.x.length,
): Vector3Columns => {
  for (let index = 0; index < count; index++) {
    out.x[index] = firstReadonlyVector3Columns.x[index] + secondReadonlyVector3Columns.x[index];
    out.y[index] = firstReadonlyVector3Columns.y[index] + secondReadonlyVector3Columns.y[index];
    out.z[index] = firstReadonlyVector3Columns.z[index] + secondReadonlyVector3Columns.z[index];
  }
  return out;
};

/** `a − b`, row by row. */
export const sub = (
  out: Vector3Columns,
  firstReadonlyVector3Columns: ReadonlyVector3Columns,
  secondReadonlyVector3Columns: ReadonlyVector3Columns,
  count: number = firstReadonlyVector3Columns.x.length,
): Vector3Columns => {
  for (let index = 0; index < count; index++) {
    out.x[index] = firstReadonlyVector3Columns.x[index] - secondReadonlyVector3Columns.x[index];
    out.y[index] = firstReadonlyVector3Columns.y[index] - secondReadonlyVector3Columns.y[index];
    out.z[index] = firstReadonlyVector3Columns.z[index] - secondReadonlyVector3Columns.z[index];
  }
  return out;
};

/** Every row of `readonlyVector3Columns` scaled by `scale`. */
export const multiplyScalar = (
  out: Vector3Columns,
  readonlyVector3Columns: ReadonlyVector3Columns,
  scale: number,
  count: number = readonlyVector3Columns.x.length,
): Vector3Columns => {
  for (let index = 0; index < count; index++) {
    out.x[index] = readonlyVector3Columns.x[index] * scale;
    out.y[index] = readonlyVector3Columns.y[index] * scale;
    out.z[index] = readonlyVector3Columns.z[index] * scale;
  }
  return out;
};

/** `a + b·s`, row by row: an explicit Euler step when `secondReadonlyVector3Columns` is a rate and `scale` the time step. */
export const addScaledVector = (
  out: Vector3Columns,
  firstReadonlyVector3Columns: ReadonlyVector3Columns,
  secondReadonlyVector3Columns: ReadonlyVector3Columns,
  scale: number,
  count: number = firstReadonlyVector3Columns.x.length,
): Vector3Columns => {
  for (let index = 0; index < count; index++) {
    out.x[index] =
      firstReadonlyVector3Columns.x[index] + secondReadonlyVector3Columns.x[index] * scale;
    out.y[index] =
      firstReadonlyVector3Columns.y[index] + secondReadonlyVector3Columns.y[index] * scale;
    out.z[index] =
      firstReadonlyVector3Columns.z[index] + secondReadonlyVector3Columns.z[index] * scale;
  }
  return out;
};

/** Each row the point a fraction `time` of the way from `firstReadonlyVector3Columns` to `secondReadonlyVector3Columns`. */
export const lerp = (
  out: Vector3Columns,
  firstReadonlyVector3Columns: ReadonlyVector3Columns,
  secondReadonlyVector3Columns: ReadonlyVector3Columns,
  time: number,
  count: number = firstReadonlyVector3Columns.x.length,
): Vector3Columns => {
  for (let index = 0; index < count; index++) {
    const ax = firstReadonlyVector3Columns.x[index],
      ay = firstReadonlyVector3Columns.y[index],
      az = firstReadonlyVector3Columns.z[index];
    out.x[index] = ax + (secondReadonlyVector3Columns.x[index] - ax) * time;
    out.y[index] = ay + (secondReadonlyVector3Columns.y[index] - ay) * time;
    out.z[index] = az + (secondReadonlyVector3Columns.z[index] - az) * time;
  }
  return out;
};

/** `a × b`, row by row. */
export const cross = (
  out: Vector3Columns,
  firstReadonlyVector3Columns: ReadonlyVector3Columns,
  secondReadonlyVector3Columns: ReadonlyVector3Columns,
  count: number = firstReadonlyVector3Columns.x.length,
): Vector3Columns => {
  for (let index = 0; index < count; index++) {
    const ax = firstReadonlyVector3Columns.x[index],
      ay = firstReadonlyVector3Columns.y[index],
      az = firstReadonlyVector3Columns.z[index];
    const bx = secondReadonlyVector3Columns.x[index],
      by = secondReadonlyVector3Columns.y[index],
      bz = secondReadonlyVector3Columns.z[index];
    out.x[index] = ay * bz - az * by;
    out.y[index] = az * bx - ax * bz;
    out.z[index] = ax * by - ay * bx;
  }
  return out;
};

/** `a · b` for each row, written into one column. */
export const dot = <C extends Column>(
  out: C,
  firstReadonlyVector3Columns: ReadonlyVector3Columns,
  secondReadonlyVector3Columns: ReadonlyVector3Columns,
  count: number = firstReadonlyVector3Columns.x.length,
): C => {
  for (let index = 0; index < count; index++)
    out[index] =
      firstReadonlyVector3Columns.x[index] * secondReadonlyVector3Columns.x[index] +
      firstReadonlyVector3Columns.y[index] * secondReadonlyVector3Columns.y[index] +
      firstReadonlyVector3Columns.z[index] * secondReadonlyVector3Columns.z[index];
  return out;
};

/** The length of each row, written into one column. */
export const length = <C extends Column>(
  out: C,
  readonlyVector3Columns: ReadonlyVector3Columns,
  count: number = readonlyVector3Columns.x.length,
): C => {
  for (let index = 0; index < count; index++) {
    const xCoord = readonlyVector3Columns.x[index],
      yCoord = readonlyVector3Columns.y[index],
      zCoord = readonlyVector3Columns.z[index];
    out[index] = Math.sqrt(xCoord * xCoord + yCoord * yCoord + zCoord * zCoord);
  }
  return out;
};

/** Each row as a unit vector; zero rows stay zero. */
export const normalize = (
  out: Vector3Columns,
  readonlyVector3Columns: ReadonlyVector3Columns,
  count: number = readonlyVector3Columns.x.length,
): Vector3Columns => {
  for (let index = 0; index < count; index++) {
    const xCoord = readonlyVector3Columns.x[index],
      yCoord = readonlyVector3Columns.y[index],
      zCoord = readonlyVector3Columns.z[index];
    const quotient = 1 / (Math.sqrt(xCoord * xCoord + yCoord * yCoord + zCoord * zCoord) || 1);
    out.x[index] = xCoord * quotient;
    out.y[index] = yCoord * quotient;
    out.z[index] = zCoord * quotient;
  }
  return out;
};

/** Each row as a point through a column-major 4×4 matrix, with the perspective divide. */
export const applyMatrix4 = (
  out: Vector3Columns,
  readonlyVector3Columns: ReadonlyVector3Columns,
  matrix: ArrayLike<number>,
  count: number = readonlyVector3Columns.x.length,
): Vector3Columns => {
  const m0 = matrix[0],
    m1 = matrix[1],
    m2 = matrix[2],
    m3 = matrix[3],
    m4 = matrix[4],
    m5 = matrix[5],
    m6 = matrix[6],
    m7 = matrix[7],
    m8 = matrix[8],
    m9 = matrix[9],
    m10 = matrix[10],
    m11 = matrix[11],
    m12 = matrix[12],
    m13 = matrix[13],
    m14 = matrix[14],
    m15 = matrix[15];
  for (let index = 0; index < count; index++) {
    const xCoord = readonlyVector3Columns.x[index],
      yCoord = readonlyVector3Columns.y[index],
      zCoord = readonlyVector3Columns.z[index];
    const quotient = 1 / (m3 * xCoord + m7 * yCoord + m11 * zCoord + m15);
    out.x[index] = (m0 * xCoord + m4 * yCoord + m8 * zCoord + m12) * quotient;
    out.y[index] = (m1 * xCoord + m5 * yCoord + m9 * zCoord + m13) * quotient;
    out.z[index] = (m2 * xCoord + m6 * yCoord + m10 * zCoord + m14) * quotient;
  }
  return out;
};

/** Each row through a column-major 3×3 matrix. */
export const applyMatrix3 = (
  out: Vector3Columns,
  readonlyVector3Columns: ReadonlyVector3Columns,
  matrix: ArrayLike<number>,
  count: number = readonlyVector3Columns.x.length,
): Vector3Columns => {
  const m0 = matrix[0],
    m1 = matrix[1],
    m2 = matrix[2],
    m3 = matrix[3],
    m4 = matrix[4],
    m5 = matrix[5],
    m6 = matrix[6],
    m7 = matrix[7],
    m8 = matrix[8];
  for (let index = 0; index < count; index++) {
    const xCoord = readonlyVector3Columns.x[index],
      yCoord = readonlyVector3Columns.y[index],
      zCoord = readonlyVector3Columns.z[index];
    out.x[index] = m0 * xCoord + m3 * yCoord + m6 * zCoord;
    out.y[index] = m1 * xCoord + m4 * yCoord + m7 * zCoord;
    out.z[index] = m2 * xCoord + m5 * yCoord + m8 * zCoord;
  }
  return out;
};

/** Each row rotated by one unit quaternion (`[x, y, z, w]`). */
export const applyQuaternion = (
  out: Vector3Columns,
  readonlyVector3Columns: ReadonlyVector3Columns,
  quaternion: ArrayLike<number>,
  count: number = readonlyVector3Columns.x.length,
): Vector3Columns => {
  const qx = quaternion[0],
    qy = quaternion[1],
    qz = quaternion[2],
    qw = quaternion[3];
  for (let index = 0; index < count; index++) {
    const vx = readonlyVector3Columns.x[index],
      vy = readonlyVector3Columns.y[index],
      vz = readonlyVector3Columns.z[index];
    const tx = 2 * (qy * vz - qz * vy);
    const ty = 2 * (qz * vx - qx * vz);
    const tz = 2 * (qx * vy - qy * vx);
    out.x[index] = vx + qw * tx + qy * tz - qz * ty;
    out.y[index] = vy + qw * ty + qz * tx - qx * tz;
    out.z[index] = vz + qw * tz + qx * ty - qy * tx;
  }
  return out;
};
