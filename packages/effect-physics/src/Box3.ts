/**
 * Axis-aligned bounding boxes, as three.js's `Box3`, laid out
 * `[minX, minY, minZ, maxX, maxY, maxZ]`. An empty box has its minimum at +∞
 * and its maximum at −∞, so expanding it by any point gives that point.
 */
import * as Schema from "effect/Schema";
import {
  alloc,
  type Floats,
  type Precision,
  equals as equalsN,
  type ReadonlyFloats,
} from "./Floats.ts";
import { clamp } from "./MathUtils.ts";
import * as Vector3 from "./Vector3.ts";
import type { ReadonlyVector3Columns } from "./Vector3Columns.ts";
import { hypot3 } from "./internal/hypot.ts";

/** Six numbers: the minimum corner at 0–2, the maximum at 3–5. */
export type Box3 = Floats;

// An empty box's corners are infinite, so a bound accepts any number.
// @effect-diagnostics-next-line schemaNumber:off
const Bound = Schema.Struct({ x: Schema.Number, y: Schema.Number, z: Schema.Number });

/** A box as an immutable record, for APIs, messages and saves; an empty box has infinite corners. */
export const Record = Schema.Struct({ min: Bound, max: Bound });

/** A box as an immutable record, for APIs, messages and saves. */
export type Record = typeof Record.Type;

/** A new empty box (`f64` unless stated). */
export const make = (precision: Precision = "f64"): Box3 => makeEmpty(alloc(6, precision));

export const clone = (box: ReadonlyFloats): Box3 => copy(alloc(6), box);

export const set = (out: Box3, min: ReadonlyFloats, max: ReadonlyFloats): Box3 => {
  out[0] = min[0];
  out[1] = min[1];
  out[2] = min[2];
  out[3] = max[0];
  out[4] = max[1];
  out[5] = max[2];
  return out;
};

const setComponents = (
  out: Box3,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
): Box3 => {
  out[0] = x0;
  out[1] = y0;
  out[2] = z0;
  out[3] = x1;
  out[4] = y1;
  out[5] = z1;
  return out;
};

export const copy = (out: Box3, box: ReadonlyFloats): Box3 =>
  setComponents(out, box[0], box[1], box[2], box[3], box[4], box[5]);

export const toRecord = (box: ReadonlyFloats): Record => ({
  min: { x: box[0], y: box[1], z: box[2] },
  max: { x: box[3], y: box[4], z: box[5] },
});

export const fromRecord = (out: Box3, result: Record): Box3 =>
  setComponents(
    out,
    result.min.x,
    result.min.y,
    result.min.z,
    result.max.x,
    result.max.y,
    result.max.z,
  );

export const makeEmpty = (out: Box3): Box3 =>
  setComponents(out, Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity);

/** Whether the box holds no points (its maximum is below its minimum on some axis). */
export const isEmpty = (box: ReadonlyFloats): boolean =>
  box[3] < box[0] || box[4] < box[1] || box[5] < box[2];

// The bounds of `count` points whose components are read at
// `offset + i * stride` from each component's array.
const boundsOf = (
  out: Box3,
  xs: ReadonlyFloats,
  ys: ReadonlyFloats,
  zs: ReadonlyFloats,
  offset: number,
  stride: number,
  count: number,
): Box3 => {
  let x0 = Infinity,
    y0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity,
    z1 = -Infinity;
  for (let index = 0, innerIndex = 0; index < count; index++, innerIndex += stride) {
    const xCoord = xs[innerIndex],
      yCoord = ys[innerIndex + offset],
      zCoord = zs[innerIndex + 2 * offset];
    if (xCoord < x0) x0 = xCoord;
    if (yCoord < y0) y0 = yCoord;
    if (zCoord < z0) z0 = zCoord;
    if (xCoord > x1) x1 = xCoord;
    if (yCoord > y1) y1 = yCoord;
    if (zCoord > z1) z1 = zCoord;
  }
  return setComponents(out, x0, y0, z0, x1, y1, z1);
};

/** The bounds of the points in an interleaved `[x, y, z, x, y, z, …]` array. */
export const setFromArray = (out: Box3, array: ReadonlyFloats): Box3 =>
  boundsOf(out, array, array, array, 1, 3, Math.floor(array.length / 3));

/** The bounds of the first `count` points in a set of columns. */
export const setFromColumns = (
  out: Box3,
  columns: ReadonlyVector3Columns,
  count: number = columns.x.length,
): Box3 => boundsOf(out, columns.x, columns.y, columns.z, 0, 1, count);

/** The bounds of a list of points. */
export const setFromPoints = (out: Box3, points: Iterable<ReadonlyFloats>): Box3 => {
  makeEmpty(out);
  for (const point of points) expandByPoint(out, out, point);
  return out;
};

export const setFromCenterAndSize = (
  out: Box3,
  center: ReadonlyFloats,
  size: ReadonlyFloats,
): Box3 => {
  const hx = size[0] / 2,
    hy = size[1] / 2,
    hz = size[2] / 2;
  const cx = center[0],
    cy = center[1],
    cz = center[2];
  return setComponents(out, cx - hx, cy - hy, cz - hz, cx + hx, cy + hy, cz + hz);
};

/** The centre of the box, or the origin when it is empty. */
export const getCenter = (out: Floats, box: ReadonlyFloats): Floats =>
  isEmpty(box)
    ? Vector3.set(out, 0, 0, 0)
    : Vector3.set(out, (box[0] + box[3]) / 2, (box[1] + box[4]) / 2, (box[2] + box[5]) / 2);

/** The extent along each axis, or zero when the box is empty. */
export const getSize = (out: Floats, box: ReadonlyFloats): Floats =>
  isEmpty(box)
    ? Vector3.set(out, 0, 0, 0)
    : Vector3.set(out, box[3] - box[0], box[4] - box[1], box[5] - box[2]);

export const expandByPoint = (out: Box3, box: ReadonlyFloats, position: ReadonlyFloats): Box3 =>
  setComponents(
    out,
    Math.min(box[0], position[0]),
    Math.min(box[1], position[1]),
    Math.min(box[2], position[2]),
    Math.max(box[3], position[0]),
    Math.max(box[4], position[1]),
    Math.max(box[5], position[2]),
  );

/** The box grown by `vector` on each side, axis by axis. */
export const expandByVector = (out: Box3, box: ReadonlyFloats, vector: ReadonlyFloats): Box3 =>
  setComponents(
    out,
    box[0] - vector[0],
    box[1] - vector[1],
    box[2] - vector[2],
    box[3] + vector[0],
    box[4] + vector[1],
    box[5] + vector[2],
  );

export const expandByScalar = (out: Box3, box: ReadonlyFloats, scale: number): Box3 =>
  setComponents(
    out,
    box[0] - scale,
    box[1] - scale,
    box[2] - scale,
    box[3] + scale,
    box[4] + scale,
    box[5] + scale,
  );

/** Whether `position` is inside or on the boundary. */
export const containsPoint = (box: ReadonlyFloats, position: ReadonlyFloats): boolean =>
  position[0] >= box[0] &&
  position[0] <= box[3] &&
  position[1] >= box[1] &&
  position[1] <= box[4] &&
  position[2] >= box[2] &&
  position[2] <= box[5];

/** Whether `inner` lies wholly inside `box`. */
export const containsBox = (box: ReadonlyFloats, inner: ReadonlyFloats): boolean =>
  box[0] <= inner[0] &&
  inner[3] <= box[3] &&
  box[1] <= inner[1] &&
  inner[4] <= box[4] &&
  box[2] <= inner[2] &&
  inner[5] <= box[5];

/** Whether the boxes overlap or touch. */
export const intersectsBox = (left: ReadonlyFloats, right: ReadonlyFloats): boolean =>
  !(
    right[3] < left[0] ||
    right[0] > left[3] ||
    right[4] < left[1] ||
    right[1] > left[4] ||
    right[5] < left[2] ||
    right[2] > left[5]
  );

/** The point in the box closest to `position`. */
export const clampPoint = (out: Floats, box: ReadonlyFloats, position: ReadonlyFloats): Floats =>
  Vector3.set(
    out,
    clamp(position[0], box[0], box[3]),
    clamp(position[1], box[1], box[4]),
    clamp(position[2], box[2], box[5]),
  );

/** The squared distance from `position` to the box, zero inside. */
export const distanceToPointSquared = (box: ReadonlyFloats, position: ReadonlyFloats): number => {
  const dx = position[0] - clamp(position[0], box[0], box[3]);
  const dy = position[1] - clamp(position[1], box[1], box[4]);
  const dz = position[2] - clamp(position[2], box[2], box[5]);
  return dx * dx + dy * dy + dz * dz;
};

/** The distance from `position` to the box, zero inside. */
export const distanceToPoint = (box: ReadonlyFloats, position: ReadonlyFloats): number =>
  Math.sqrt(distanceToPointSquared(box, position));

/** Whether the box and a sphere (`[cx, cy, cz, r]`) overlap. */
export const intersectsSphere = (box: ReadonlyFloats, sphere: ReadonlyFloats): boolean =>
  distanceToPointSquared(box, sphere) <= sphere[3] * sphere[3];

/** Whether the box straddles or touches a plane (`[nx, ny, nz, constant]`). */
export const intersectsPlane = (box: ReadonlyFloats, plane: ReadonlyFloats): boolean => {
  const nx = plane[0],
    ny = plane[1],
    nz = plane[2];
  let lo = 0,
    hi = 0;
  if (nx > 0) {
    lo = nx * box[0];
    hi = nx * box[3];
  } else {
    lo = nx * box[3];
    hi = nx * box[0];
  }
  if (ny > 0) {
    lo += ny * box[1];
    hi += ny * box[4];
  } else {
    lo += ny * box[4];
    hi += ny * box[1];
  }
  if (nz > 0) {
    lo += nz * box[2];
    hi += nz * box[5];
  } else {
    lo += nz * box[5];
    hi += nz * box[2];
  }
  return lo <= -plane[3] && hi >= -plane[3];
};

/** The sphere (`[cx, cy, cz, r]`) through the box's corners; an empty box gives an empty sphere. */
export const getBoundingSphere = (out: Floats, box: ReadonlyFloats): Floats => {
  if (isEmpty(box)) {
    out[0] = 0;
    out[1] = 0;
    out[2] = 0;
    out[3] = -1;
    return out;
  }
  const sx = box[3] - box[0],
    sy = box[4] - box[1],
    sz = box[5] - box[2];
  out[0] = (box[0] + box[3]) / 2;
  out[1] = (box[1] + box[4]) / 2;
  out[2] = (box[2] + box[5]) / 2;
  out[3] = hypot3(sx, sy, sz) / 2;
  return out;
};

/** The overlap of two boxes, empty when they don't meet. */
export const intersect = (out: Box3, first: ReadonlyFloats, second: ReadonlyFloats): Box3 => {
  setComponents(
    out,
    Math.max(first[0], second[0]),
    Math.max(first[1], second[1]),
    Math.max(first[2], second[2]),
    Math.min(first[3], second[3]),
    Math.min(first[4], second[4]),
    Math.min(first[5], second[5]),
  );
  return isEmpty(out) ? makeEmpty(out) : out;
};

/** The smallest box holding both. */
export const union = (out: Box3, first: ReadonlyFloats, second: ReadonlyFloats): Box3 =>
  setComponents(
    out,
    Math.min(first[0], second[0]),
    Math.min(first[1], second[1]),
    Math.min(first[2], second[2]),
    Math.max(first[3], second[3]),
    Math.max(first[4], second[4]),
    Math.max(first[5], second[5]),
  );

export const translate = (out: Box3, box: ReadonlyFloats, offset: ReadonlyFloats): Box3 =>
  setComponents(
    out,
    box[0] + offset[0],
    box[1] + offset[1],
    box[2] + offset[2],
    box[3] + offset[0],
    box[4] + offset[1],
    box[5] + offset[2],
  );

/** The bounds of the box's eight corners through an affine 4×4 matrix. */
export const applyMatrix4 = (out: Box3, box: ReadonlyFloats, matrix: ReadonlyFloats): Box3 => {
  if (isEmpty(box)) return makeEmpty(out);
  // Arvo's method: each output bound is the translation plus, per matrix
  // entry, the smaller (or larger) of that entry times the input min and max.
  const lo = [matrix[12], matrix[13], matrix[14]];
  const hi = [matrix[12], matrix[13], matrix[14]];
  for (let col = 0; col < 3; col++) {
    const a0 = box[col],
      a1 = box[col + 3];
    for (let row = 0; row < 3; row++) {
      const exponent = matrix[col * 4 + row];
      const firstProduct = exponent * a0,
        secondProduct = exponent * a1;
      lo[row] += Math.min(firstProduct, secondProduct);
      hi[row] += Math.max(firstProduct, secondProduct);
    }
  }
  return setComponents(out, lo[0], lo[1], lo[2], hi[0], hi[1], hi[2]);
};

export const equals = (left: ReadonlyFloats, right: ReadonlyFloats): boolean =>
  equalsN(left, right, 6);
