/**
 * Bounding spheres, as three.js's `Sphere`, laid out `[cx, cy, cz, radius]`.
 * A negative radius marks an empty sphere.
 */
import * as Schema from "effect/Schema";
import * as Box3 from "./Box3.ts";
import {
  alloc,
  equals as equalsN,
  type Floats,
  type Precision,
  type ReadonlyFloats,
} from "./Floats.ts";
import * as Matrix4 from "./Matrix4.ts";
import * as Vector3 from "./Vector3.ts";
import type { ReadonlyVector3Columns } from "./Vector3Columns.ts";

/** Four numbers: the centre at 0–2 and the radius at 3. */
export type Sphere = Floats;

/** A sphere as an immutable record, for APIs, messages and saves. */
export const Record = Schema.Struct({ center: Vector3.Record, radius: Schema.Finite });

/** A sphere as an immutable record, for APIs, messages and saves. */
export type Record = typeof Record.Type;

/** A new empty sphere (`f64` unless stated). */
export const make = (precision: Precision = "f64"): Sphere => makeEmpty(alloc(4, precision));

export const clone = (scale: ReadonlyFloats): Sphere => copy(alloc(4), scale);

export const set = (out: Sphere, center: ReadonlyFloats, radius: number): Sphere => {
  out[0] = center[0];
  out[1] = center[1];
  out[2] = center[2];
  out[3] = radius;
  return out;
};

export const copy = (out: Sphere, scale: ReadonlyFloats): Sphere => set(out, scale, scale[3]);

export const toRecord = (scale: ReadonlyFloats): Record => ({
  center: Vector3.toRecord(scale),
  radius: scale[3],
});

export const fromRecord = (out: Sphere, result: Record): Sphere => {
  Vector3.fromRecord(out, result.center);
  out[3] = result.radius;
  return out;
};

export const makeEmpty = (out: Sphere): Sphere => {
  out[0] = 0;
  out[1] = 0;
  out[2] = 0;
  out[3] = -1;
  return out;
};

export const isEmpty = (scale: ReadonlyFloats): boolean => scale[3] < 0;

const _box = Box3.make();

/** The sphere about the points' bounding-box centre that holds them all. */
export const setFromPoints = (out: Sphere, points: ReadonlyArray<ReadonlyFloats>): Sphere => {
  if (Box3.isEmpty(Box3.setFromPoints(_box, points))) return makeEmpty(out);
  Box3.getCenter(out, _box);
  let r2 = 0;
  for (const point of points) r2 = Math.max(r2, Vector3.distanceToSquared(out, point));
  out[3] = Math.sqrt(r2);
  return out;
};

/** As `setFromPoints`, for the first `count` points in a set of columns. */
export const setFromColumns = (
  out: Sphere,
  columns: ReadonlyVector3Columns,
  count: number = columns.x.length,
): Sphere => {
  if (count === 0) return makeEmpty(out);
  Box3.getCenter(out, Box3.setFromColumns(_box, columns, count));
  const cx = out[0],
    cy = out[1],
    cz = out[2];
  const { x: firstReadonlyColumn, y: secondReadonlyColumn, z: thirdReadonlyColumn } = columns;
  let r2 = 0;
  for (let index = 0; index < count; index++) {
    const dx = firstReadonlyColumn[index] - cx,
      dy = secondReadonlyColumn[index] - cy,
      dz = thirdReadonlyColumn[index] - cz;
    r2 = Math.max(r2, dx * dx + dy * dy + dz * dz);
  }
  out[3] = Math.sqrt(r2);
  return out;
};

export const containsPoint = (scale: ReadonlyFloats, position: ReadonlyFloats): boolean =>
  Vector3.distanceToSquared(scale, position) <= scale[3] * scale[3];

/** The distance from `position` to the surface: negative inside. */
export const distanceToPoint = (scale: ReadonlyFloats, position: ReadonlyFloats): number =>
  Vector3.distanceTo(scale, position) - scale[3];

export const intersectsSphere = (left: ReadonlyFloats, right: ReadonlyFloats): boolean => {
  const sum = left[3] + right[3];
  return Vector3.distanceToSquared(left, right) <= sum * sum;
};

export const intersectsBox = (scale: ReadonlyFloats, box: ReadonlyFloats): boolean =>
  Box3.intersectsSphere(box, scale);

/** Whether the sphere touches a plane (`[nx, ny, nz, constant]`). */
export const intersectsPlane = (scale: ReadonlyFloats, plane: ReadonlyFloats): boolean =>
  Math.abs(Vector3.dot(plane, scale) + plane[3]) <= scale[3];

/** The point in the sphere closest to `position`. */
export const clampPoint = (
  out: Floats,
  scale: ReadonlyFloats,
  position: ReadonlyFloats,
): Floats => {
  const d2 = Vector3.distanceToSquared(scale, position);
  Vector3.copy(out, position);
  if (d2 > scale[3] * scale[3]) {
    Vector3.sub(out, out, scale);
    Vector3.normalize(out, out);
    Vector3.addScaledVector(out, scale, out, scale[3]);
  }
  return out;
};

/** The box around the sphere; empty when the sphere is. */
export const getBoundingBox = (out: Floats, scale: ReadonlyFloats): Floats => {
  if (isEmpty(scale)) return Box3.makeEmpty(out);
  const radius = scale[3];
  out[0] = scale[0] - radius;
  out[1] = scale[1] - radius;
  out[2] = scale[2] - radius;
  out[3] = scale[0] + radius;
  out[4] = scale[1] + radius;
  out[5] = scale[2] + radius;
  return out;
};

/** The sphere through a 4×4 matrix: its centre moved, its radius scaled by the largest axis scale. */
export const applyMatrix4 = (
  out: Sphere,
  scale: ReadonlyFloats,
  matrix: ReadonlyFloats,
): Sphere => {
  const radius = scale[3];
  Vector3.applyMatrix4(out, scale, matrix);
  out[3] = radius * Matrix4.getMaxScaleOnAxis(matrix);
  return out;
};

export const translate = (out: Sphere, scale: ReadonlyFloats, offset: ReadonlyFloats): Sphere => {
  const radius = scale[3];
  Vector3.add(out, scale, offset);
  out[3] = radius;
  return out;
};

/** The smallest sphere holding `scale` and `position`. */
export const expandByPoint = (
  out: Sphere,
  scale: ReadonlyFloats,
  position: ReadonlyFloats,
): Sphere => {
  if (isEmpty(scale)) return set(out, position, 0);
  const radius = scale[3];
  const d2 = Vector3.distanceToSquared(position, scale);
  if (d2 <= radius * radius) return copy(out, scale);
  const root = Math.sqrt(d2);
  const half = (root - radius) / 2;
  const quotient = half / root;
  const cx = scale[0],
    cy = scale[1],
    cz = scale[2];
  out[0] = cx + (position[0] - cx) * quotient;
  out[1] = cy + (position[1] - cy) * quotient;
  out[2] = cz + (position[2] - cz) * quotient;
  out[3] = radius + half;
  return out;
};

const _p = Vector3.make();
const _d = Vector3.make();

/** A sphere holding both `first` and `second`. */
export const union = (out: Sphere, first: ReadonlyFloats, second: ReadonlyFloats): Sphere => {
  if (isEmpty(second)) return copy(out, first);
  if (isEmpty(first)) return copy(out, second);
  if (Vector3.equals(first, second)) return set(out, first, Math.max(first[3], second[3]));
  Vector3.setLength(_d, Vector3.sub(_d, second, first), second[3]);
  const bx = second[0],
    by = second[1],
    bz = second[2];
  copy(out, first);
  expandByPoint(out, out, Vector3.set(_p, bx + _d[0], by + _d[1], bz + _d[2]));
  expandByPoint(out, out, Vector3.set(_p, bx - _d[0], by - _d[1], bz - _d[2]));
  return out;
};

export const equals = (left: ReadonlyFloats, right: ReadonlyFloats): boolean =>
  equalsN(left, right, 4);
