/**
 * View frustums, as three.js's `Frustum`: six planes (right, left, bottom,
 * top, far, near), each `[nx, ny, nz, constant]` with its normal pointing
 * inwards, laid out one after another in 24 numbers.
 */
import { alloc, type Floats, type Precision, type ReadonlyFloats } from "./Floats.ts";
import { type CoordinateSystem, WebGPUCoordinateSystem } from "./Matrix4.ts";
import { hypot3 } from "./internal/hypot.ts";

/** Twenty-four numbers: plane `i` at `4i`–`4i + 3`. */
export type Frustum = Floats;

/** A new frustum with every plane zero (`f64` unless stated). */
export const make = (precision: Precision = "f64"): Frustum => alloc(24, precision);

export const copy = (out: Frustum, f: ReadonlyFloats): Frustum => {
  for (let i = 0; i < 24; i++) out[i] = f[i];
  return out;
};

const setPlane = (out: Frustum, i: number, x: number, y: number, z: number, w: number) => {
  const k = 1 / hypot3(x, y, z);
  out[i * 4] = x * k;
  out[i * 4 + 1] = y * k;
  out[i * 4 + 2] = z * k;
  out[i * 4 + 3] = w * k;
};

/** The frustum of a column-major view-projection matrix (depth 0–1 unless WebGL is asked for). */
export const setFromProjectionMatrix = (
  out: Frustum,
  m: ReadonlyFloats,
  coordinateSystem: CoordinateSystem = WebGPUCoordinateSystem,
): Frustum => {
  const m0 = m[0],
    m1 = m[1],
    m2 = m[2],
    m3 = m[3];
  const m4 = m[4],
    m5 = m[5],
    m6 = m[6],
    m7 = m[7];
  const m8 = m[8],
    m9 = m[9],
    m10 = m[10],
    m11 = m[11];
  const m12 = m[12],
    m13 = m[13],
    m14 = m[14],
    m15 = m[15];
  setPlane(out, 0, m3 - m0, m7 - m4, m11 - m8, m15 - m12);
  setPlane(out, 1, m3 + m0, m7 + m4, m11 + m8, m15 + m12);
  setPlane(out, 2, m3 + m1, m7 + m5, m11 + m9, m15 + m13);
  setPlane(out, 3, m3 - m1, m7 - m5, m11 - m9, m15 - m13);
  setPlane(out, 4, m3 - m2, m7 - m6, m11 - m10, m15 - m14);
  if (coordinateSystem === WebGPUCoordinateSystem) setPlane(out, 5, m2, m6, m10, m14);
  else setPlane(out, 5, m3 + m2, m7 + m6, m11 + m10, m15 + m14);
  return out;
};

const distance = (f: ReadonlyFloats, i: number, x: number, y: number, z: number) =>
  f[i * 4] * x + f[i * 4 + 1] * y + f[i * 4 + 2] * z + f[i * 4 + 3];

/** Whether `p` is inside or on every plane. */
export const containsPoint = (f: ReadonlyFloats, p: ReadonlyFloats): boolean => {
  const x = p[0],
    y = p[1],
    z = p[2];
  for (let i = 0; i < 6; i++) if (distance(f, i, x, y, z) < 0) return false;
  return true;
};

/** Whether a sphere (`[cx, cy, cz, r]`) may be in view: it is not wholly behind any plane. */
export const intersectsSphere = (f: ReadonlyFloats, sphere: ReadonlyFloats): boolean => {
  const x = sphere[0],
    y = sphere[1],
    z = sphere[2],
    negRadius = -sphere[3];
  for (let i = 0; i < 6; i++) if (distance(f, i, x, y, z) < negRadius) return false;
  return true;
};

/** Whether a box (`[min, max]`) may be in view: its corner furthest along each normal is not behind that plane. */
export const intersectsBox = (f: ReadonlyFloats, box: ReadonlyFloats): boolean => {
  for (let i = 0; i < 6; i++) {
    const x = f[i * 4] > 0 ? box[3] : box[0];
    const y = f[i * 4 + 1] > 0 ? box[4] : box[1];
    const z = f[i * 4 + 2] > 0 ? box[5] : box[2];
    if (distance(f, i, x, y, z) < 0) return false;
  }
  return true;
};
