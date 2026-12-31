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

export const copy = (out: Frustum, frequencies: ReadonlyFloats): Frustum => {
  for (let index = 0; index < 24; index++) out[index] = frequencies[index];
  return out;
};

const setPlane = (
  out: Frustum,
  index: number,
  xCoord: number,
  yCoord: number,
  zCoord: number,
  wCoord: number,
) => {
  const quotient = 1 / hypot3(xCoord, yCoord, zCoord);
  out[index * 4] = xCoord * quotient;
  out[index * 4 + 1] = yCoord * quotient;
  out[index * 4 + 2] = zCoord * quotient;
  out[index * 4 + 3] = wCoord * quotient;
};

/** The frustum of a column-major view-projection matrix (depth 0–1 unless WebGL is asked for). */
export const setFromProjectionMatrix = (
  out: Frustum,
  matrix: ReadonlyFloats,
  coordinateSystem: CoordinateSystem = WebGPUCoordinateSystem,
): Frustum => {
  const m0 = matrix[0],
    m1 = matrix[1],
    m2 = matrix[2],
    m3 = matrix[3];
  const m4 = matrix[4],
    m5 = matrix[5],
    m6 = matrix[6],
    m7 = matrix[7];
  const m8 = matrix[8],
    m9 = matrix[9],
    m10 = matrix[10],
    m11 = matrix[11];
  const m12 = matrix[12],
    m13 = matrix[13],
    m14 = matrix[14],
    m15 = matrix[15];
  setPlane(out, 0, m3 - m0, m7 - m4, m11 - m8, m15 - m12);
  setPlane(out, 1, m3 + m0, m7 + m4, m11 + m8, m15 + m12);
  setPlane(out, 2, m3 + m1, m7 + m5, m11 + m9, m15 + m13);
  setPlane(out, 3, m3 - m1, m7 - m5, m11 - m9, m15 - m13);
  setPlane(out, 4, m3 - m2, m7 - m6, m11 - m10, m15 - m14);
  if (coordinateSystem === WebGPUCoordinateSystem) setPlane(out, 5, m2, m6, m10, m14);
  else setPlane(out, 5, m3 + m2, m7 + m6, m11 + m10, m15 + m14);
  return out;
};

const distance = (
  frequencies: ReadonlyFloats,
  index: number,
  xCoord: number,
  yCoord: number,
  zCoord: number,
) =>
  frequencies[index * 4] * xCoord +
  frequencies[index * 4 + 1] * yCoord +
  frequencies[index * 4 + 2] * zCoord +
  frequencies[index * 4 + 3];

/** Whether `position` is inside or on every plane. */
export const containsPoint = (frequencies: ReadonlyFloats, position: ReadonlyFloats): boolean => {
  const xCoord = position[0],
    yCoord = position[1],
    zCoord = position[2];
  for (let index = 0; index < 6; index++)
    if (distance(frequencies, index, xCoord, yCoord, zCoord) < 0) return false;
  return true;
};

/** Whether a sphere (`[cx, cy, cz, r]`) may be in view: it is not wholly behind any plane. */
export const intersectsSphere = (frequencies: ReadonlyFloats, sphere: ReadonlyFloats): boolean => {
  const sphereEntry = sphere[0],
    yCoord = sphere[1],
    zCoord = sphere[2],
    negRadius = -sphere[3];
  for (let index = 0; index < 6; index++)
    if (distance(frequencies, index, sphereEntry, yCoord, zCoord) < negRadius) return false;
  return true;
};

/** Whether a box (`[min, max]`) may be in view: its corner furthest along each normal is not behind that plane. */
export const intersectsBox = (frequencies: ReadonlyFloats, box: ReadonlyFloats): boolean => {
  for (let index = 0; index < 6; index++) {
    const boxEntry = frequencies[index * 4] > 0 ? box[3] : box[0];
    const yCoord = frequencies[index * 4 + 1] > 0 ? box[4] : box[1];
    const zCoord = frequencies[index * 4 + 2] > 0 ? box[5] : box[2];
    if (distance(frequencies, index, boxEntry, yCoord, zCoord) < 0) return false;
  }
  return true;
};
