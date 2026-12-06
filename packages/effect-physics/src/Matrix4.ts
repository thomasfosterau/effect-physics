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

export const clone = (m: ReadonlyFloats): Matrix4 => fromArray(alloc(16), m);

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
  for (let i = 0; i < 16; i++) out[i] = array[offset + i];
  return out;
};

export const copy = (out: Matrix4, m: ReadonlyFloats): Matrix4 => fromArray(out, m);

/** Writes the 16 elements, column-major, into `array` at `offset`. */
export const toArray = <A extends Floats>(m: ReadonlyFloats, array: A, offset = 0): A => {
  for (let i = 0; i < 16; i++) array[offset + i] = m[i];
  return array;
};

/** Copies only the translation of `m` into `out`. */
export const copyPosition = (out: Matrix4, m: ReadonlyFloats): Matrix4 => {
  out[12] = m[12];
  out[13] = m[13];
  out[14] = m[14];
  return out;
};

/** Sets only the translation of `out`. */
export const setPosition = (out: Matrix4, x: number, y: number, z: number): Matrix4 => {
  out[12] = x;
  out[13] = y;
  out[14] = z;
  return out;
};

/** Writes the first three columns of `m` into the three axes. */
export const extractBasis = (
  m: ReadonlyFloats,
  xAxis: Floats,
  yAxis: Floats,
  zAxis: Floats,
): void => {
  xAxis[0] = m[0];
  xAxis[1] = m[1];
  xAxis[2] = m[2];
  yAxis[0] = m[4];
  yAxis[1] = m[5];
  yAxis[2] = m[6];
  zAxis[0] = m[8];
  zAxis[1] = m[9];
  zAxis[2] = m[10];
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

/** The rotation part of `m`, with its scale divided out and no translation. */
export const extractRotation = (out: Matrix4, m: ReadonlyFloats): Matrix4 => {
  const sx = 1 / hypot3(m[0], m[1], m[2]);
  const sy = 1 / hypot3(m[4], m[5], m[6]);
  const sz = 1 / hypot3(m[8], m[9], m[10]);
  return set(
    out,
    m[0] * sx,
    m[4] * sy,
    m[8] * sz,
    0,
    m[1] * sx,
    m[5] * sy,
    m[9] * sz,
    0,
    m[2] * sx,
    m[6] * sy,
    m[10] * sz,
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

/** The rotation of Euler angles `e` (`[x, y, z]`) applied in `order`. */
export const makeRotationFromEuler = (
  out: Matrix4,
  e: ReadonlyFloats,
  order: EulerOrder = "XYZ",
): Matrix4 => {
  const a = Math.cos(e[0]),
    b = Math.sin(e[0]);
  const c = Math.cos(e[1]),
    d = Math.sin(e[1]);
  const ee = Math.cos(e[2]),
    f = Math.sin(e[2]);
  switch (order) {
    case "XYZ": {
      const ae = a * ee,
        af = a * f,
        be = b * ee,
        bf = b * f;
      return rotation(
        out,
        c * ee,
        -c * f,
        d,
        af + be * d,
        ae - bf * d,
        -b * c,
        bf - ae * d,
        be + af * d,
        a * c,
      );
    }
    case "YXZ": {
      const ce = c * ee,
        cf = c * f,
        de = d * ee,
        df = d * f;
      return rotation(
        out,
        ce + df * b,
        de * b - cf,
        a * d,
        a * f,
        a * ee,
        -b,
        cf * b - de,
        df + ce * b,
        a * c,
      );
    }
    case "ZXY": {
      const ce = c * ee,
        cf = c * f,
        de = d * ee,
        df = d * f;
      return rotation(
        out,
        ce - df * b,
        -a * f,
        de + cf * b,
        cf + de * b,
        a * ee,
        df - ce * b,
        -a * d,
        b,
        a * c,
      );
    }
    case "ZYX": {
      const ae = a * ee,
        af = a * f,
        be = b * ee,
        bf = b * f;
      return rotation(
        out,
        c * ee,
        be * d - af,
        ae * d + bf,
        c * f,
        bf * d + ae,
        af * d - be,
        -d,
        b * c,
        a * c,
      );
    }
    case "YZX": {
      const ac = a * c,
        ad = a * d,
        bc = b * c,
        bd = b * d;
      return rotation(
        out,
        c * ee,
        bd - ac * f,
        bc * f + ad,
        f,
        a * ee,
        -b * ee,
        -d * ee,
        ad * f + bc,
        ac - bd * f,
      );
    }
    case "XZY": {
      const ac = a * c,
        ad = a * d,
        bc = b * c,
        bd = b * d;
      return rotation(
        out,
        c * ee,
        -f,
        d * ee,
        ac * f + bd,
        a * ee,
        ad * f - bc,
        bc * f - ad,
        b * ee,
        bd * f + ac,
      );
    }
  }
};

const _zero = new Float64Array([0, 0, 0]);
const _one = new Float64Array([1, 1, 1]);

/** The rotation of a unit quaternion. */
export const makeRotationFromQuaternion = (out: Matrix4, q: ReadonlyFloats): Matrix4 =>
  compose(out, _zero, q, _one);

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
  let l = hypot3(zx, zy, zz);
  zx /= l;
  zy /= l;
  zz /= l;
  let xx = uy * zz - uz * zy,
    xy = uz * zx - ux * zz,
    xz = ux * zy - uy * zx;
  if (xx * xx + xy * xy + xz * xz === 0) {
    // `up` is parallel to the view direction: nudge the view.
    if (Math.abs(uz) === 1) zx += 0.0001;
    else zz += 0.0001;
    l = hypot3(zx, zy, zz);
    zx /= l;
    zy /= l;
    zz /= l;
    xx = uy * zz - uz * zy;
    xy = uz * zx - ux * zz;
    xz = ux * zy - uy * zx;
  }
  l = hypot3(xx, xy, xz);
  xx /= l;
  xy /= l;
  xz /= l;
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

/** `a·b`: `b` applied first, then `a` (three.js's `multiplyMatrices`). */
export const multiply = (out: Matrix4, a: ReadonlyFloats, b: ReadonlyFloats): Matrix4 => {
  const a11 = a[0],
    a12 = a[4],
    a13 = a[8],
    a14 = a[12];
  const a21 = a[1],
    a22 = a[5],
    a23 = a[9],
    a24 = a[13];
  const a31 = a[2],
    a32 = a[6],
    a33 = a[10],
    a34 = a[14];
  const a41 = a[3],
    a42 = a[7],
    a43 = a[11],
    a44 = a[15];
  const b11 = b[0],
    b12 = b[4],
    b13 = b[8],
    b14 = b[12];
  const b21 = b[1],
    b22 = b[5],
    b23 = b[9],
    b24 = b[13];
  const b31 = b[2],
    b32 = b[6],
    b33 = b[10],
    b34 = b[14];
  const b41 = b[3],
    b42 = b[7],
    b43 = b[11],
    b44 = b[15];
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

export const multiplyScalar = (out: Matrix4, m: ReadonlyFloats, s: number): Matrix4 => {
  for (let i = 0; i < 16; i++) out[i] = m[i] * s;
  return out;
};

export const determinant = (m: ReadonlyFloats): number => {
  const n11 = m[0],
    n12 = m[4],
    n13 = m[8],
    n14 = m[12];
  const n21 = m[1],
    n22 = m[5],
    n23 = m[9],
    n24 = m[13];
  const n31 = m[2],
    n32 = m[6],
    n33 = m[10],
    n34 = m[14];
  const n41 = m[3],
    n42 = m[7],
    n43 = m[11],
    n44 = m[15];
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

export const transpose = (out: Matrix4, m: ReadonlyFloats): Matrix4 =>
  set(
    out,
    m[0],
    m[1],
    m[2],
    m[3],
    m[4],
    m[5],
    m[6],
    m[7],
    m[8],
    m[9],
    m[10],
    m[11],
    m[12],
    m[13],
    m[14],
    m[15],
  );

/** The inverse of `m`, or all zeros when `m` is singular (as three.js). */
export const invert = (out: Matrix4, m: ReadonlyFloats): Matrix4 => {
  const n11 = m[0],
    n21 = m[1],
    n31 = m[2],
    n41 = m[3];
  const n12 = m[4],
    n22 = m[5],
    n32 = m[6],
    n42 = m[7];
  const n13 = m[8],
    n23 = m[9],
    n33 = m[10],
    n43 = m[11];
  const n14 = m[12],
    n24 = m[13],
    n34 = m[14],
    n44 = m[15];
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
  const k = 1 / det;
  out[0] = t11 * k;
  out[4] = t12 * k;
  out[8] = t13 * k;
  out[12] = t14 * k;
  out[1] =
    (n24 * n33 * n41 -
      n23 * n34 * n41 -
      n24 * n31 * n43 +
      n21 * n34 * n43 +
      n23 * n31 * n44 -
      n21 * n33 * n44) *
    k;
  out[5] =
    (n13 * n34 * n41 -
      n14 * n33 * n41 +
      n14 * n31 * n43 -
      n11 * n34 * n43 -
      n13 * n31 * n44 +
      n11 * n33 * n44) *
    k;
  out[9] =
    (n14 * n23 * n41 -
      n13 * n24 * n41 -
      n14 * n21 * n43 +
      n11 * n24 * n43 +
      n13 * n21 * n44 -
      n11 * n23 * n44) *
    k;
  out[13] =
    (n13 * n24 * n31 -
      n14 * n23 * n31 +
      n14 * n21 * n33 -
      n11 * n24 * n33 -
      n13 * n21 * n34 +
      n11 * n23 * n34) *
    k;
  out[2] =
    (n22 * n34 * n41 -
      n24 * n32 * n41 +
      n24 * n31 * n42 -
      n21 * n34 * n42 -
      n22 * n31 * n44 +
      n21 * n32 * n44) *
    k;
  out[6] =
    (n14 * n32 * n41 -
      n12 * n34 * n41 -
      n14 * n31 * n42 +
      n11 * n34 * n42 +
      n12 * n31 * n44 -
      n11 * n32 * n44) *
    k;
  out[10] =
    (n12 * n24 * n41 -
      n14 * n22 * n41 +
      n14 * n21 * n42 -
      n11 * n24 * n42 -
      n12 * n21 * n44 +
      n11 * n22 * n44) *
    k;
  out[14] =
    (n14 * n22 * n31 -
      n12 * n24 * n31 -
      n14 * n21 * n32 +
      n11 * n24 * n32 +
      n12 * n21 * n34 -
      n11 * n22 * n34) *
    k;
  out[3] =
    (n23 * n32 * n41 -
      n22 * n33 * n41 -
      n23 * n31 * n42 +
      n21 * n33 * n42 +
      n22 * n31 * n43 -
      n21 * n32 * n43) *
    k;
  out[7] =
    (n12 * n33 * n41 -
      n13 * n32 * n41 +
      n13 * n31 * n42 -
      n11 * n33 * n42 -
      n12 * n31 * n43 +
      n11 * n32 * n43) *
    k;
  out[11] =
    (n13 * n22 * n41 -
      n12 * n23 * n41 -
      n13 * n21 * n42 +
      n11 * n23 * n42 +
      n12 * n21 * n43 -
      n11 * n22 * n43) *
    k;
  out[15] =
    (n12 * n23 * n31 -
      n13 * n22 * n31 +
      n13 * n21 * n32 -
      n11 * n23 * n32 -
      n12 * n21 * n33 +
      n11 * n22 * n33) *
    k;
  return out;
};

/** `m` with its first three columns scaled by `v` (a scale applied before `m`). */
export const scale = (out: Matrix4, m: ReadonlyFloats, v: ReadonlyFloats): Matrix4 => {
  const x = v[0],
    y = v[1],
    z = v[2];
  copy(out, m);
  out[0] *= x;
  out[1] *= x;
  out[2] *= x;
  out[3] *= x;
  out[4] *= y;
  out[5] *= y;
  out[6] *= y;
  out[7] *= y;
  out[8] *= z;
  out[9] *= z;
  out[10] *= z;
  out[11] *= z;
  return out;
};

/** The largest scale along any of `m`'s axes. */
export const getMaxScaleOnAxis = (m: ReadonlyFloats): number =>
  Math.sqrt(
    Math.max(
      m[0] * m[0] + m[1] * m[1] + m[2] * m[2],
      m[4] * m[4] + m[5] * m[5] + m[6] * m[6],
      m[8] * m[8] + m[9] * m[9] + m[10] * m[10],
    ),
  );

export const makeTranslation = (out: Matrix4, x: number, y: number, z: number): Matrix4 =>
  set(out, 1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z, 0, 0, 0, 1);

export const makeRotationX = (out: Matrix4, theta: number): Matrix4 => {
  const c = Math.cos(theta),
    s = Math.sin(theta);
  return set(out, 1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0, 0, 0, 0, 1);
};

export const makeRotationY = (out: Matrix4, theta: number): Matrix4 => {
  const c = Math.cos(theta),
    s = Math.sin(theta);
  return set(out, c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, 0, 0, 0, 1);
};

export const makeRotationZ = (out: Matrix4, theta: number): Matrix4 => {
  const c = Math.cos(theta),
    s = Math.sin(theta);
  return set(out, c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
};

/** The rotation of `angle` radians about the unit `axis`. */
export const makeRotationAxis = (out: Matrix4, axis: ReadonlyFloats, angle: number): Matrix4 => {
  const c = Math.cos(angle),
    s = Math.sin(angle),
    t = 1 - c;
  const x = axis[0],
    y = axis[1],
    z = axis[2];
  const tx = t * x,
    ty = t * y;
  return set(
    out,
    tx * x + c,
    tx * y - s * z,
    tx * z + s * y,
    0,
    tx * y + s * z,
    ty * y + c,
    ty * z - s * x,
    0,
    tx * z - s * y,
    ty * z + s * x,
    t * z * z + c,
    0,
    0,
    0,
    0,
    1,
  );
};

export const makeScale = (out: Matrix4, x: number, y: number, z: number): Matrix4 =>
  set(out, x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1);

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
  const x = quaternion[0],
    y = quaternion[1],
    z = quaternion[2],
    w = quaternion[3];
  const x2 = x + x,
    y2 = y + y,
    z2 = z + z;
  const xx = x * x2,
    xy = x * y2,
    xz = x * z2;
  const yy = y * y2,
    yz = y * z2,
    zz = z * z2;
  const wx = w * x2,
    wy = w * y2,
    wz = w * z2;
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
 * Splits `m` into the position, quaternion and scale `compose` would build it
 * from. A mirror (negative determinant) is put on the x scale.
 */
export const decompose = (
  m: ReadonlyFloats,
  position: Floats,
  quaternion: Floats,
  scale: Floats,
): void => {
  let sx = hypot3(m[0], m[1], m[2]);
  const sy = hypot3(m[4], m[5], m[6]);
  const sz = hypot3(m[8], m[9], m[10]);
  if (determinant(m) < 0) sx = -sx;
  position[0] = m[12];
  position[1] = m[13];
  position[2] = m[14];
  copy(_m, m);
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
  const x = (2 * near) / (right - left);
  const y = (2 * near) / (top - bottom);
  const a = (right + left) / (right - left);
  const b = (top + bottom) / (top - bottom);
  const webgpu = coordinateSystem === WebGPUCoordinateSystem;
  const c = webgpu ? -far / (far - near) : -(far + near) / (far - near);
  const d = webgpu ? (-far * near) / (far - near) : (-2 * far * near) / (far - near);
  return set(out, x, 0, a, 0, 0, y, b, 0, 0, 0, c, d, 0, 0, -1, 0);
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
  const w = 1 / (right - left);
  const h = 1 / (top - bottom);
  const p = 1 / (far - near);
  const webgpu = coordinateSystem === WebGPUCoordinateSystem;
  const z = webgpu ? near * p : (far + near) * p;
  const zInv = webgpu ? -p : -2 * p;
  return set(
    out,
    2 * w,
    0,
    0,
    -(right + left) * w,
    0,
    2 * h,
    0,
    -(top + bottom) * h,
    0,
    0,
    zInv,
    -z,
    0,
    0,
    0,
    1,
  );
};

export const equals = (a: ReadonlyFloats, b: ReadonlyFloats): boolean => equalsN(a, b, 16);
