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
  first: ReadonlyFloats = [0, 0, 0],
  second: ReadonlyFloats = [0, 1, 0],
  radius = 0.5,
  precision: Precision = "f64",
): Capsule => setCapsule(alloc(7, precision), first, second, radius);

export const setCapsule = (
  out: Capsule,
  first: ReadonlyFloats,
  second: ReadonlyFloats,
  radius: number,
): Capsule => {
  out[0] = first[0];
  out[1] = first[1];
  out[2] = first[2];
  out[3] = second[0];
  out[4] = second[1];
  out[5] = second[2];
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
  first: ReadonlyFloats,
  ao: number,
  second: ReadonlyFloats,
  bo: number,
  px: number,
  py: number,
  pz: number,
): number => {
  const dx = second[bo] - first[ao];
  const dy = second[bo + 1] - first[ao + 1];
  const dz = second[bo + 2] - first[ao + 2];
  const ll = dx * dx + dy * dy + dz * dz;
  if (ll === 0) return 0;
  const quotient =
    ((px - first[ao]) * dx + (py - first[ao + 1]) * dy + (pz - first[ao + 2]) * dz) / ll;
  return quotient < 0 ? 0 : quotient > 1 ? 1 : quotient;
};

/** The point on segment `first`–`second` closest to `position`. */
export const closestPointOnSegment = (
  out: Floats,
  first: ReadonlyFloats,
  second: ReadonlyFloats,
  position: ReadonlyFloats,
): Floats => {
  const segmentParameterValue = segmentParameter(
    first,
    0,
    second,
    0,
    position[0],
    position[1],
    position[2],
  );
  out[0] = first[0] + (second[0] - first[0]) * segmentParameterValue;
  out[1] = first[1] + (second[1] - first[1]) * segmentParameterValue;
  out[2] = first[2] + (second[2] - first[2]) * segmentParameterValue;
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
  position: ReadonlyFloats,
  p0: number,
  pEnd: ReadonlyFloats,
  p1: number,
  quaternion: ReadonlyFloats,
  q0: number,
  qEnd: ReadonlyFloats,
  q1: number,
): void => {
  const d1x = pEnd[p1] - position[p0];
  const d1y = pEnd[p1 + 1] - position[p0 + 1];
  const d1z = pEnd[p1 + 2] - position[p0 + 2];
  const d2x = qEnd[q1] - quaternion[q0];
  const d2y = qEnd[q1 + 1] - quaternion[q0 + 1];
  const d2z = qEnd[q1 + 2] - quaternion[q0 + 2];
  const rx = position[p0] - quaternion[q0];
  const ry = position[p0 + 1] - quaternion[q0 + 1];
  const rz = position[p0 + 2] - quaternion[q0 + 2];
  const firstSum = d1x * d1x + d1y * d1y + d1z * d1z;
  const secondSum = d2x * d2x + d2y * d2y + d2z * d2z;
  const thirdSum = d2x * rx + d2y * ry + d2z * rz;
  let scale = 0;
  let time = 0;
  if (firstSum === 0 && secondSum === 0) {
    scale = 0;
    time = 0;
  } else if (firstSum === 0) {
    time = clamp01(thirdSum / secondSum);
  } else {
    const sum = d1x * rx + d1y * ry + d1z * rz;
    if (secondSum === 0) {
      scale = clamp01(-sum / firstSum);
    } else {
      const bound = d1x * d2x + d1y * d2y + d1z * d2z;
      const denominator = firstSum * secondSum - bound * bound;
      scale = denominator === 0 ? 0 : clamp01((bound * thirdSum - sum * secondSum) / denominator);
      time = (bound * scale + thirdSum) / secondSum;
      if (time < 0) {
        time = 0;
        scale = clamp01(-sum / firstSum);
      } else if (time > 1) {
        time = 1;
        scale = clamp01((bound - sum) / firstSum);
      }
    }
  }
  outP[0] = position[p0] + d1x * scale;
  outP[1] = position[p0 + 1] + d1y * scale;
  outP[2] = position[p0 + 2] + d1z * scale;
  outQ[0] = quaternion[q0] + d2x * time;
  outQ[1] = quaternion[q0 + 1] + d2y * time;
  outQ[2] = quaternion[q0 + 2] + d2z * time;
};

const clamp01 = (xCoord: number): number => (xCoord < 0 ? 0 : xCoord > 1 ? 1 : xCoord);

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

/** Sphere `first` against sphere `second`. */
export const sphereSphere = (
  out: Contact,
  first: ReadonlyFloats,
  second: ReadonlyFloats,
): boolean =>
  spheres(out, first[0], first[1], first[2], first[3], second[0], second[1], second[2], second[3]);

/** Sphere against capsule. */
export const sphereCapsule = (
  out: Contact,
  sphere: ReadonlyFloats,
  capsule: ReadonlyFloats,
): boolean => {
  const px = sphere[0];
  const py = sphere[1];
  const pz = sphere[2];
  const segmentParameterValue = segmentParameter(capsule, 0, capsule, 3, px, py, pz);
  return spheres(
    out,
    px,
    py,
    pz,
    sphere[3],
    capsule[0] + (capsule[3] - capsule[0]) * segmentParameterValue,
    capsule[1] + (capsule[4] - capsule[1]) * segmentParameterValue,
    capsule[2] + (capsule[5] - capsule[2]) * segmentParameterValue,
    capsule[6],
  );
};

/** Capsule against capsule: their core segments' closest points, as spheres. */
export const capsuleCapsule = (
  out: Contact,
  first: ReadonlyFloats,
  second: ReadonlyFloats,
): boolean => {
  segmentSegment(SCRATCH_P, SCRATCH_Q, first, 0, first, 3, second, 0, second, 3);
  return spheres(
    out,
    SCRATCH_P[0],
    SCRATCH_P[1],
    SCRATCH_P[2],
    first[6],
    SCRATCH_Q[0],
    SCRATCH_Q[1],
    SCRATCH_Q[2],
    second[6],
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
  values: ReadonlyFloats,
  items: ReadonlyFloats,
): 0 | 1 | 2 => {
  const dx = values[3] - values[0];
  const dy = values[4] - values[1];
  const dz = values[5] - values[2];
  const ex = items[3] - items[0];
  const ey = items[4] - items[1];
  const ez = items[5] - items[2];
  const la = dx * dx + dy * dy + dz * dz;
  const lb = ex * ex + ey * ey + ez * ez;
  const cx = dy * ez - dz * ey;
  const cy = dz * ex - dx * ez;
  const cz = dx * ey - dy * ex;
  // |sin θ|² between the axes, below about a degree.
  const parallel = la > 0 && lb > 0 && (cx * cx + cy * cy + cz * cz) / (la * lb) < 3e-4;
  if (parallel && sideBySide(values, items, la)) {
    const atLo = sideContact(first, values, items, OVERLAP[0]);
    const atHi = sideContact(atLo ? second : first, values, items, OVERLAP[1]);
    return atLo && atHi ? 2 : atLo || atHi ? 1 : 0;
  }
  return capsuleCapsule(first, values, items) ? 1 : 0;
};

const OVERLAP = new Float64Array(2);

/**
 * Whether parallel cores `first` (squared length `la`) and `second` overlap along
 * `first`, writing the overlap's ends as parameters along `first` into `OVERLAP`.
 */
const sideBySide = (first: ReadonlyFloats, second: ReadonlyFloats, la: number): boolean => {
  const dx = first[3] - first[0];
  const dy = first[4] - first[1];
  const dz = first[5] - first[2];
  const s0 =
    ((second[0] - first[0]) * dx + (second[1] - first[1]) * dy + (second[2] - first[2]) * dz) / la;
  const s1 =
    ((second[3] - first[0]) * dx + (second[4] - first[1]) * dy + (second[5] - first[2]) * dz) / la;
  OVERLAP[0] = Math.max(0, Math.min(s0, s1));
  OVERLAP[1] = Math.min(1, Math.max(s0, s1));
  return (OVERLAP[1] - OVERLAP[0]) * Math.sqrt(la) > 1e-6;
};

/** The point at parameter `time` along `first`'s core against the closest point of `second`'s, as spheres. */
const sideContact = (
  out: Contact,
  first: ReadonlyFloats,
  second: ReadonlyFloats,
  time: number,
): boolean => {
  const px = first[0] + (first[3] - first[0]) * time;
  const py = first[1] + (first[4] - first[1]) * time;
  const pz = first[2] + (first[5] - first[2]) * time;
  const segmentParameterValue = segmentParameter(second, 0, second, 3, px, py, pz);
  return spheres(
    out,
    px,
    py,
    pz,
    first[6],
    second[0] + (second[3] - second[0]) * segmentParameterValue,
    second[1] + (second[4] - second[1]) * segmentParameterValue,
    second[2] + (second[5] - second[2]) * segmentParameterValue,
    second[6],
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
  xCoord: number,
  yCoord: number,
  zCoord: number,
  radius: number,
  plane: ReadonlyFloats,
): boolean => {
  const nx = plane[0];
  const ny = plane[1];
  const nz = plane[2];
  const distance = nx * xCoord + ny * yCoord + nz * zCoord + plane[3];
  const depth = radius - distance;
  if (depth < 0) return false;
  // Midway between the plane and the deepest point of the sphere.
  const along = (radius + distance) / 2;
  return writeContact(
    out,
    nx,
    ny,
    nz,
    depth,
    xCoord - nx * along,
    yCoord - ny * along,
    zCoord - nz * along,
  );
};

/** Capsule against plane, at the deeper end (both ends touch a capsule lying on it equally deep). */
export const capsulePlane = (
  out: Contact,
  capsule: ReadonlyFloats,
  plane: ReadonlyFloats,
): boolean => {
  const da = plane[0] * capsule[0] + plane[1] * capsule[1] + plane[2] * capsule[2];
  const db = plane[0] * capsule[3] + plane[1] * capsule[4] + plane[2] * capsule[5];
  const offset = da <= db ? 0 : 3;
  return pointPlane(
    out,
    capsule[offset],
    capsule[offset + 1],
    capsule[offset + 2],
    capsule[6],
    plane,
  );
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

/** A sphere of radius `radius` at `p` against box `[min, max]`; the normal points from the box to the sphere. */
const pointBox = (
  out: Contact,
  px: number,
  py: number,
  pz: number,
  radius: number,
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
    const depth = radius - distance;
    if (depth < 0) return false;
    const nx = dx / distance;
    const ny = dy / distance;
    const nz = dz / distance;
    const along = (distance - radius) / 2;
    return writeContact(out, nx, ny, nz, depth, qx + nx * along, qy + ny * along, qz + nz * along);
  }
  return pointInBox(out, px, py, pz, radius, box);
};

/** `pointBox` with the centre inside: pushed out through the nearest face. */
const pointInBox = (
  out: Contact,
  px: number,
  py: number,
  pz: number,
  radius: number,
  box: ReadonlyFloats,
): boolean => {
  let gap = Infinity;
  let axis = 0;
  let sign = 0;
  for (let index = 0; index < 3; index++) {
    const currentPx = index === 0 ? px : index === 1 ? py : pz;
    if (currentPx - box[index] < gap) {
      gap = currentPx - box[index];
      axis = index;
      sign = -1;
    }
    if (box[index + 3] - currentPx < gap) {
      gap = box[index + 3] - currentPx;
      axis = index;
      sign = 1;
    }
  }
  const nx = axis === 0 ? sign : 0;
  const ny = axis === 1 ? sign : 0;
  const nz = axis === 2 ? sign : 0;
  // Midway between the face, `gap` along the normal, and the sphere's deepest point.
  const along = (gap - radius) / 2;
  return writeContact(
    out,
    nx,
    ny,
    nz,
    radius + gap,
    px + nx * along,
    py + ny * along,
    pz + nz * along,
  );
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
  const count = breakpoints(box, ax, ay, az, dx, dy, dz);
  let position = 0;
  let least = Infinity;
  for (let index = 0; index < count; index++) {
    const time = BREAKS[index];
    const boxDistanceValue = boxDistance(box, ax + dx * time, ay + dy * time, az + dz * time);
    if (boxDistanceValue < least) {
      least = boxDistanceValue;
      position = index;
    }
  }
  let best = BREAKS[position];
  for (let index = Math.max(position - 1, 0); index < Math.min(position + 1, count - 1); index++) {
    const pieceMinimumValue = pieceMinimum(
      box,
      ax,
      ay,
      az,
      dx,
      dy,
      dz,
      BREAKS[index],
      BREAKS[index + 1],
    );
    const boxDistanceValue = boxDistance(
      box,
      ax + dx * pieceMinimumValue,
      ay + dy * pieceMinimumValue,
      az + dz * pieceMinimumValue,
    );
    if (boxDistanceValue < least) {
      least = boxDistanceValue;
      best = pieceMinimumValue;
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
  let count = 1;
  for (let code = 0; code < 3; code++) {
    const currentAx = code === 0 ? ax : code === 1 ? ay : az;
    const currentDx = code === 0 ? dx : code === 1 ? dy : dz;
    if (currentDx === 0) continue;
    count = crossing(count, (box[code] - currentAx) / currentDx);
    count = crossing(count, ((box[code] + box[code + 3]) / 2 - currentAx) / currentDx);
    count = crossing(count, (box[code + 3] - currentAx) / currentDx);
  }
  return insert(count, 1);
};

const crossing = (count: number, time: number): number =>
  time > 0 && time < 1 ? insert(count, time) : count;

const insert = (count: number, time: number): number => {
  let index = count;
  while (index > 0 && BREAKS[index - 1] > time) {
    BREAKS[index] = BREAKS[index - 1];
    index--;
  }
  BREAKS[index] = time;
  return count + 1;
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
  uCoord: number,
  vCoord: number,
): number => {
  const quotient = (uCoord + vCoord) / 2;
  excessLine(box, 0, ax, dx, quotient);
  excessLine(box, 1, ay, dy, quotient);
  excessLine(box, 2, az, dz, quotient);
  let outside = false;
  let ab = 0;
  let bb = 0;
  for (let code = 0; code < 3; code++) {
    const alpha = LINES[2 * code];
    const beta = LINES[2 * code + 1];
    if (alpha + beta * quotient <= 0) continue;
    outside = true;
    ab += alpha * beta;
    bb += beta * beta;
  }
  if (!outside) return deepestCrossing(uCoord, vCoord);
  return bb > 0 ? Math.min(vCoord, Math.max(uCoord, -ab / bb)) : quotient;
};

/** Coordinate `third`'s excess over the box's half-size, `|a + d t − centre| − half`, as the line it is near `size`, into `LINES`. */
const excessLine = (
  box: ReadonlyFloats,
  third: number,
  first: number,
  distance: number,
  size: number,
): void => {
  const centre = (box[third] + box[third + 3]) / 2;
  const sign = first + distance * size >= centre ? 1 : -1;
  LINES[2 * third] = sign * (first - centre) - (box[third + 3] - box[third]) / 2;
  LINES[2 * third + 1] = sign * distance;
};

/** Inside, where two of the three excess lines in `LINES` cross within `(u, v)` at the lowest maximum; or `left`. */
const deepestCrossing = (left: number, right: number): number => {
  let best = left;
  let least = maxLine(left);
  for (let index = 0; index < 3; index++)
    for (let innerIndex = index + 1; innerIndex < 3; innerIndex++) {
      const db = LINES[2 * index + 1] - LINES[2 * innerIndex + 1];
      if (db === 0) continue;
      const quotient = (LINES[2 * innerIndex] - LINES[2 * index]) / db;
      if (quotient > left && quotient < right && maxLine(quotient) < least) {
        least = maxLine(quotient);
        best = quotient;
      }
    }
  return maxLine(right) < least ? right : best;
};

const maxLine = (time: number): number =>
  Math.max(LINES[0] + LINES[1] * time, LINES[2] + LINES[3] * time, LINES[4] + LINES[5] * time);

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
  const closestOnSegmentValue = closestOnSegment(box, ax, ay, az, dx, dy, dz);
  return pointBox(
    out,
    ax + dx * closestOnSegmentValue,
    ay + dy * closestOnSegmentValue,
    az + dz * closestOnSegmentValue,
    capsule[6],
    box,
  );
};

/**
 * Box `first` against box `second`, both axis-aligned: separated along the axis that
 * needs the shortest push. Along each axis that push is the lesser of
 * `first`'s max past `second`'s min and `second`'s max past `first`'s min, which exceeds the
 * overlap's width when one box spans the other.
 */
export const boxBox = (out: Contact, first: ReadonlyFloats, second: ReadonlyFloats): boolean => {
  let axis = -1;
  let depth = Infinity;
  let sign = 1;
  for (let index = 0; index < 3; index++) {
    const below = first[index + 3] - second[index];
    const above = second[index + 3] - first[index];
    if (below < 0 || above < 0) return false;
    const push = Math.min(below, above);
    if (push < depth) {
      depth = push;
      axis = index;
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
    (Math.max(first[0], second[0]) + Math.min(first[3], second[3])) / 2,
    (Math.max(first[1], second[1]) + Math.min(first[4], second[4])) / 2,
    (Math.max(first[2], second[2]) + Math.min(first[5], second[5])) / 2,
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

/** Signed distance from `position` to the capsule's surface: negative inside. */
export const capsuleDistance = (capsule: ReadonlyFloats, position: ReadonlyFloats): number => {
  const segmentParameterValue = segmentParameter(
    capsule,
    0,
    capsule,
    3,
    position[0],
    position[1],
    position[2],
  );
  return (
    hypot3(
      position[0] - (capsule[0] + (capsule[3] - capsule[0]) * segmentParameterValue),
      position[1] - (capsule[1] + (capsule[4] - capsule[1]) * segmentParameterValue),
      position[2] - (capsule[2] + (capsule[5] - capsule[2]) * segmentParameterValue),
    ) - capsule[6]
  );
};

/** Signed distance from `position` to the surface of axis-aligned box `[min, max]`: negative inside. */
export const boxSignedDistance = (box: ReadonlyFloats, position: ReadonlyFloats): number =>
  boxDistance(box, position[0], position[1], position[2]);

/** The axis-aligned bounds of a capsule, as a `Box3`. */
export const capsuleBounds = (out: Floats, capsule: ReadonlyFloats): Floats => {
  const capsuleEntry = capsule[6];
  for (let index = 0; index < 3; index++) {
    out[index] = Math.min(capsule[index], capsule[index + 3]) - capsuleEntry;
    out[index + 3] = Math.max(capsule[index], capsule[index + 3]) + capsuleEntry;
  }
  return out;
};
