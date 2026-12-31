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

export const clone = (matrix: ReadonlyFloats): Matrix3 => fromArray(alloc(9), matrix);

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
  for (let index = 0; index < 9; index++) out[index] = array[offset + index];
  return out;
};

export const copy = (out: Matrix3, matrix: ReadonlyFloats): Matrix3 => fromArray(out, matrix);

/** Writes the 9 elements, column-major, into `array` at `offset`. */
export const toArray = <A extends Floats>(matrix: ReadonlyFloats, array: A, offset = 0): A => {
  for (let index = 0; index < 9; index++) array[offset + index] = matrix[index];
  return array;
};

/** The upper 3×3 of a column-major 4×4 matrix. */
export const setFromMatrix4 = (out: Matrix3, matrix: ReadonlyFloats): Matrix3 =>
  set(
    out,
    matrix[0],
    matrix[4],
    matrix[8],
    matrix[1],
    matrix[5],
    matrix[9],
    matrix[2],
    matrix[6],
    matrix[10],
  );

/** `a·b`: `second` applied first, then `first`. */
export const multiply = (out: Matrix3, first: ReadonlyFloats, second: ReadonlyFloats): Matrix3 => {
  const a11 = first[0],
    a12 = first[3],
    a13 = first[6];
  const a21 = first[1],
    a22 = first[4],
    a23 = first[7];
  const a31 = first[2],
    a32 = first[5],
    a33 = first[8];
  const b11 = second[0],
    b12 = second[3],
    b13 = second[6];
  const b21 = second[1],
    b22 = second[4],
    b23 = second[7];
  const b31 = second[2],
    b32 = second[5],
    b33 = second[8];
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

export const multiplyScalar = (out: Matrix3, matrix: ReadonlyFloats, scale: number): Matrix3 => {
  for (let index = 0; index < 9; index++) out[index] = matrix[index] * scale;
  return out;
};

export const determinant = (matrix: ReadonlyFloats): number => {
  const first = matrix[0],
    second = matrix[1],
    third = matrix[2],
    distance = matrix[3],
    exponent = matrix[4],
    factor = matrix[5],
    gain = matrix[6],
    step = matrix[7],
    index = matrix[8];
  return (
    first * exponent * index -
    first * factor * step -
    second * distance * index +
    second * factor * gain +
    third * distance * step -
    third * exponent * gain
  );
};

/** The inverse of `matrix`, or all zeros when `matrix` is singular (as three.js). */
export const invert = (out: Matrix3, matrix: ReadonlyFloats): Matrix3 => {
  const n11 = matrix[0],
    n21 = matrix[1],
    n31 = matrix[2],
    n12 = matrix[3],
    n22 = matrix[4],
    n32 = matrix[5],
    n13 = matrix[6],
    n23 = matrix[7],
    n33 = matrix[8];
  const t11 = n33 * n22 - n32 * n23;
  const t12 = n32 * n13 - n33 * n12;
  const t13 = n23 * n12 - n22 * n13;
  const det = n11 * t11 + n21 * t12 + n31 * t13;
  if (det === 0) return set(out, 0, 0, 0, 0, 0, 0, 0, 0, 0);
  const quotient = 1 / det;
  out[0] = t11 * quotient;
  out[1] = (n31 * n23 - n33 * n21) * quotient;
  out[2] = (n32 * n21 - n31 * n22) * quotient;
  out[3] = t12 * quotient;
  out[4] = (n33 * n11 - n31 * n13) * quotient;
  out[5] = (n31 * n12 - n32 * n11) * quotient;
  out[6] = t13 * quotient;
  out[7] = (n21 * n13 - n23 * n11) * quotient;
  out[8] = (n22 * n11 - n21 * n12) * quotient;
  return out;
};

export const transpose = (out: Matrix3, matrix: ReadonlyFloats): Matrix3 =>
  set(
    out,
    matrix[0],
    matrix[1],
    matrix[2],
    matrix[3],
    matrix[4],
    matrix[5],
    matrix[6],
    matrix[7],
    matrix[8],
  );

/** The inverse transpose of a 4×4 matrix's upper 3×3: the matrix that transforms its normals. */
export const getNormalMatrix = (out: Matrix3, matrix: ReadonlyFloats): Matrix3 =>
  transpose(out, invert(out, setFromMatrix4(out, matrix)));

export const equals = (left: ReadonlyFloats, right: ReadonlyFloats): boolean =>
  equalsN(left, right, 9);
