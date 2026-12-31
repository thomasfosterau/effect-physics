/**
 * Planes, as three.js's `Plane`, laid out `[nx, ny, nz, constant]`: the
 * points `p` with `n·p + constant = 0`. The normal is a unit vector except
 * where a function says otherwise.
 */
import * as Schema from "effect/Schema";
import {
  alloc,
  equals as equalsN,
  type Floats,
  type Precision,
  type ReadonlyFloats,
} from "./Floats.ts";
import * as Matrix3 from "./Matrix3.ts";
import * as Vector3 from "./Vector3.ts";

/** Four numbers: the normal at 0–2 and the constant at 3. */
export type Plane = Floats;

/** A plane as an immutable record, for APIs, messages and saves. */
export const Record = Schema.Struct({ normal: Vector3.Record, constant: Schema.Finite });

/** A plane as an immutable record, for APIs, messages and saves. */
export type Record = typeof Record.Type;

/** A new plane, the y–z plane (normal +x) unless given (`f64` unless stated). */
export const make = (nx = 1, ny = 0, nz = 0, constant = 0, precision: Precision = "f64"): Plane =>
  setComponents(alloc(4, precision), nx, ny, nz, constant);

export const clone = (plane: ReadonlyFloats): Plane => copy(alloc(4), plane);

export const setComponents = (
  out: Plane,
  nx: number,
  ny: number,
  nz: number,
  constant: number,
): Plane => {
  out[0] = nx;
  out[1] = ny;
  out[2] = nz;
  out[3] = constant;
  return out;
};

export const set = (out: Plane, normal: ReadonlyFloats, constant: number): Plane =>
  setComponents(out, normal[0], normal[1], normal[2], constant);

export const copy = (out: Plane, plane: ReadonlyFloats): Plane => set(out, plane, plane[3]);

export const toRecord = (plane: ReadonlyFloats): Record => ({
  normal: Vector3.toRecord(plane),
  constant: plane[3],
});

export const fromRecord = (out: Plane, result: Record): Plane =>
  setComponents(out, result.normal.x, result.normal.y, result.normal.z, result.constant);

/** The plane through `point` with the unit `normal`. */
export const setFromNormalAndCoplanarPoint = (
  out: Plane,
  normal: ReadonlyFloats,
  point: ReadonlyFloats,
): Plane => set(out, normal, -Vector3.dot(point, normal));

/** The plane through three points, its normal by the right-hand rule from `first` to `second` to `third`. */
export const setFromCoplanarPoints = (
  out: Plane,
  first: ReadonlyFloats,
  second: ReadonlyFloats,
  third: ReadonlyFloats,
): Plane => {
  const ux = third[0] - second[0],
    uy = third[1] - second[1],
    uz = third[2] - second[2];
  const vx = first[0] - second[0],
    vy = first[1] - second[1],
    vz = first[2] - second[2];
  const ax = first[0],
    ay = first[1],
    az = first[2];
  setComponents(out, uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx, 0);
  Vector3.normalize(out, out);
  out[3] = -(out[0] * ax + out[1] * ay + out[2] * az);
  return out;
};

/** The same plane with a unit normal. */
export const normalize = (out: Plane, plane: ReadonlyFloats): Plane => {
  const quotient = 1 / Vector3.length(plane);
  return setComponents(
    out,
    plane[0] * quotient,
    plane[1] * quotient,
    plane[2] * quotient,
    plane[3] * quotient,
  );
};

/** The same plane facing the other way. */
export const negate = (out: Plane, plane: ReadonlyFloats): Plane =>
  setComponents(out, -plane[0], -plane[1], -plane[2], -plane[3]);

/** The signed distance from `position`: positive on the side the normal points to. */
export const distanceToPoint = (plane: ReadonlyFloats, position: ReadonlyFloats): number =>
  Vector3.dot(plane, position) + plane[3];

/** The signed distance to a sphere's surface (`[cx, cy, cz, r]`): negative when they overlap. */
export const distanceToSphere = (plane: ReadonlyFloats, sphere: ReadonlyFloats): number =>
  distanceToPoint(plane, sphere) - sphere[3];

/** `position` moved along the normal onto the plane. */
export const projectPoint = (
  out: Floats,
  plane: ReadonlyFloats,
  position: ReadonlyFloats,
): Floats => Vector3.addScaledVector(out, position, plane, -distanceToPoint(plane, position));

/** The point on the plane closest to the origin. */
export const coplanarPoint = (out: Floats, plane: ReadonlyFloats): Floats =>
  Vector3.multiplyScalar(out, plane, -plane[3]);

const _n = Vector3.make();
const _p = Vector3.make();
const _normalMatrix = Matrix3.make();

/** The plane through an affine 4×4 matrix. */
export const applyMatrix4 = (out: Plane, plane: ReadonlyFloats, matrix: ReadonlyFloats): Plane => {
  Vector3.applyNormalMatrix(_n, plane, Matrix3.getNormalMatrix(_normalMatrix, matrix));
  Vector3.applyMatrix4(_p, coplanarPoint(_p, plane), matrix);
  return setFromNormalAndCoplanarPoint(out, _n, _p);
};

export const translate = (out: Plane, plane: ReadonlyFloats, offset: ReadonlyFloats): Plane =>
  set(out, plane, plane[3] - Vector3.dot(offset, plane));

export const equals = (left: ReadonlyFloats, right: ReadonlyFloats): boolean =>
  equalsN(left, right, 4);
