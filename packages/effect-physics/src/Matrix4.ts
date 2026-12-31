/**
 * 4×4 matrices, as three.js's `Matrix4`, stored column-major in 16 numbers
 * (as WGSL and GLSL read them). Operations write into `out` and return it;
 * `out` may be one of the inputs.
 */
import type { EulerOrder } from "./Euler.ts";
import {
  alloc,
  type Floats,
  type Precision,
  equals as equalsN,
  type ReadonlyFloats,
} from "./Floats.ts";
import * as Quaternion from "./Quaternion.ts";
import { hypot3 } from "./internal/hypot.ts";

/** Sixteen numbers, column by column. */
export type Matrix4 = Floats;

/** Depth 0–1 in clip space, as WebGPU, Metal and Direct3D. */
export const WebGPUCoordinateSystem = 2001;

/** Depth −1–1 in clip space, as WebGL and OpenGL. */
export const WebGLCoordinateSystem = 2000;

/** Which clip-space depth range a projection targets. */
export type CoordinateSystem = typeof WebGPUCoordinateSystem | typeof WebGLCoordinateSystem;

/** A new identity matrix (`f64` unless stated). */
export const make = (precision: Precision = "f64"): Matrix4 => identity(alloc(16, precision));

export const clone = (matrix: ReadonlyFloats): Matrix4 => fromArray(alloc(16), matrix);

/** Sets every element; arguments are row by row, as written on paper. */
export const set = (
  out: Matrix4,
  n11: number,
  n12: number,
  n13: number,
  n14: number,
  n21: number,
  n22: number,
  n23: number,
  n24: number,
  n31: number,
  n32: number,
  n33: number,
  n34: number,
  n41: number,
  n42: number,
  n43: number,
  n44: number,
): Matrix4 => {
  out[0] = n11;
  out[4] = n12;
  out[8] = n13;
  out[12] = n14;
  out[1] = n21;
  out[5] = n22;
  out[9] = n23;
  out[13] = n24;
  out[2] = n31;
  out[6] = n32;
  out[10] = n33;
  out[14] = n34;
  out[3] = n41;
  out[7] = n42;
  out[11] = n43;
  out[15] = n44;
  return out;
};

export const identity = (out: Matrix4): Matrix4 =>
  set(out, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);

/** Reads 16 elements, column-major, from `array` at `offset`. */
export const fromArray = (out: Matrix4, array: ReadonlyFloats, offset = 0): Matrix4 => {
  for (let index = 0; index < 16; index++) out[index] = array[offset + index];
  return out;
};

export const copy = (out: Matrix4, matrix: ReadonlyFloats): Matrix4 => fromArray(out, matrix);

/** Writes the 16 elements, column-major, into `array` at `offset`. */
export const toArray = <A extends Floats>(matrix: ReadonlyFloats, array: A, offset = 0): A => {
  for (let index = 0; index < 16; index++) array[offset + index] = matrix[index];
  return array;
};

/** Copies only the translation of `matrix` into `out`. */
export const copyPosition = (out: Matrix4, matrix: ReadonlyFloats): Matrix4 => {
  out[12] = matrix[12];
  out[13] = matrix[13];
  out[14] = matrix[14];
  return out;
};

/** Sets only the translation of `out`. */
export const setPosition = (
  out: Matrix4,
  xCoord: number,
  yCoord: number,
  zCoord: number,
): Matrix4 => {
  out[12] = xCoord;
  out[13] = yCoord;
  out[14] = zCoord;
  return out;
};

/** Writes the first three columns of `matrix` into the three axes. */
export const extractBasis = (
  matrix: ReadonlyFloats,
  xAxis: Floats,
  yAxis: Floats,
  zAxis: Floats,
): void => {
  xAxis[0] = matrix[0];
  xAxis[1] = matrix[1];
  xAxis[2] = matrix[2];
  yAxis[0] = matrix[4];
  yAxis[1] = matrix[5];
  yAxis[2] = matrix[6];
  zAxis[0] = matrix[8];
  zAxis[1] = matrix[9];
  zAxis[2] = matrix[10];
};

/** The matrix whose first three columns are the given axes. */
export const makeBasis = (
  out: Matrix4,
  xAxis: ReadonlyFloats,
  yAxis: ReadonlyFloats,
  zAxis: ReadonlyFloats,
): Matrix4 =>
  set(
    out,
    xAxis[0],
    yAxis[0],
    zAxis[0],
    0,
    xAxis[1],
    yAxis[1],
    zAxis[1],
    0,
    xAxis[2],
    yAxis[2],
    zAxis[2],
    0,
    0,
    0,
    0,
    1,
  );

/** The rotation part of `matrix`, with its scale divided out and no translation. */
export const extractRotation = (out: Matrix4, matrix: ReadonlyFloats): Matrix4 => {
  const sx = 1 / hypot3(matrix[0], matrix[1], matrix[2]);
  const sy = 1 / hypot3(matrix[4], matrix[5], matrix[6]);
  const sz = 1 / hypot3(matrix[8], matrix[9], matrix[10]);
  return set(
    out,
    matrix[0] * sx,
    matrix[4] * sy,
    matrix[8] * sz,
    0,
    matrix[1] * sx,
    matrix[5] * sy,
    matrix[9] * sz,
    0,
    matrix[2] * sx,
    matrix[6] * sy,
    matrix[10] * sz,
    0,
    0,
    0,
    0,
    1,
  );
};

const rotation = (
  out: Matrix4,
  r11: number,
  r12: number,
  r13: number,
  r21: number,
  r22: number,
  r23: number,
  r31: number,
  r32: number,
  r33: number,
): Matrix4 => set(out, r11, r12, r13, 0, r21, r22, r23, 0, r31, r32, r33, 0, 0, 0, 0, 1);

/** The rotation of Euler angles `elements` (`[x, y, z]`) applied in `order`. */
export const makeRotationFromEuler = (
  out: Matrix4,
  elements: ReadonlyFloats,
  order: EulerOrder = "XYZ",
): Matrix4 => {
  const firstCosine = Math.cos(elements[0]),
    firstSine = Math.sin(elements[0]);
  const secondCosine = Math.cos(elements[1]),
    secondSine = Math.sin(elements[1]);
  const ee = Math.cos(elements[2]),
    thirdSine = Math.sin(elements[2]);
  switch (order) {
    case "XYZ": {
      const ae = firstCosine * ee,
        af = firstCosine * thirdSine,
        be = firstSine * ee,
        bf = firstSine * thirdSine;
      return rotation(
        out,
        secondCosine * ee,
        -secondCosine * thirdSine,
        secondSine,
        af + be * secondSine,
        ae - bf * secondSine,
        -firstSine * secondCosine,
        bf - ae * secondSine,
        be + af * secondSine,
        firstCosine * secondCosine,
      );
    }
    case "YXZ": {
      const ce = secondCosine * ee,
        cf = secondCosine * thirdSine,
        de = secondSine * ee,
        df = secondSine * thirdSine;
      return rotation(
        out,
        ce + df * firstSine,
        de * firstSine - cf,
        firstCosine * secondSine,
        firstCosine * thirdSine,
        firstCosine * ee,
        -firstSine,
        cf * firstSine - de,
        df + ce * firstSine,
        firstCosine * secondCosine,
      );
    }
    case "ZXY": {
      const ce = secondCosine * ee,
        cf = secondCosine * thirdSine,
        de = secondSine * ee,
        df = secondSine * thirdSine;
      return rotation(
        out,
        ce - df * firstSine,
        -firstCosine * thirdSine,
        de + cf * firstSine,
        cf + de * firstSine,
        firstCosine * ee,
        df - ce * firstSine,
        -firstCosine * secondSine,
        firstSine,
        firstCosine * secondCosine,
      );
    }
    case "ZYX": {
      const ae = firstCosine * ee,
        af = firstCosine * thirdSine,
        be = firstSine * ee,
        bf = firstSine * thirdSine;
      return rotation(
        out,
        secondCosine * ee,
        be * secondSine - af,
        ae * secondSine + bf,
        secondCosine * thirdSine,
        bf * secondSine + ae,
        af * secondSine - be,
        -secondSine,
        firstSine * secondCosine,
        firstCosine * secondCosine,
      );
    }
    case "YZX": {
      const ac = firstCosine * secondCosine,
        ad = firstCosine * secondSine,
        bc = firstSine * secondCosine,
        bd = firstSine * secondSine;
      return rotation(
        out,
        secondCosine * ee,
        bd - ac * thirdSine,
        bc * thirdSine + ad,
        thirdSine,
        firstCosine * ee,
        -firstSine * ee,
        -secondSine * ee,
        ad * thirdSine + bc,
        ac - bd * thirdSine,
      );
    }
    case "XZY": {
      const ac = firstCosine * secondCosine,
        ad = firstCosine * secondSine,
        bc = firstSine * secondCosine,
        bd = firstSine * secondSine;
      return rotation(
        out,
        secondCosine * ee,
        -thirdSine,
        secondSine * ee,
        ac * thirdSine + bd,
        firstCosine * ee,
        ad * thirdSine - bc,
        bc * thirdSine - ad,
        firstSine * ee,
        bd * thirdSine + ac,
      );
    }
  }
};

const _zero = new Float64Array([0, 0, 0]);
const _one = new Float64Array([1, 1, 1]);

/** The rotation of a unit quaternion. */
export const makeRotationFromQuaternion = (out: Matrix4, quaternion: ReadonlyFloats): Matrix4 =>
  compose(out, _zero, quaternion, _one);

/**
 * Sets the rotation part of `out` so that its −z axis points from `eye`
 * towards `target` with `up` roughly +y, as a camera looks; objects that are
 * not cameras face +z. The translation is left as it was.
 */
export const lookAt = (
  out: Matrix4,
  eye: ReadonlyFloats,
  target: ReadonlyFloats,
  up: ReadonlyFloats,
): Matrix4 => {
  const ux = up[0],
    uy = up[1],
    uz = up[2];
  let zx = eye[0] - target[0],
    zy = eye[1] - target[1],
    zz = eye[2] - target[2];
  if (zx * zx + zy * zy + zz * zz === 0) zz = 1;
  let hypot3Value = hypot3(zx, zy, zz);
  zx /= hypot3Value;
  zy /= hypot3Value;
  zz /= hypot3Value;
  let xx = uy * zz - uz * zy,
    xy = uz * zx - ux * zz,
    xz = ux * zy - uy * zx;
  if (xx * xx + xy * xy + xz * xz === 0) {
    // `up` is parallel to the view direction: nudge the view.
    if (Math.abs(uz) === 1) zx += 0.0001;
    else zz += 0.0001;
    hypot3Value = hypot3(zx, zy, zz);
    zx /= hypot3Value;
    zy /= hypot3Value;
    zz /= hypot3Value;
    xx = uy * zz - uz * zy;
    xy = uz * zx - ux * zz;
    xz = ux * zy - uy * zx;
  }
  hypot3Value = hypot3(xx, xy, xz);
  xx /= hypot3Value;
  xy /= hypot3Value;
  xz /= hypot3Value;
  out[0] = xx;
  out[1] = xy;
  out[2] = xz;
  out[4] = zy * xz - zz * xy;
  out[5] = zz * xx - zx * xz;
  out[6] = zx * xy - zy * xx;
  out[8] = zx;
  out[9] = zy;
  out[10] = zz;
  return out;
};

/** `a·b`: `second` applied first, then `first` (three.js's `multiplyMatrices`). */
export const multiply = (out: Matrix4, first: ReadonlyFloats, second: ReadonlyFloats): Matrix4 => {
  const a11 = first[0],
    a12 = first[4],
    a13 = first[8],
    a14 = first[12];
  const a21 = first[1],
    a22 = first[5],
    a23 = first[9],
    a24 = first[13];
  const a31 = first[2],
    a32 = first[6],
    a33 = first[10],
    a34 = first[14];
  const a41 = first[3],
    a42 = first[7],
    a43 = first[11],
    a44 = first[15];
  const b11 = second[0],
    b12 = second[4],
    b13 = second[8],
    b14 = second[12];
  const b21 = second[1],
    b22 = second[5],
    b23 = second[9],
    b24 = second[13];
  const b31 = second[2],
    b32 = second[6],
    b33 = second[10],
    b34 = second[14];
  const b41 = second[3],
    b42 = second[7],
    b43 = second[11],
    b44 = second[15];
  out[0] = a11 * b11 + a12 * b21 + a13 * b31 + a14 * b41;
  out[4] = a11 * b12 + a12 * b22 + a13 * b32 + a14 * b42;
  out[8] = a11 * b13 + a12 * b23 + a13 * b33 + a14 * b43;
  out[12] = a11 * b14 + a12 * b24 + a13 * b34 + a14 * b44;
  out[1] = a21 * b11 + a22 * b21 + a23 * b31 + a24 * b41;
  out[5] = a21 * b12 + a22 * b22 + a23 * b32 + a24 * b42;
  out[9] = a21 * b13 + a22 * b23 + a23 * b33 + a24 * b43;
  out[13] = a21 * b14 + a22 * b24 + a23 * b34 + a24 * b44;
  out[2] = a31 * b11 + a32 * b21 + a33 * b31 + a34 * b41;
  out[6] = a31 * b12 + a32 * b22 + a33 * b32 + a34 * b42;
  out[10] = a31 * b13 + a32 * b23 + a33 * b33 + a34 * b43;
  out[14] = a31 * b14 + a32 * b24 + a33 * b34 + a34 * b44;
  out[3] = a41 * b11 + a42 * b21 + a43 * b31 + a44 * b41;
  out[7] = a41 * b12 + a42 * b22 + a43 * b32 + a44 * b42;
  out[11] = a41 * b13 + a42 * b23 + a43 * b33 + a44 * b43;
  out[15] = a41 * b14 + a42 * b24 + a43 * b34 + a44 * b44;
  return out;
};

export const multiplyScalar = (out: Matrix4, matrix: ReadonlyFloats, value: number): Matrix4 => {
  for (let index = 0; index < 16; index++) out[index] = matrix[index] * value;
  return out;
};

export const determinant = (matrix: ReadonlyFloats): number => {
  const n11 = matrix[0],
    n12 = matrix[4],
    n13 = matrix[8],
    n14 = matrix[12];
  const n21 = matrix[1],
    n22 = matrix[5],
    n23 = matrix[9],
    n24 = matrix[13];
  const n31 = matrix[2],
    n32 = matrix[6],
    n33 = matrix[10],
    n34 = matrix[14];
  const n41 = matrix[3],
    n42 = matrix[7],
    n43 = matrix[11],
    n44 = matrix[15];
  return (
    n41 *
      (n14 * n23 * n32 -
        n13 * n24 * n32 -
        n14 * n22 * n33 +
        n12 * n24 * n33 +
        n13 * n22 * n34 -
        n12 * n23 * n34) +
    n42 *
      (n11 * n23 * n34 -
        n11 * n24 * n33 +
        n14 * n21 * n33 -
        n13 * n21 * n34 +
        n13 * n24 * n31 -
        n14 * n23 * n31) +
    n43 *
      (n11 * n24 * n32 -
        n11 * n22 * n34 -
        n14 * n21 * n32 +
        n12 * n21 * n34 +
        n14 * n22 * n31 -
        n12 * n24 * n31) +
    n44 *
      (-n13 * n22 * n31 -
        n11 * n23 * n32 +
        n11 * n22 * n33 +
        n13 * n21 * n32 -
        n12 * n21 * n33 +
        n12 * n23 * n31)
  );
};

export const transpose = (out: Matrix4, matrix: ReadonlyFloats): Matrix4 =>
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
    matrix[9],
    matrix[10],
    matrix[11],
    matrix[12],
    matrix[13],
    matrix[14],
    matrix[15],
  );

/** The inverse of `matrix`, or all zeros when `matrix` is singular (as three.js). */
export const invert = (out: Matrix4, matrix: ReadonlyFloats): Matrix4 => {
  const n11 = matrix[0],
    n21 = matrix[1],
    n31 = matrix[2],
    n41 = matrix[3];
  const n12 = matrix[4],
    n22 = matrix[5],
    n32 = matrix[6],
    n42 = matrix[7];
  const n13 = matrix[8],
    n23 = matrix[9],
    n33 = matrix[10],
    n43 = matrix[11];
  const n14 = matrix[12],
    n24 = matrix[13],
    n34 = matrix[14],
    n44 = matrix[15];
  const t11 =
    n23 * n34 * n42 -
    n24 * n33 * n42 +
    n24 * n32 * n43 -
    n22 * n34 * n43 -
    n23 * n32 * n44 +
    n22 * n33 * n44;
  const t12 =
    n14 * n33 * n42 -
    n13 * n34 * n42 -
    n14 * n32 * n43 +
    n12 * n34 * n43 +
    n13 * n32 * n44 -
    n12 * n33 * n44;
  const t13 =
    n13 * n24 * n42 -
    n14 * n23 * n42 +
    n14 * n22 * n43 -
    n12 * n24 * n43 -
    n13 * n22 * n44 +
    n12 * n23 * n44;
  const t14 =
    n14 * n23 * n32 -
    n13 * n24 * n32 -
    n14 * n22 * n33 +
    n12 * n24 * n33 +
    n13 * n22 * n34 -
    n12 * n23 * n34;
  const det = n11 * t11 + n21 * t12 + n31 * t13 + n41 * t14;
  if (det === 0) return set(out, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
  const quotient = 1 / det;
  out[0] = t11 * quotient;
  out[4] = t12 * quotient;
  out[8] = t13 * quotient;
  out[12] = t14 * quotient;
  out[1] =
    (n24 * n33 * n41 -
      n23 * n34 * n41 -
      n24 * n31 * n43 +
      n21 * n34 * n43 +
      n23 * n31 * n44 -
      n21 * n33 * n44) *
    quotient;
  out[5] =
    (n13 * n34 * n41 -
      n14 * n33 * n41 +
      n14 * n31 * n43 -
      n11 * n34 * n43 -
      n13 * n31 * n44 +
      n11 * n33 * n44) *
    quotient;
  out[9] =
    (n14 * n23 * n41 -
      n13 * n24 * n41 -
      n14 * n21 * n43 +
      n11 * n24 * n43 +
      n13 * n21 * n44 -
      n11 * n23 * n44) *
    quotient;
  out[13] =
    (n13 * n24 * n31 -
      n14 * n23 * n31 +
      n14 * n21 * n33 -
      n11 * n24 * n33 -
      n13 * n21 * n34 +
      n11 * n23 * n34) *
    quotient;
  out[2] =
    (n22 * n34 * n41 -
      n24 * n32 * n41 +
      n24 * n31 * n42 -
      n21 * n34 * n42 -
      n22 * n31 * n44 +
      n21 * n32 * n44) *
    quotient;
  out[6] =
    (n14 * n32 * n41 -
      n12 * n34 * n41 -
      n14 * n31 * n42 +
      n11 * n34 * n42 +
      n12 * n31 * n44 -
      n11 * n32 * n44) *
    quotient;
  out[10] =
    (n12 * n24 * n41 -
      n14 * n22 * n41 +
      n14 * n21 * n42 -
      n11 * n24 * n42 -
      n12 * n21 * n44 +
      n11 * n22 * n44) *
    quotient;
  out[14] =
    (n14 * n22 * n31 -
      n12 * n24 * n31 -
      n14 * n21 * n32 +
      n11 * n24 * n32 +
      n12 * n21 * n34 -
      n11 * n22 * n34) *
    quotient;
  out[3] =
    (n23 * n32 * n41 -
      n22 * n33 * n41 -
      n23 * n31 * n42 +
      n21 * n33 * n42 +
      n22 * n31 * n43 -
      n21 * n32 * n43) *
    quotient;
  out[7] =
    (n12 * n33 * n41 -
      n13 * n32 * n41 +
      n13 * n31 * n42 -
      n11 * n33 * n42 -
      n12 * n31 * n43 +
      n11 * n32 * n43) *
    quotient;
  out[11] =
    (n13 * n22 * n41 -
      n12 * n23 * n41 -
      n13 * n21 * n42 +
      n11 * n23 * n42 +
      n12 * n21 * n43 -
      n11 * n22 * n43) *
    quotient;
  out[15] =
    (n12 * n23 * n31 -
      n13 * n22 * n31 +
      n13 * n21 * n32 -
      n11 * n23 * n32 -
      n12 * n21 * n33 +
      n11 * n22 * n33) *
    quotient;
  return out;
};

/** `matrix` with its first three columns scaled by `vector` (a scale applied before `matrix`). */
export const scale = (out: Matrix4, matrix: ReadonlyFloats, vector: ReadonlyFloats): Matrix4 => {
  const xCoord = vector[0],
    yCoord = vector[1],
    zCoord = vector[2];
  copy(out, matrix);
  out[0] *= xCoord;
  out[1] *= xCoord;
  out[2] *= xCoord;
  out[3] *= xCoord;
  out[4] *= yCoord;
  out[5] *= yCoord;
  out[6] *= yCoord;
  out[7] *= yCoord;
  out[8] *= zCoord;
  out[9] *= zCoord;
  out[10] *= zCoord;
  out[11] *= zCoord;
  return out;
};

/** The largest scale along any of `matrix`'s axes. */
export const getMaxScaleOnAxis = (matrix: ReadonlyFloats): number =>
  Math.sqrt(
    Math.max(
      matrix[0] * matrix[0] + matrix[1] * matrix[1] + matrix[2] * matrix[2],
      matrix[4] * matrix[4] + matrix[5] * matrix[5] + matrix[6] * matrix[6],
      matrix[8] * matrix[8] + matrix[9] * matrix[9] + matrix[10] * matrix[10],
    ),
  );

export const makeTranslation = (
  out: Matrix4,
  xCoord: number,
  yCoord: number,
  zCoord: number,
): Matrix4 => set(out, 1, 0, 0, xCoord, 0, 1, 0, yCoord, 0, 0, 1, zCoord, 0, 0, 0, 1);

export const makeRotationX = (out: Matrix4, theta: number): Matrix4 => {
  const cosine = Math.cos(theta),
    sine = Math.sin(theta);
  return set(out, 1, 0, 0, 0, 0, cosine, -sine, 0, 0, sine, cosine, 0, 0, 0, 0, 1);
};

export const makeRotationY = (out: Matrix4, theta: number): Matrix4 => {
  const cosine = Math.cos(theta),
    sine = Math.sin(theta);
  return set(out, cosine, 0, sine, 0, 0, 1, 0, 0, -sine, 0, cosine, 0, 0, 0, 0, 1);
};

export const makeRotationZ = (out: Matrix4, theta: number): Matrix4 => {
  const cosine = Math.cos(theta),
    sine = Math.sin(theta);
  return set(out, cosine, -sine, 0, 0, sine, cosine, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
};

/** The rotation of `angle` radians about the unit `axis`. */
export const makeRotationAxis = (out: Matrix4, axis: ReadonlyFloats, angle: number): Matrix4 => {
  const cosine = Math.cos(angle),
    sine = Math.sin(angle),
    difference = 1 - cosine;
  const axisEntry = axis[0],
    yCoord = axis[1],
    zCoord = axis[2];
  const tx = difference * axisEntry,
    ty = difference * yCoord;
  return set(
    out,
    tx * axisEntry + cosine,
    tx * yCoord - sine * zCoord,
    tx * zCoord + sine * yCoord,
    0,
    tx * yCoord + sine * zCoord,
    ty * yCoord + cosine,
    ty * zCoord - sine * axisEntry,
    0,
    tx * zCoord - sine * yCoord,
    ty * zCoord + sine * axisEntry,
    difference * zCoord * zCoord + cosine,
    0,
    0,
    0,
    0,
    1,
  );
};

export const makeScale = (out: Matrix4, xCoord: number, yCoord: number, zCoord: number): Matrix4 =>
  set(out, xCoord, 0, 0, 0, 0, yCoord, 0, 0, 0, 0, zCoord, 0, 0, 0, 0, 1);

/** A shear: `xy` is how far x moves per unit of y, and so on. */
export const makeShear = (
  out: Matrix4,
  xy: number,
  xz: number,
  yx: number,
  yz: number,
  zx: number,
  zy: number,
): Matrix4 => set(out, 1, yx, zx, 0, xy, 1, zy, 0, xz, yz, 1, 0, 0, 0, 0, 1);

/** Translation · rotation · scale: an object's local matrix from its position, quaternion and scale. */
export const compose = (
  out: Matrix4,
  position: ReadonlyFloats,
  quaternion: ReadonlyFloats,
  scale: ReadonlyFloats,
): Matrix4 => {
  const quaternionEntry = quaternion[0],
    yCoord = quaternion[1],
    zCoord = quaternion[2],
    wCoord = quaternion[3];
  const x2 = quaternionEntry + quaternionEntry,
    y2 = yCoord + yCoord,
    z2 = zCoord + zCoord;
  const xx = quaternionEntry * x2,
    xy = quaternionEntry * y2,
    xz = quaternionEntry * z2;
  const yy = yCoord * y2,
    yz = yCoord * z2,
    zz = zCoord * z2;
  const wx = wCoord * x2,
    wy = wCoord * y2,
    wz = wCoord * z2;
  const sx = scale[0],
    sy = scale[1],
    sz = scale[2];
  out[0] = (1 - (yy + zz)) * sx;
  out[1] = (xy + wz) * sx;
  out[2] = (xz - wy) * sx;
  out[3] = 0;
  out[4] = (xy - wz) * sy;
  out[5] = (1 - (xx + zz)) * sy;
  out[6] = (yz + wx) * sy;
  out[7] = 0;
  out[8] = (xz + wy) * sz;
  out[9] = (yz - wx) * sz;
  out[10] = (1 - (xx + yy)) * sz;
  out[11] = 0;
  out[12] = position[0];
  out[13] = position[1];
  out[14] = position[2];
  out[15] = 1;
  return out;
};

const _m = new Float64Array(16);

/**
 * Splits `matrix` into the position, quaternion and scale `compose` would build it
 * from. A mirror (negative determinant) is put on the x scale.
 */
export const decompose = (
  matrix: ReadonlyFloats,
  position: Floats,
  quaternion: Floats,
  scale: Floats,
): void => {
  let sx = hypot3(matrix[0], matrix[1], matrix[2]);
  const sy = hypot3(matrix[4], matrix[5], matrix[6]);
  const sz = hypot3(matrix[8], matrix[9], matrix[10]);
  if (determinant(matrix) < 0) sx = -sx;
  position[0] = matrix[12];
  position[1] = matrix[13];
  position[2] = matrix[14];
  copy(_m, matrix);
  const isx = 1 / sx,
    isy = 1 / sy,
    isz = 1 / sz;
  _m[0] *= isx;
  _m[1] *= isx;
  _m[2] *= isx;
  _m[4] *= isy;
  _m[5] *= isy;
  _m[6] *= isy;
  _m[8] *= isz;
  _m[9] *= isz;
  _m[10] *= isz;
  Quaternion.setFromRotationMatrix(quaternion, _m);
  scale[0] = sx;
  scale[1] = sy;
  scale[2] = sz;
};

/** A perspective projection of the frustum with the given near-plane edges (depth 0–1 unless WebGL is asked for). */
export const makePerspective = (
  out: Matrix4,
  left: number,
  right: number,
  top: number,
  bottom: number,
  near: number,
  far: number,
  coordinateSystem: CoordinateSystem = WebGPUCoordinateSystem,
): Matrix4 => {
  const quotient = (2 * near) / (right - left);
  const yCoord = (2 * near) / (top - bottom);
  const thirdQuotient = (right + left) / (right - left);
  const fourthQuotient = (top + bottom) / (top - bottom);
  const webgpu = coordinateSystem === WebGPUCoordinateSystem;
  const fifthQuotient = webgpu ? -far / (far - near) : -(far + near) / (far - near);
  const sixthQuotient = webgpu ? (-far * near) / (far - near) : (-2 * far * near) / (far - near);
  return set(
    out,
    quotient,
    0,
    thirdQuotient,
    0,
    0,
    yCoord,
    fourthQuotient,
    0,
    0,
    0,
    fifthQuotient,
    sixthQuotient,
    0,
    0,
    -1,
    0,
  );
};

/** A symmetric perspective projection from a vertical field of view (radians) and aspect ratio. */
export const makePerspectiveFov = (
  out: Matrix4,
  fovY: number,
  aspect: number,
  near: number,
  far: number,
  coordinateSystem: CoordinateSystem = WebGPUCoordinateSystem,
): Matrix4 => {
  const top = near * Math.tan(fovY / 2);
  const right = top * aspect;
  return makePerspective(out, -right, right, top, -top, near, far, coordinateSystem);
};

/** An orthographic projection of the given box (depth 0–1 unless WebGL is asked for). */
export const makeOrthographic = (
  out: Matrix4,
  left: number,
  right: number,
  top: number,
  bottom: number,
  near: number,
  far: number,
  coordinateSystem: CoordinateSystem = WebGPUCoordinateSystem,
): Matrix4 => {
  const quotient = 1 / (right - left);
  const secondQuotient = 1 / (top - bottom);
  const thirdQuotient = 1 / (far - near);
  const webgpu = coordinateSystem === WebGPUCoordinateSystem;
  const product = webgpu ? near * thirdQuotient : (far + near) * thirdQuotient;
  const zInv = webgpu ? -thirdQuotient : -2 * thirdQuotient;
  return set(
    out,
    2 * quotient,
    0,
    0,
    -(right + left) * quotient,
    0,
    2 * secondQuotient,
    0,
    -(top + bottom) * secondQuotient,
    0,
    0,
    zInv,
    -product,
    0,
    0,
    0,
    1,
  );
};

export const equals = (left: ReadonlyFloats, right: ReadonlyFloats): boolean =>
  equalsN(left, right, 16);
