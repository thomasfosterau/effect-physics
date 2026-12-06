/**
 * Collision shapes, closest points and contact generation. Shapes reuse the
 * geometry layouts (`Sphere`, `Box3` for axis-aligned boxes, `Plane`) and add
 * `Capsule`, laid out `[ax, ay, az, bx, by, bz, radius]` like three.js's
 * `Capsule` addon. A contact is written into `out` and a function returns
 * whether the shapes touch; on a miss `out` is left untouched.
 */
import { alloc, type Floats, type Precision, type ReadonlyFloats } from "./Floats.ts";
import { hypot3 } from "./internal/hypot.ts";

/** Seven numbers: the end centres `a` at 0–2 and `b` at 3–5, and the radius at 6. */
export type Capsule = Floats;

/** A new capsule (`f64` unless stated). */
export const makeCapsule = (
  a: ReadonlyFloats = [0, 0, 0],
  b: ReadonlyFloats = [0, 1, 0],
  radius = 0.5,
  precision: Precision = "f64",
): Capsule => setCapsule(alloc(7, precision), a, b, radius);

export const setCapsule = (
  out: Capsule,
  a: ReadonlyFloats,
  b: ReadonlyFloats,
  radius: number,
): Capsule => {
  out[0] = a[0];
  out[1] = a[1];
  out[2] = a[2];
  out[3] = b[0];
  out[4] = b[1];
  out[5] = b[2];
  out[6] = radius;
  return out;
};

/**
 * Seven numbers: the unit normal at 0–2, pointing from the second shape
 * towards the first (the direction to push the first out, as a plane's
 * normal does for whatever lies on it); the depth of overlap at 3; and the
 * contact point, midway between the two surfaces, at 4–6.
 */
export type Contact = Floats;

/** A new contact (`f64` unless stated). */
export const makeContact = (precision: Precision = "f64"): Contact => alloc(7, precision);

const writeContact = (
  out: Contact,
  nx: number,
  ny: number,
  nz: number,
  depth: number,
  px: number,
  py: number,
  pz: number,
): true => {
  out[0] = nx;
  out[1] = ny;
  out[2] = nz;
  out[3] = depth;
  out[4] = px;
  out[5] = py;
  out[6] = pz;
  return true;
};

/**
 * The parameter in [0, 1] of the point on segment `a`–`b` (offsets `ao` and
 * `bo` into their arrays) closest to `p`.
 */
const segmentParameter = (
  a: ReadonlyFloats,
  ao: number,
  b: ReadonlyFloats,
  bo: number,
  px: number,
  py: number,
  pz: number,
): number => {
  const dx = b[bo] - a[ao];
  const dy = b[bo + 1] - a[ao + 1];
  const dz = b[bo + 2] - a[ao + 2];
  const ll = dx * dx + dy * dy + dz * dz;
  if (ll === 0) return 0;
  const t = ((px - a[ao]) * dx + (py - a[ao + 1]) * dy + (pz - a[ao + 2]) * dz) / ll;
  return t < 0 ? 0 : t > 1 ? 1 : t;
};

/** The point on segment `a`–`b` closest to `p`. */
export const closestPointOnSegment = (
  out: Floats,
  a: ReadonlyFloats,
  b: ReadonlyFloats,
  p: ReadonlyFloats,
): Floats => {
  const t = segmentParameter(a, 0, b, 0, p[0], p[1], p[2]);
  out[0] = a[0] + (b[0] - a[0]) * t;
  out[1] = a[1] + (b[1] - a[1]) * t;
  out[2] = a[2] + (b[2] - a[2]) * t;
  return out;
};

/**
 * The closest points between segments `p0`–`p1` and `q0`–`q1` (Ericson,
 * _Real-Time Collision Detection_, 5.1.9), written into `outP` and `outQ`.
 * Parallel segments get one of the closest pairs.
 */
export const closestPointsSegmentSegment = (
  outP: Floats,
  outQ: Floats,
  p0: ReadonlyFloats,
  p1: ReadonlyFloats,
  q0: ReadonlyFloats,
  q1: ReadonlyFloats,
): void => segmentSegment(outP, outQ, p0, 0, p1, 0, q0, 0, q1, 0);

const segmentSegment = (
  outP: Floats,
  outQ: Floats,
  p: ReadonlyFloats,
  p0: number,
  pEnd: ReadonlyFloats,
  p1: number,
  q: ReadonlyFloats,
  q0: number,
  qEnd: ReadonlyFloats,
  q1: number,
): void => {
  const d1x = pEnd[p1] - p[p0];
  const d1y = pEnd[p1 + 1] - p[p0 + 1];
  const d1z = pEnd[p1 + 2] - p[p0 + 2];
  const d2x = qEnd[q1] - q[q0];
  const d2y = qEnd[q1 + 1] - q[q0 + 1];
  const d2z = qEnd[q1 + 2] - q[q0 + 2];
  const rx = p[p0] - q[q0];
  const ry = p[p0 + 1] - q[q0 + 1];
  const rz = p[p0 + 2] - q[q0 + 2];
  const a = d1x * d1x + d1y * d1y + d1z * d1z;
  const e = d2x * d2x + d2y * d2y + d2z * d2z;
  const f = d2x * rx + d2y * ry + d2z * rz;
  let s = 0;
  let t = 0;
  if (a === 0 && e === 0) {
    s = 0;
    t = 0;
  } else if (a === 0) {
    t = clamp01(f / e);
  } else {
    const c = d1x * rx + d1y * ry + d1z * rz;
    if (e === 0) {
      s = clamp01(-c / a);
    } else {
      const b = d1x * d2x + d1y * d2y + d1z * d2z;
      const denominator = a * e - b * b;
      s = denominator === 0 ? 0 : clamp01((b * f - c * e) / denominator);
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = clamp01(-c / a);
      } else if (t > 1) {
        t = 1;
        s = clamp01((b - c) / a);
      }
    }
  }
  outP[0] = p[p0] + d1x * s;
  outP[1] = p[p0 + 1] + d1y * s;
  outP[2] = p[p0 + 2] + d1z * s;
  outQ[0] = q[q0] + d2x * t;
  outQ[1] = q[q0 + 1] + d2y * t;
  outQ[2] = q[q0 + 2] + d2z * t;
};

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);

/**
 * The contact between spheres of radii `ra` and `rb` centred at `a` and `b`.
 * Concentric spheres separate along +y.
 */
const spheres = (
  out: Contact,
  ax: number,
  ay: number,
  az: number,
  ra: number,
  bx: number,
  by: number,
  bz: number,
  rb: number,
): boolean => {
  const dx = ax - bx;
  const dy = ay - by;
  const dz = az - bz;
  const distance = hypot3(dx, dy, dz);
  const depth = ra + rb - distance;
  if (depth < 0) return false;
  let nx = 0;
  let ny = 1;
  let nz = 0;
  if (distance > 0) {
    nx = dx / distance;
    ny = dy / distance;
    nz = dz / distance;
  }
  // Midway between the two surface points along the normal.
  const along = (rb - ra + distance) / 2;
  return writeContact(out, nx, ny, nz, depth, bx + nx * along, by + ny * along, bz + nz * along);
};

/** Sphere `a` against sphere `b`. */
export const sphereSphere = (out: Contact, a: ReadonlyFloats, b: ReadonlyFloats): boolean =>
  spheres(out, a[0], a[1], a[2], a[3], b[0], b[1], b[2], b[3]);

/** Sphere against capsule. */
export const sphereCapsule = (
  out: Contact,
  sphere: ReadonlyFloats,
  capsule: ReadonlyFloats,
): boolean => {
  const px = sphere[0];
  const py = sphere[1];
  const pz = sphere[2];
  const t = segmentParameter(capsule, 0, capsule, 3, px, py, pz);
  return spheres(
    out,
    px,
    py,
    pz,
    sphere[3],
    capsule[0] + (capsule[3] - capsule[0]) * t,
    capsule[1] + (capsule[4] - capsule[1]) * t,
    capsule[2] + (capsule[5] - capsule[2]) * t,
    capsule[6],
  );
};

/** Capsule against capsule: their core segments' closest points, as spheres. */
export const capsuleCapsule = (out: Contact, a: ReadonlyFloats, b: ReadonlyFloats): boolean => {
  segmentSegment(SCRATCH_P, SCRATCH_Q, a, 0, a, 3, b, 0, b, 3);
  return spheres(
    out,
    SCRATCH_P[0],
    SCRATCH_P[1],
    SCRATCH_P[2],
    a[6],
    SCRATCH_Q[0],
    SCRATCH_Q[1],
    SCRATCH_Q[2],
    b[6],
  );
};

/**
 * Up to two contacts between capsules, into `first` and `second`: two where
 * their cores lie side by side (nearly parallel and overlapping along their
 * length), so a capsule resting on another along its length is held at both
 * ends of the overlap rather than balanced on one point; otherwise
 * `capsuleCapsule`'s one. Returns how many it wrote.
 */
export const capsuleCapsuleManifold = (
  first: Contact,
  second: Contact,
  a: ReadonlyFloats,
  b: ReadonlyFloats,
): 0 | 1 | 2 => {
  const dx = a[3] - a[0];
  const dy = a[4] - a[1];
  const dz = a[5] - a[2];
  const ex = b[3] - b[0];
  const ey = b[4] - b[1];
  const ez = b[5] - b[2];
  const la = dx * dx + dy * dy + dz * dz;
  const lb = ex * ex + ey * ey + ez * ez;
  const cx = dy * ez - dz * ey;
  const cy = dz * ex - dx * ez;
  const cz = dx * ey - dy * ex;
  // |sin θ|² between the axes, below about a degree.
  const parallel = la > 0 && lb > 0 && (cx * cx + cy * cy + cz * cz) / (la * lb) < 3e-4;
  if (parallel && sideBySide(a, b, la)) {
    const atLo = sideContact(first, a, b, OVERLAP[0]);
    const atHi = sideContact(atLo ? second : first, a, b, OVERLAP[1]);
    return atLo && atHi ? 2 : atLo || atHi ? 1 : 0;
  }
  return capsuleCapsule(first, a, b) ? 1 : 0;
};

const OVERLAP = new Float64Array(2);

/**
 * Whether parallel cores `a` (squared length `la`) and `b` overlap along
 * `a`, writing the overlap's ends as parameters along `a` into `OVERLAP`.
 */
const sideBySide = (a: ReadonlyFloats, b: ReadonlyFloats, la: number): boolean => {
  const dx = a[3] - a[0];
  const dy = a[4] - a[1];
  const dz = a[5] - a[2];
  const s0 = ((b[0] - a[0]) * dx + (b[1] - a[1]) * dy + (b[2] - a[2]) * dz) / la;
  const s1 = ((b[3] - a[0]) * dx + (b[4] - a[1]) * dy + (b[5] - a[2]) * dz) / la;
  OVERLAP[0] = Math.max(0, Math.min(s0, s1));
  OVERLAP[1] = Math.min(1, Math.max(s0, s1));
  return (OVERLAP[1] - OVERLAP[0]) * Math.sqrt(la) > 1e-6;
};

/** The point at parameter `t` along `a`'s core against the closest point of `b`'s, as spheres. */
const sideContact = (out: Contact, a: ReadonlyFloats, b: ReadonlyFloats, t: number): boolean => {
  const px = a[0] + (a[3] - a[0]) * t;
  const py = a[1] + (a[4] - a[1]) * t;
  const pz = a[2] + (a[5] - a[2]) * t;
  const u = segmentParameter(b, 0, b, 3, px, py, pz);
  return spheres(
    out,
    px,
    py,
    pz,
    a[6],
    b[0] + (b[3] - b[0]) * u,
    b[1] + (b[4] - b[1]) * u,
    b[2] + (b[5] - b[2]) * u,
    b[6],
  );
};

// Module scratch for the closest points; every kernel finishes with them
// before returning, so sharing them is safe in single-threaded code.
const SCRATCH_P = new Float64Array(3);
const SCRATCH_Q = new Float64Array(3);

/** Sphere against plane (the plane's back half-space is solid); the normal is the plane's. */
export const spherePlane = (out: Contact, sphere: ReadonlyFloats, plane: ReadonlyFloats): boolean =>
  pointPlane(out, sphere[0], sphere[1], sphere[2], sphere[3], plane);

const pointPlane = (
  out: Contact,
  x: number,
  y: number,
  z: number,
  radius: number,
  plane: ReadonlyFloats,
): boolean => {
  const nx = plane[0];
  const ny = plane[1];
  const nz = plane[2];
  const distance = nx * x + ny * y + nz * z + plane[3];
  const depth = radius - distance;
  if (depth < 0) return false;
  // Midway between the plane and the deepest point of the sphere.
  const along = (radius + distance) / 2;
  return writeContact(out, nx, ny, nz, depth, x - nx * along, y - ny * along, z - nz * along);
};

/** Capsule against plane, at the deeper end (both ends touch a capsule lying on it equally deep). */
export const capsulePlane = (
  out: Contact,
  capsule: ReadonlyFloats,
  plane: ReadonlyFloats,
): boolean => {
  const da = plane[0] * capsule[0] + plane[1] * capsule[1] + plane[2] * capsule[2];
  const db = plane[0] * capsule[3] + plane[1] * capsule[4] + plane[2] * capsule[5];
  const o = da <= db ? 0 : 3;
  return pointPlane(out, capsule[o], capsule[o + 1], capsule[o + 2], capsule[6], plane);
};

/** Signed distance from `p` to box `[min, max]`: negative inside. */
const boxDistance = (box: ReadonlyFloats, px: number, py: number, pz: number): number => {
  const cx = (box[0] + box[3]) / 2;
  const cy = (box[1] + box[4]) / 2;
  const cz = (box[2] + box[5]) / 2;
  const qx = Math.abs(px - cx) - (box[3] - box[0]) / 2;
  const qy = Math.abs(py - cy) - (box[4] - box[1]) / 2;
  const qz = Math.abs(pz - cz) - (box[5] - box[2]) / 2;
  const outside = hypot3(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0));
  return outside + Math.min(Math.max(qx, qy, qz), 0);
};

/** A sphere of radius `r` at `p` against box `[min, max]`; the normal points from the box to the sphere. */
const pointBox = (
  out: Contact,
  px: number,
  py: number,
  pz: number,
  r: number,
  box: ReadonlyFloats,
): boolean => {
  const qx = px < box[0] ? box[0] : px > box[3] ? box[3] : px;
  const qy = py < box[1] ? box[1] : py > box[4] ? box[4] : py;
  const qz = pz < box[2] ? box[2] : pz > box[5] ? box[5] : pz;
  const dx = px - qx;
  const dy = py - qy;
  const dz = pz - qz;
  const distance = hypot3(dx, dy, dz);
  if (distance > 0) {
    const depth = r - distance;
    if (depth < 0) return false;
    const nx = dx / distance;
    const ny = dy / distance;
    const nz = dz / distance;
    const along = (distance - r) / 2;
    return writeContact(out, nx, ny, nz, depth, qx + nx * along, qy + ny * along, qz + nz * along);
  }
  return pointInBox(out, px, py, pz, r, box);
};

/** `pointBox` with the centre inside: pushed out through the nearest face. */
const pointInBox = (
  out: Contact,
  px: number,
  py: number,
  pz: number,
  r: number,
  box: ReadonlyFloats,
): boolean => {
  let gap = Infinity;
  let axis = 0;
  let sign = 0;
  for (let i = 0; i < 3; i++) {
    const p = i === 0 ? px : i === 1 ? py : pz;
    if (p - box[i] < gap) {
      gap = p - box[i];
      axis = i;
      sign = -1;
    }
    if (box[i + 3] - p < gap) {
      gap = box[i + 3] - p;
      axis = i;
      sign = 1;
    }
  }
  const nx = axis === 0 ? sign : 0;
  const ny = axis === 1 ? sign : 0;
  const nz = axis === 2 ? sign : 0;
  // Midway between the face, `gap` along the normal, and the sphere's deepest point.
  const along = (gap - r) / 2;
  return writeContact(out, nx, ny, nz, r + gap, px + nx * along, py + ny * along, pz + nz * along);
};

/** Sphere against axis-aligned box `[minX, minY, minZ, maxX, maxY, maxZ]`. */
export const sphereBox = (out: Contact, sphere: ReadonlyFloats, box: ReadonlyFloats): boolean =>
  pointBox(out, sphere[0], sphere[1], sphere[2], sphere[3], box);

const BREAKS = new Float64Array(11);

/**
 * Where along the segment from `(ax, ay, az)` by `(dx, dy, dz)` the box's
 * signed distance is least. It is convex along a line, and on each piece
 * between the parameters where a coordinate crosses a face or the centre,
 * it is either the root of a quadratic or a maximum of lines; so the least
 * lies on one of the two pieces beside the best breakpoint.
 */
const closestOnSegment = (
  box: ReadonlyFloats,
  ax: number,
  ay: number,
  az: number,
  dx: number,
  dy: number,
  dz: number,
): number => {
  const n = breakpoints(box, ax, ay, az, dx, dy, dz);
  let k = 0;
  let least = Infinity;
  for (let i = 0; i < n; i++) {
    const t = BREAKS[i];
    const f = boxDistance(box, ax + dx * t, ay + dy * t, az + dz * t);
    if (f < least) {
      least = f;
      k = i;
    }
  }
  let best = BREAKS[k];
  for (let i = Math.max(k - 1, 0); i < Math.min(k + 1, n - 1); i++) {
    const t = pieceMinimum(box, ax, ay, az, dx, dy, dz, BREAKS[i], BREAKS[i + 1]);
    const f = boxDistance(box, ax + dx * t, ay + dy * t, az + dz * t);
    if (f < least) {
      least = f;
      best = t;
    }
  }
  return best;
};

/** 0, 1, and the parameters between where a coordinate meets a face or the centre, sorted into `BREAKS`; returns how many. */
const breakpoints = (
  box: ReadonlyFloats,
  ax: number,
  ay: number,
  az: number,
  dx: number,
  dy: number,
  dz: number,
): number => {
  BREAKS[0] = 0;
  let n = 1;
  for (let c = 0; c < 3; c++) {
    const a = c === 0 ? ax : c === 1 ? ay : az;
    const d = c === 0 ? dx : c === 1 ? dy : dz;
    if (d === 0) continue;
    n = crossing(n, (box[c] - a) / d);
    n = crossing(n, ((box[c] + box[c + 3]) / 2 - a) / d);
    n = crossing(n, (box[c + 3] - a) / d);
  }
  return insert(n, 1);
};

const crossing = (n: number, t: number): number => (t > 0 && t < 1 ? insert(n, t) : n);

const insert = (n: number, t: number): number => {
  let i = n;
  while (i > 0 && BREAKS[i - 1] > t) {
    BREAKS[i] = BREAKS[i - 1];
    i--;
  }
  BREAKS[i] = t;
  return n + 1;
};

const LINES = new Float64Array(6);

/**
 * The least of the box's signed distance for `t` in `[u, v]`, a piece on
 * which each coordinate's excess over the box's half-size, `α + β t`, keeps
 * its form. Outside, the distance is the root of the active excesses'
 * squares, least at one parameter; inside, it is the greatest excess, least
 * where two lines cross or at an end.
 */
const pieceMinimum = (
  box: ReadonlyFloats,
  ax: number,
  ay: number,
  az: number,
  dx: number,
  dy: number,
  dz: number,
  u: number,
  v: number,
): number => {
  const m = (u + v) / 2;
  excessLine(box, 0, ax, dx, m);
  excessLine(box, 1, ay, dy, m);
  excessLine(box, 2, az, dz, m);
  let outside = false;
  let ab = 0;
  let bb = 0;
  for (let c = 0; c < 3; c++) {
    const alpha = LINES[2 * c];
    const beta = LINES[2 * c + 1];
    if (alpha + beta * m <= 0) continue;
    outside = true;
    ab += alpha * beta;
    bb += beta * beta;
  }
  if (!outside) return deepestCrossing(u, v);
  return bb > 0 ? Math.min(v, Math.max(u, -ab / bb)) : m;
};

/** Coordinate `c`'s excess over the box's half-size, `|a + d t − centre| − half`, as the line it is near `m`, into `LINES`. */
const excessLine = (box: ReadonlyFloats, c: number, a: number, d: number, m: number): void => {
  const centre = (box[c] + box[c + 3]) / 2;
  const sign = a + d * m >= centre ? 1 : -1;
  LINES[2 * c] = sign * (a - centre) - (box[c + 3] - box[c]) / 2;
  LINES[2 * c + 1] = sign * d;
};

/** Inside, where two of the three excess lines in `LINES` cross within `(u, v)` at the lowest maximum; or `u`. */
const deepestCrossing = (u: number, v: number): number => {
  let best = u;
  let least = maxLine(u);
  for (let i = 0; i < 3; i++)
    for (let j = i + 1; j < 3; j++) {
      const db = LINES[2 * i + 1] - LINES[2 * j + 1];
      if (db === 0) continue;
      const t = (LINES[2 * j] - LINES[2 * i]) / db;
      if (t > u && t < v && maxLine(t) < least) {
        least = maxLine(t);
        best = t;
      }
    }
  return maxLine(v) < least ? v : best;
};

const maxLine = (t: number): number =>
  Math.max(LINES[0] + LINES[1] * t, LINES[2] + LINES[3] * t, LINES[4] + LINES[5] * t);

/**
 * Capsule against axis-aligned box: the core segment's point of least
 * signed distance to the box, found exactly, then that point as a sphere.
 */
export const capsuleBox = (out: Contact, capsule: ReadonlyFloats, box: ReadonlyFloats): boolean => {
  const ax = capsule[0];
  const ay = capsule[1];
  const az = capsule[2];
  const dx = capsule[3] - ax;
  const dy = capsule[4] - ay;
  const dz = capsule[5] - az;
  const t = closestOnSegment(box, ax, ay, az, dx, dy, dz);
  return pointBox(out, ax + dx * t, ay + dy * t, az + dz * t, capsule[6], box);
};

/**
 * Box `a` against box `b`, both axis-aligned: separated along the axis that
 * needs the shortest push. Along each axis that push is the lesser of
 * `a`'s max past `b`'s min and `b`'s max past `a`'s min, which exceeds the
 * overlap's width when one box spans the other.
 */
export const boxBox = (out: Contact, a: ReadonlyFloats, b: ReadonlyFloats): boolean => {
  let axis = -1;
  let depth = Infinity;
  let sign = 1;
  for (let i = 0; i < 3; i++) {
    const below = a[i + 3] - b[i];
    const above = b[i + 3] - a[i];
    if (below < 0 || above < 0) return false;
    const push = Math.min(below, above);
    if (push < depth) {
      depth = push;
      axis = i;
      sign = below < above ? -1 : 1;
    }
  }
  // The centre of the overlap region.
  return writeContact(
    out,
    axis === 0 ? sign : 0,
    axis === 1 ? sign : 0,
    axis === 2 ? sign : 0,
    depth,
    (Math.max(a[0], b[0]) + Math.min(a[3], b[3])) / 2,
    (Math.max(a[1], b[1]) + Math.min(a[4], b[4])) / 2,
    (Math.max(a[2], b[2]) + Math.min(a[5], b[5])) / 2,
  );
};

/** Axis-aligned box against plane, at its deepest corner. */
export const boxPlane = (out: Contact, box: ReadonlyFloats, plane: ReadonlyFloats): boolean =>
  pointPlane(
    out,
    plane[0] >= 0 ? box[0] : box[3],
    plane[1] >= 0 ? box[1] : box[4],
    plane[2] >= 0 ? box[2] : box[5],
    0,
    plane,
  );

/** Signed distance from `p` to the capsule's surface: negative inside. */
export const capsuleDistance = (capsule: ReadonlyFloats, p: ReadonlyFloats): number => {
  const t = segmentParameter(capsule, 0, capsule, 3, p[0], p[1], p[2]);
  return (
    hypot3(
      p[0] - (capsule[0] + (capsule[3] - capsule[0]) * t),
      p[1] - (capsule[1] + (capsule[4] - capsule[1]) * t),
      p[2] - (capsule[2] + (capsule[5] - capsule[2]) * t),
    ) - capsule[6]
  );
};

/** Signed distance from `p` to the surface of axis-aligned box `[min, max]`: negative inside. */
export const boxSignedDistance = (box: ReadonlyFloats, p: ReadonlyFloats): number =>
  boxDistance(box, p[0], p[1], p[2]);

/** The axis-aligned bounds of a capsule, as a `Box3`. */
export const capsuleBounds = (out: Floats, capsule: ReadonlyFloats): Floats => {
  const r = capsule[6];
  for (let i = 0; i < 3; i++) {
    out[i] = Math.min(capsule[i], capsule[i + 3]) - r;
    out[i + 3] = Math.max(capsule[i], capsule[i + 3]) + r;
  }
  return out;
};
