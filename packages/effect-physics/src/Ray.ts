/**
 * Rays, as three.js's `Ray`, laid out `[ox, oy, oz, dx, dy, dz]`: an origin
 * and a unit direction. Intersections write the hit point into `out` and
 * return whether there was one.
 */
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import {
  alloc,
  type Floats,
  type Precision,
  equals as equalsN,
  type ReadonlyFloats,
} from "./Floats.ts";
import * as Vector3 from "./Vector3.ts";
import { hypot3 } from "./internal/hypot.ts";

/** Six numbers: the origin at 0–2 and the unit direction at 3–5. */
export type Ray = Floats;

/** A ray as an immutable record, for APIs, messages and saves. */
export const Record = Schema.Struct({ origin: Vector3.Record, direction: Vector3.Record });

/** A ray as an immutable record, for APIs, messages and saves. */
export type Record = typeof Record.Type;

const setComponents = (
  out: Ray,
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
): Ray => {
  out[0] = ox;
  out[1] = oy;
  out[2] = oz;
  out[3] = dx;
  out[4] = dy;
  out[5] = dz;
  return out;
};

/** A new ray from the origin along −z (`f64` unless stated). */
export const make = (precision: Precision = "f64"): Ray =>
  setComponents(alloc(6, precision), 0, 0, 0, 0, 0, -1);

export const clone = (ray: ReadonlyFloats): Ray => copy(alloc(6), ray);

export const set = (out: Ray, origin: ReadonlyFloats, direction: ReadonlyFloats): Ray =>
  setComponents(out, origin[0], origin[1], origin[2], direction[0], direction[1], direction[2]);

export const copy = (out: Ray, ray: ReadonlyFloats): Ray =>
  setComponents(out, ray[0], ray[1], ray[2], ray[3], ray[4], ray[5]);

export const toRecord = (ray: ReadonlyFloats): Record => ({
  origin: { x: ray[0], y: ray[1], z: ray[2] },
  direction: { x: ray[3], y: ray[4], z: ray[5] },
});

export const fromRecord = (out: Ray, r: Record): Ray =>
  setComponents(
    out,
    r.origin.x,
    r.origin.y,
    r.origin.z,
    r.direction.x,
    r.direction.y,
    r.direction.z,
  );

/** The point `t` along the ray. */
export const at = (out: Floats, ray: ReadonlyFloats, t: number): Floats =>
  Vector3.set(out, ray[0] + ray[3] * t, ray[1] + ray[4] * t, ray[2] + ray[5] * t);

/** The ray turned to point at `target`. */
export const lookAt = (out: Ray, ray: ReadonlyFloats, target: ReadonlyFloats): Ray => {
  const ox = ray[0],
    oy = ray[1],
    oz = ray[2];
  const dx = target[0] - ox,
    dy = target[1] - oy,
    dz = target[2] - oz;
  const k = 1 / (hypot3(dx, dy, dz) || 1);
  return setComponents(out, ox, oy, oz, dx * k, dy * k, dz * k);
};

/** The ray with its origin moved `t` along it. */
export const recast = (out: Ray, ray: ReadonlyFloats, t: number): Ray =>
  setComponents(
    out,
    ray[0] + ray[3] * t,
    ray[1] + ray[4] * t,
    ray[2] + ray[5] * t,
    ray[3],
    ray[4],
    ray[5],
  );

const along = (ray: ReadonlyFloats, p: ReadonlyFloats): number =>
  (p[0] - ray[0]) * ray[3] + (p[1] - ray[1]) * ray[4] + (p[2] - ray[2]) * ray[5];

/** The point on the ray closest to `p` (the origin when `p` is behind it). */
export const closestPointToPoint = (out: Floats, ray: ReadonlyFloats, p: ReadonlyFloats): Floats =>
  at(out, ray, Math.max(0, along(ray, p)));

const _v = Vector3.make();

export const distanceSqToPoint = (ray: ReadonlyFloats, p: ReadonlyFloats): number =>
  Vector3.distanceToSquared(closestPointToPoint(_v, ray, p), p);

export const distanceToPoint = (ray: ReadonlyFloats, p: ReadonlyFloats): number =>
  Math.sqrt(distanceSqToPoint(ray, p));

/** How far along the ray it meets a plane (`[nx, ny, nz, constant]`), if it does. */
export const distanceToPlane = (
  ray: ReadonlyFloats,
  plane: ReadonlyFloats,
): Option.Option<number> => {
  const denominator = plane[0] * ray[3] + plane[1] * ray[4] + plane[2] * ray[5];
  const offset = plane[0] * ray[0] + plane[1] * ray[1] + plane[2] * ray[2] + plane[3];
  if (denominator === 0) return offset === 0 ? Option.some(0) : Option.none();
  const t = -offset / denominator;
  return t >= 0 ? Option.some(t) : Option.none();
};

/** Writes where the ray meets a plane into `out`; false (and `out` untouched) if it doesn't. */
export const intersectPlane = (
  out: Floats,
  ray: ReadonlyFloats,
  plane: ReadonlyFloats,
): boolean => {
  const t = distanceToPlane(ray, plane);
  if (Option.isNone(t)) return false;
  at(out, ray, t.value);
  return true;
};

/** Whether the ray meets a plane. */
export const intersectsPlane = (ray: ReadonlyFloats, plane: ReadonlyFloats): boolean => {
  const d = plane[0] * ray[0] + plane[1] * ray[1] + plane[2] * ray[2] + plane[3];
  if (d === 0) return true;
  const denominator = plane[0] * ray[3] + plane[1] * ray[4] + plane[2] * ray[5];
  return denominator * d < 0;
};

/** Writes the first point where the ray meets a sphere (`[cx, cy, cz, r]`) into `out`. */
export const intersectSphere = (
  out: Floats,
  ray: ReadonlyFloats,
  sphere: ReadonlyFloats,
): boolean => {
  const tca = along(ray, sphere);
  const d2 = Vector3.distanceToSquared(ray, sphere) - tca * tca;
  const r2 = sphere[3] * sphere[3];
  if (d2 > r2) return false;
  const thc = Math.sqrt(r2 - d2);
  const t0 = tca - thc,
    t1 = tca + thc;
  if (t1 < 0) return false;
  at(out, ray, t0 < 0 ? t1 : t0);
  return true;
};

/** Whether the ray meets a sphere. */
export const intersectsSphere = (ray: ReadonlyFloats, sphere: ReadonlyFloats): boolean =>
  distanceSqToPoint(ray, sphere) <= sphere[3] * sphere[3];

/** Writes the first point where the ray meets a box (`[min, max]`) into `out` (the slab method). */
// fallow-ignore-next-line complexity -- the slab method, branch for branch as three.js has it
export const intersectBox = (out: Floats, ray: ReadonlyFloats, box: ReadonlyFloats): boolean => {
  const ox = ray[0],
    oy = ray[1],
    oz = ray[2];
  const ix = 1 / ray[3],
    iy = 1 / ray[4],
    iz = 1 / ray[5];
  let tmin = ix >= 0 ? (box[0] - ox) * ix : (box[3] - ox) * ix;
  let tmax = ix >= 0 ? (box[3] - ox) * ix : (box[0] - ox) * ix;
  const tymin = iy >= 0 ? (box[1] - oy) * iy : (box[4] - oy) * iy;
  const tymax = iy >= 0 ? (box[4] - oy) * iy : (box[1] - oy) * iy;
  if (tmin > tymax || tymin > tmax) return false;
  // NaN comes from 0 · ∞ when the origin lies on a slab boundary.
  if (tymin > tmin || Number.isNaN(tmin)) tmin = tymin;
  if (tymax < tmax || Number.isNaN(tmax)) tmax = tymax;
  const tzmin = iz >= 0 ? (box[2] - oz) * iz : (box[5] - oz) * iz;
  const tzmax = iz >= 0 ? (box[5] - oz) * iz : (box[2] - oz) * iz;
  if (tmin > tzmax || tzmin > tmax) return false;
  if (tzmin > tmin || Number.isNaN(tmin)) tmin = tzmin;
  if (tzmax < tmax || Number.isNaN(tmax)) tmax = tzmax;
  if (tmax < 0) return false;
  at(out, ray, tmin >= 0 ? tmin : tmax);
  return true;
};

/** Whether the ray meets a box. */
export const intersectsBox = (ray: ReadonlyFloats, box: ReadonlyFloats): boolean =>
  intersectBox(_v, ray, box);

/**
 * Writes where the ray meets triangle `a`, `b`, `c` into `out`. With
 * `backfaceCulling`, a triangle wound clockwise as seen from the ray is
 * missed. The test is watertight (Woop, Benthin and Wald, 2013): a ray
 * through a shared edge or vertex hits one of the triangles around it.
 */
// fallow-ignore-next-line complexity -- the published algorithm, kept branch for branch
export const intersectTriangle = (
  out: Floats,
  ray: ReadonlyFloats,
  a: ReadonlyFloats,
  b: ReadonlyFloats,
  c: ReadonlyFloats,
  backfaceCulling = false,
): boolean => {
  const ox = ray[0],
    oy = ray[1],
    oz = ray[2];
  const dx = ray[3],
    dy = ray[4],
    dz = ray[5];
  const aox = a[0] - ox,
    aoy = a[1] - oy,
    aoz = a[2] - oz;
  const box = b[0] - ox,
    boy = b[1] - oy,
    boz = b[2] - oz;
  const cox = c[0] - ox,
    coy = c[1] - oy,
    coz = c[2] - oz;
  const adx = Math.abs(dx),
    ady = Math.abs(dy),
    adz = Math.abs(dz);
  // Relabel the axes so the direction's largest component is "z", keeping
  // the winding: the triangle is then sheared into the ray's own frame.
  let dkx: number, dky: number, dkz: number;
  let akx: number, aky: number, akz: number;
  let bkx: number, bky: number, bkz: number;
  let ckx: number, cky: number, ckz: number;
  if (adx >= ady && adx >= adz) {
    dkz = dx;
    akz = aox;
    bkz = box;
    ckz = cox;
    if (dx >= 0) {
      dkx = dy;
      dky = dz;
      akx = aoy;
      aky = aoz;
      bkx = boy;
      bky = boz;
      ckx = coy;
      cky = coz;
    } else {
      dkx = dz;
      dky = dy;
      akx = aoz;
      aky = aoy;
      bkx = boz;
      bky = boy;
      ckx = coz;
      cky = coy;
    }
  } else if (ady >= adz) {
    dkz = dy;
    akz = aoy;
    bkz = boy;
    ckz = coy;
    if (dy >= 0) {
      dkx = dz;
      dky = dx;
      akx = aoz;
      aky = aox;
      bkx = boz;
      bky = box;
      ckx = coz;
      cky = cox;
    } else {
      dkx = dx;
      dky = dz;
      akx = aox;
      aky = aoz;
      bkx = box;
      bky = boz;
      ckx = cox;
      cky = coz;
    }
  } else {
    dkz = dz;
    akz = aoz;
    bkz = boz;
    ckz = coz;
    if (dz >= 0) {
      dkx = dx;
      dky = dy;
      akx = aox;
      aky = aoy;
      bkx = box;
      bky = boy;
      ckx = cox;
      cky = coy;
    } else {
      dkx = dy;
      dky = dx;
      akx = aoy;
      aky = aox;
      bkx = boy;
      bky = box;
      ckx = coy;
      cky = cox;
    }
  }
  if (dkz === 0) return false;
  const sx = dkx / dkz,
    sy = dky / dkz,
    sz = 1 / dkz;
  const ax = akx - sx * akz,
    ay = aky - sy * akz;
  const bx = bkx - sx * bkz,
    by = bky - sy * bkz;
  const cx = ckx - sx * ckz,
    cy = cky - sy * ckz;
  const u = cx * by - cy * bx;
  const v = ax * cy - ay * cx;
  const w = bx * ay - by * ax;
  const anyNegative = u < 0 || v < 0 || w < 0;
  if (backfaceCulling ? anyNegative : anyNegative && (u > 0 || v > 0 || w > 0)) return false;
  const det = u + v + w;
  if (det === 0) return false;
  const tScaled = sz * (u * akz + v * bkz + w * ckz);
  if (det > 0 ? tScaled < 0 : tScaled > 0) return false;
  at(out, ray, tScaled / det);
  return true;
};

const _o = Vector3.make();
const _d = Vector3.make();

/** The ray through a 4×4 matrix: its origin as a point, its direction as a direction. */
export const applyMatrix4 = (out: Ray, ray: ReadonlyFloats, m: ReadonlyFloats): Ray => {
  Vector3.applyMatrix4(_o, ray, m);
  Vector3.transformDirection(_d, Vector3.set(_d, ray[3], ray[4], ray[5]), m);
  return set(out, _o, _d);
};

export const equals = (a: ReadonlyFloats, b: ReadonlyFloats): boolean => equalsN(a, b, 6);
