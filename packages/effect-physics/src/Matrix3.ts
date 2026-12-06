/**
 * 3×3 matrices, as three.js's `Matrix3`, stored column-major in 9 numbers.
 * Operations write into `out` and return it; `out` may be one of the inputs.
 */
import {
  alloc,
  type Floats,
  type Precision,
  equals as equalsN,
  type ReadonlyFloats,
} from "./Floats.ts";

/** Nine numbers, column by column. */
export type Matrix3 = Floats;

/** A new identity matrix (`f64` unless stated). */
export const make = (precision: Precision = "f64"): Matrix3 => identity(alloc(9, precision));

export const clone = (m: ReadonlyFloats): Matrix3 => fromArray(alloc(9), m);

/** Sets every element; arguments are row by row, as written on paper. */
export const set = (
  out: Matrix3,
  n11: number,
  n12: number,
  n13: number,
  n21: number,
  n22: number,
  n23: number,
  n31: number,
  n32: number,
  n33: number,
): Matrix3 => {
  out[0] = n11;
  out[1] = n21;
  out[2] = n31;
  out[3] = n12;
  out[4] = n22;
  out[5] = n32;
  out[6] = n13;
  out[7] = n23;
  out[8] = n33;
  return out;
};

export const identity = (out: Matrix3): Matrix3 => set(out, 1, 0, 0, 0, 1, 0, 0, 0, 1);

/** Reads 9 elements, column-major, from `array` at `offset`. */
export const fromArray = (out: Matrix3, array: ReadonlyFloats, offset = 0): Matrix3 => {
  for (let i = 0; i < 9; i++) out[i] = array[offset + i];
  return out;
};

export const copy = (out: Matrix3, m: ReadonlyFloats): Matrix3 => fromArray(out, m);

/** Writes the 9 elements, column-major, into `array` at `offset`. */
export const toArray = <A extends Floats>(m: ReadonlyFloats, array: A, offset = 0): A => {
  for (let i = 0; i < 9; i++) array[offset + i] = m[i];
  return array;
};

/** The upper 3×3 of a column-major 4×4 matrix. */
export const setFromMatrix4 = (out: Matrix3, m: ReadonlyFloats): Matrix3 =>
  set(out, m[0], m[4], m[8], m[1], m[5], m[9], m[2], m[6], m[10]);

/** `a·b`: `b` applied first, then `a`. */
export const multiply = (out: Matrix3, a: ReadonlyFloats, b: ReadonlyFloats): Matrix3 => {
  const a11 = a[0],
    a12 = a[3],
    a13 = a[6];
  const a21 = a[1],
    a22 = a[4],
    a23 = a[7];
  const a31 = a[2],
    a32 = a[5],
    a33 = a[8];
  const b11 = b[0],
    b12 = b[3],
    b13 = b[6];
  const b21 = b[1],
    b22 = b[4],
    b23 = b[7];
  const b31 = b[2],
    b32 = b[5],
    b33 = b[8];
  out[0] = a11 * b11 + a12 * b21 + a13 * b31;
  out[3] = a11 * b12 + a12 * b22 + a13 * b32;
  out[6] = a11 * b13 + a12 * b23 + a13 * b33;
  out[1] = a21 * b11 + a22 * b21 + a23 * b31;
  out[4] = a21 * b12 + a22 * b22 + a23 * b32;
  out[7] = a21 * b13 + a22 * b23 + a23 * b33;
  out[2] = a31 * b11 + a32 * b21 + a33 * b31;
  out[5] = a31 * b12 + a32 * b22 + a33 * b32;
  out[8] = a31 * b13 + a32 * b23 + a33 * b33;
  return out;
};

export const multiplyScalar = (out: Matrix3, m: ReadonlyFloats, s: number): Matrix3 => {
  for (let i = 0; i < 9; i++) out[i] = m[i] * s;
  return out;
};

export const determinant = (m: ReadonlyFloats): number => {
  const a = m[0],
    b = m[1],
    c = m[2],
    d = m[3],
    e = m[4],
    f = m[5],
    g = m[6],
    h = m[7],
    i = m[8];
  return a * e * i - a * f * h - b * d * i + b * f * g + c * d * h - c * e * g;
};

/** The inverse of `m`, or all zeros when `m` is singular (as three.js). */
export const invert = (out: Matrix3, m: ReadonlyFloats): Matrix3 => {
  const n11 = m[0],
    n21 = m[1],
    n31 = m[2],
    n12 = m[3],
    n22 = m[4],
    n32 = m[5],
    n13 = m[6],
    n23 = m[7],
    n33 = m[8];
  const t11 = n33 * n22 - n32 * n23;
  const t12 = n32 * n13 - n33 * n12;
  const t13 = n23 * n12 - n22 * n13;
  const det = n11 * t11 + n21 * t12 + n31 * t13;
  if (det === 0) return set(out, 0, 0, 0, 0, 0, 0, 0, 0, 0);
  const k = 1 / det;
  out[0] = t11 * k;
  out[1] = (n31 * n23 - n33 * n21) * k;
  out[2] = (n32 * n21 - n31 * n22) * k;
  out[3] = t12 * k;
  out[4] = (n33 * n11 - n31 * n13) * k;
  out[5] = (n31 * n12 - n32 * n11) * k;
  out[6] = t13 * k;
  out[7] = (n21 * n13 - n23 * n11) * k;
  out[8] = (n22 * n11 - n21 * n12) * k;
  return out;
};

export const transpose = (out: Matrix3, m: ReadonlyFloats): Matrix3 =>
  set(out, m[0], m[1], m[2], m[3], m[4], m[5], m[6], m[7], m[8]);

/** The inverse transpose of a 4×4 matrix's upper 3×3: the matrix that transforms its normals. */
export const getNormalMatrix = (out: Matrix3, m: ReadonlyFloats): Matrix3 =>
  transpose(out, invert(out, setFromMatrix4(out, m)));

export const equals = (a: ReadonlyFloats, b: ReadonlyFloats): boolean => equalsN(a, b, 9);
