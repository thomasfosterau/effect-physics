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

export const clone = (s: ReadonlyFloats): Sphere => copy(alloc(4), s);

export const set = (out: Sphere, center: ReadonlyFloats, radius: number): Sphere => {
  out[0] = center[0];
  out[1] = center[1];
  out[2] = center[2];
  out[3] = radius;
  return out;
};

export const copy = (out: Sphere, s: ReadonlyFloats): Sphere => set(out, s, s[3]);

export const toRecord = (s: ReadonlyFloats): Record => ({
  center: Vector3.toRecord(s),
  radius: s[3],
});

export const fromRecord = (out: Sphere, r: Record): Sphere => {
  Vector3.fromRecord(out, r.center);
  out[3] = r.radius;
  return out;
};

export const makeEmpty = (out: Sphere): Sphere => {
  out[0] = 0;
  out[1] = 0;
  out[2] = 0;
  out[3] = -1;
  return out;
};

export const isEmpty = (s: ReadonlyFloats): boolean => s[3] < 0;

const _box = Box3.make();

/** The sphere about the points' bounding-box centre that holds them all. */
export const setFromPoints = (out: Sphere, points: ReadonlyArray<ReadonlyFloats>): Sphere => {
  if (Box3.isEmpty(Box3.setFromPoints(_box, points))) return makeEmpty(out);
  Box3.getCenter(out, _box);
  let r2 = 0;
  for (const p of points) r2 = Math.max(r2, Vector3.distanceToSquared(out, p));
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
  const { x, y, z } = columns;
  let r2 = 0;
  for (let i = 0; i < count; i++) {
    const dx = x[i] - cx,
      dy = y[i] - cy,
      dz = z[i] - cz;
    r2 = Math.max(r2, dx * dx + dy * dy + dz * dz);
  }
  out[3] = Math.sqrt(r2);
  return out;
};

export const containsPoint = (s: ReadonlyFloats, p: ReadonlyFloats): boolean =>
  Vector3.distanceToSquared(s, p) <= s[3] * s[3];

/** The distance from `p` to the surface: negative inside. */
export const distanceToPoint = (s: ReadonlyFloats, p: ReadonlyFloats): number =>
  Vector3.distanceTo(s, p) - s[3];

export const intersectsSphere = (a: ReadonlyFloats, b: ReadonlyFloats): boolean => {
  const r = a[3] + b[3];
  return Vector3.distanceToSquared(a, b) <= r * r;
};

export const intersectsBox = (s: ReadonlyFloats, box: ReadonlyFloats): boolean =>
  Box3.intersectsSphere(box, s);

/** Whether the sphere touches a plane (`[nx, ny, nz, constant]`). */
export const intersectsPlane = (s: ReadonlyFloats, plane: ReadonlyFloats): boolean =>
  Math.abs(Vector3.dot(plane, s) + plane[3]) <= s[3];

/** The point in the sphere closest to `p`. */
export const clampPoint = (out: Floats, s: ReadonlyFloats, p: ReadonlyFloats): Floats => {
  const d2 = Vector3.distanceToSquared(s, p);
  Vector3.copy(out, p);
  if (d2 > s[3] * s[3]) {
    Vector3.sub(out, out, s);
    Vector3.normalize(out, out);
    Vector3.addScaledVector(out, s, out, s[3]);
  }
  return out;
};

/** The box around the sphere; empty when the sphere is. */
export const getBoundingBox = (out: Floats, s: ReadonlyFloats): Floats => {
  if (isEmpty(s)) return Box3.makeEmpty(out);
  const r = s[3];
  out[0] = s[0] - r;
  out[1] = s[1] - r;
  out[2] = s[2] - r;
  out[3] = s[0] + r;
  out[4] = s[1] + r;
  out[5] = s[2] + r;
  return out;
};

/** The sphere through a 4×4 matrix: its centre moved, its radius scaled by the largest axis scale. */
export const applyMatrix4 = (out: Sphere, s: ReadonlyFloats, m: ReadonlyFloats): Sphere => {
  const r = s[3];
  Vector3.applyMatrix4(out, s, m);
  out[3] = r * Matrix4.getMaxScaleOnAxis(m);
  return out;
};

export const translate = (out: Sphere, s: ReadonlyFloats, offset: ReadonlyFloats): Sphere => {
  const r = s[3];
  Vector3.add(out, s, offset);
  out[3] = r;
  return out;
};

/** The smallest sphere holding `s` and `p`. */
export const expandByPoint = (out: Sphere, s: ReadonlyFloats, p: ReadonlyFloats): Sphere => {
  if (isEmpty(s)) return set(out, p, 0);
  const r = s[3];
  const d2 = Vector3.distanceToSquared(p, s);
  if (d2 <= r * r) return copy(out, s);
  const d = Math.sqrt(d2);
  const half = (d - r) / 2;
  const k = half / d;
  const cx = s[0],
    cy = s[1],
    cz = s[2];
  out[0] = cx + (p[0] - cx) * k;
  out[1] = cy + (p[1] - cy) * k;
  out[2] = cz + (p[2] - cz) * k;
  out[3] = r + half;
  return out;
};

const _p = Vector3.make();
const _d = Vector3.make();

/** A sphere holding both `a` and `b`. */
export const union = (out: Sphere, a: ReadonlyFloats, b: ReadonlyFloats): Sphere => {
  if (isEmpty(b)) return copy(out, a);
  if (isEmpty(a)) return copy(out, b);
  if (Vector3.equals(a, b)) return set(out, a, Math.max(a[3], b[3]));
  Vector3.setLength(_d, Vector3.sub(_d, b, a), b[3]);
  const bx = b[0],
    by = b[1],
    bz = b[2];
  copy(out, a);
  expandByPoint(out, out, Vector3.set(_p, bx + _d[0], by + _d[1], bz + _d[2]));
  expandByPoint(out, out, Vector3.set(_p, bx - _d[0], by - _d[1], bz - _d[2]));
  return out;
};

export const equals = (a: ReadonlyFloats, b: ReadonlyFloats): boolean => equalsN(a, b, 4);
