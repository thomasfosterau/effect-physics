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

export const fromRecord = (out: Box3, r: Record): Box3 =>
  setComponents(out, r.min.x, r.min.y, r.min.z, r.max.x, r.max.y, r.max.z);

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
  for (let i = 0, j = 0; i < count; i++, j += stride) {
    const x = xs[j],
      y = ys[j + offset],
      z = zs[j + 2 * offset];
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (z < z0) z0 = z;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
    if (z > z1) z1 = z;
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
  for (const p of points) expandByPoint(out, out, p);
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

export const expandByPoint = (out: Box3, box: ReadonlyFloats, p: ReadonlyFloats): Box3 =>
  setComponents(
    out,
    Math.min(box[0], p[0]),
    Math.min(box[1], p[1]),
    Math.min(box[2], p[2]),
    Math.max(box[3], p[0]),
    Math.max(box[4], p[1]),
    Math.max(box[5], p[2]),
  );

/** The box grown by `v` on each side, axis by axis. */
export const expandByVector = (out: Box3, box: ReadonlyFloats, v: ReadonlyFloats): Box3 =>
  setComponents(
    out,
    box[0] - v[0],
    box[1] - v[1],
    box[2] - v[2],
    box[3] + v[0],
    box[4] + v[1],
    box[5] + v[2],
  );

export const expandByScalar = (out: Box3, box: ReadonlyFloats, s: number): Box3 =>
  setComponents(out, box[0] - s, box[1] - s, box[2] - s, box[3] + s, box[4] + s, box[5] + s);

/** Whether `p` is inside or on the boundary. */
export const containsPoint = (box: ReadonlyFloats, p: ReadonlyFloats): boolean =>
  p[0] >= box[0] &&
  p[0] <= box[3] &&
  p[1] >= box[1] &&
  p[1] <= box[4] &&
  p[2] >= box[2] &&
  p[2] <= box[5];

/** Whether `inner` lies wholly inside `box`. */
export const containsBox = (box: ReadonlyFloats, inner: ReadonlyFloats): boolean =>
  box[0] <= inner[0] &&
  inner[3] <= box[3] &&
  box[1] <= inner[1] &&
  inner[4] <= box[4] &&
  box[2] <= inner[2] &&
  inner[5] <= box[5];

/** Whether the boxes overlap or touch. */
export const intersectsBox = (a: ReadonlyFloats, b: ReadonlyFloats): boolean =>
  !(b[3] < a[0] || b[0] > a[3] || b[4] < a[1] || b[1] > a[4] || b[5] < a[2] || b[2] > a[5]);

/** The point in the box closest to `p`. */
export const clampPoint = (out: Floats, box: ReadonlyFloats, p: ReadonlyFloats): Floats =>
  Vector3.set(
    out,
    clamp(p[0], box[0], box[3]),
    clamp(p[1], box[1], box[4]),
    clamp(p[2], box[2], box[5]),
  );

/** The squared distance from `p` to the box, zero inside. */
export const distanceToPointSquared = (box: ReadonlyFloats, p: ReadonlyFloats): number => {
  const dx = p[0] - clamp(p[0], box[0], box[3]);
  const dy = p[1] - clamp(p[1], box[1], box[4]);
  const dz = p[2] - clamp(p[2], box[2], box[5]);
  return dx * dx + dy * dy + dz * dz;
};

/** The distance from `p` to the box, zero inside. */
export const distanceToPoint = (box: ReadonlyFloats, p: ReadonlyFloats): number =>
  Math.sqrt(distanceToPointSquared(box, p));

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
export const intersect = (out: Box3, a: ReadonlyFloats, b: ReadonlyFloats): Box3 => {
  setComponents(
    out,
    Math.max(a[0], b[0]),
    Math.max(a[1], b[1]),
    Math.max(a[2], b[2]),
    Math.min(a[3], b[3]),
    Math.min(a[4], b[4]),
    Math.min(a[5], b[5]),
  );
  return isEmpty(out) ? makeEmpty(out) : out;
};

/** The smallest box holding both. */
export const union = (out: Box3, a: ReadonlyFloats, b: ReadonlyFloats): Box3 =>
  setComponents(
    out,
    Math.min(a[0], b[0]),
    Math.min(a[1], b[1]),
    Math.min(a[2], b[2]),
    Math.max(a[3], b[3]),
    Math.max(a[4], b[4]),
    Math.max(a[5], b[5]),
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
export const applyMatrix4 = (out: Box3, box: ReadonlyFloats, m: ReadonlyFloats): Box3 => {
  if (isEmpty(box)) return makeEmpty(out);
  // Arvo's method: each output bound is the translation plus, per matrix
  // entry, the smaller (or larger) of that entry times the input min and max.
  const lo = [m[12], m[13], m[14]];
  const hi = [m[12], m[13], m[14]];
  for (let col = 0; col < 3; col++) {
    const a0 = box[col],
      a1 = box[col + 3];
    for (let row = 0; row < 3; row++) {
      const e = m[col * 4 + row];
      const p = e * a0,
        q = e * a1;
      lo[row] += Math.min(p, q);
      hi[row] += Math.max(p, q);
    }
  }
  return setComponents(out, lo[0], lo[1], lo[2], hi[0], hi[1], hi[2]);
};

export const equals = (a: ReadonlyFloats, b: ReadonlyFloats): boolean => equalsN(a, b, 6);
