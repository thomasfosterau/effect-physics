/**
 * Rigid bodies solved with extended position-based dynamics (Müller et al.,
 * "Detailed Rigid Body Simulation with Extended Position Based Dynamics",
 * 2020): many small substeps, one pass over the constraints in each, and
 * velocities taken from how far things moved. Bodies are capsules (a sphere
 * is a capsule with equal ends) held as columns in typed arrays; joints have
 * limits and muscle drives, so animation can say where a body wants to be
 * and the physics decides where it is.
 *
 * Ported from slop-cricket's ragdolls, keeping their behaviour, and
 * generalised: any number of drives, distance constraints, static bodies,
 * any ground plane, capsule–capsule contacts found by sweep-and-prune, and
 * the paper's velocity solve for contacts, with restitution.
 */
import * as Option from "effect/Option";
import * as Broadphase from "./Broadphase.ts";
import type { Floats, ReadonlyFloats } from "./Floats.ts";
import * as Narrowphase from "./Narrowphase.ts";
import type { Vector3Columns } from "./Vector3Columns.ts";
import { hypot3 } from "./internal/hypot.ts";

/**
 * A drive towards a target: a spring of natural frequency `omega` (rad/s; 0
 * is limp) with damping ratio `zeta`, solved implicitly so any stiffness is
 * stable.
 */
export interface Muscle {
  omega: number;
  zeta: number;
  /**
   * The moment of inertia the muscle moves (kg m²): everything beyond the
   * joint, about the joint. Left out, the drive works on the two bodies
   * alone.
   */
  load?: number;
}

/** Joins `child` to `parent` at a point, with an optional limit and a muscle. */
export interface Joint {
  readonly parent: number;
  readonly child: number;
  /** The joint centre in each body's own frame. */
  readonly inParent: ReadonlyFloats;
  readonly inChild: ReadonlyFloats;
  /**
   * A hinge turns only about `axis` (in the parent's frame, equal to the
   * child's at rest), between `min` and `max` radians from rest.
   */
  readonly hinge?: { readonly axis: ReadonlyFloats; readonly min: number; readonly max: number };
  /** Without a hinge: a ball joint that turns at most `cone` radians from rest. */
  readonly cone?: number;
  /** Where the muscle turns the child, relative to its parent, as a quaternion `[x, y, z, w]`. */
  target: Floats;
  muscle: Muscle;
}

/**
 * Holds a body towards a world position and orientation: the "hand of god"
 * that keeps a standing ragdoll up while it should be balanced.
 */
export interface Drive {
  readonly body: number;
  position: Floats;
  orientation: Floats;
  muscle: Muscle;
  /** The load it holds: mass (kg), and inertia about the body (kg m²); the body's own unless given. */
  mass?: number;
  inertia?: number;
}

/**
 * Keeps two points `length` apart: `pointA` on body `a` and `pointB` on
 * body `b`, each in its body's frame, or in the world for a body of −1.
 * `compliance` is XPBD's α, the inverse stiffness in m/N; 0 is rigid.
 */
export interface Distance {
  readonly a: number;
  readonly b: number;
  readonly pointA: ReadonlyFloats;
  readonly pointB: ReadonlyFloats;
  length: number;
  compliance: number;
}

/** Bodies, constraints and settings. Body `i`'s fields are at `3i` (vectors), `4i` (quaternions) or `i`. */
export interface World {
  count: number;
  position: Float64Array;
  orientation: Float64Array;
  velocity: Float64Array;
  angularVelocity: Float64Array;
  previousPosition: Float64Array;
  previousOrientation: Float64Array;
  /** Kilograms; `Infinity` for a static body. */
  mass: Float64Array;
  /** Principal moments of inertia about the centre of mass, in the body's own axes. */
  inertia: Float64Array;
  /** The capsule's end centres in the body's own frame, `a` then `b`: six numbers a body. */
  ends: Float64Array;
  radius: Float64Array;
  /**
   * Coefficient of restitution, 0 (dead) to 1 (perfectly elastic): how much
   * of the speed a body hits with it keeps, along the contact normal. A
   * pair's contact takes the larger of the two; the ground has none of its own.
   */
  restitution: Float64Array;
  /**
   * The hardest each body has hit anything (m/s, along the contact normal)
   * during the last `step`, or 0: for sounds, marks and damage.
   */
  impact: Float64Array;
  readonly joints: Array<Joint>;
  readonly drives: Array<Drive>;
  readonly distances: Array<Distance>;
  /** Acceleration of gravity, m/s². */
  readonly gravity: Float64Array;
  /** The ground as a plane `[nx, ny, nz, constant]`, if there is one. */
  ground: Option.Option<Floats>;
  /** Friction against the ground and between bodies, static and sliding. */
  friction: number;
  /** Whether each substep ends with the velocity solve: contacts' approach and rebound taken off. */
  velocitySolve: boolean;
  /** Whether bodies collide with each other (bodies joined directly never do). */
  collisions: boolean;
  /** Passes over the contacts per substep. */
  contactIterations: number;
  /** Contact passes so far, whose parity sets the order of the next. */
  pass: number;
  /** Rolling resistance at contacts: how far, per unit of penetration over radius, a contact resists rolling. */
  rollingFriction: number;
  /**
   * The last contact pass's contacts, for the velocity solve and rolling
   * resistance: thirteen numbers each (bodies, depth, radius, normal, and
   * each body's lever to its axis under the contact).
   */
  contacts: Float64Array;
  contactCount: number;
  /** The first contact pass's contacts, for restitution: nine numbers each (bodies, normal, point, normal speed before). */
  hits: Float64Array;
  hitCount: number;
  /** Whether this is the substep's last contact pass. */
  lastPass: boolean;
  /** Whether this is the substep's first contact pass, which notes hits for restitution. */
  firstPass: boolean;
  readonly scratch: Float64Array;
  readonly contact: Float64Array;
  readonly contact2: Float64Array;
  readonly capsuleA: Float64Array;
  readonly capsuleB: Float64Array;
  bounds: { readonly min: Vector3Columns; readonly max: Vector3Columns };
  readonly pairs: Broadphase.Pairs;
  readonly sweep: Broadphase.SweepAndPrune;
}

/** Options for `make`. */
export interface Options {
  /** Bodies to make room for before growing (16 unless stated). */
  readonly capacity?: number;
  /** Gravity, m/s² (`[0, −9.81, 0]` unless stated). */
  readonly gravity?: ReadonlyFloats;
  /** The ground plane (`y = 0`, `[0, 1, 0, 0]`, unless stated); `false` for none. */
  readonly ground?: ReadonlyFloats | false;
  /** Friction (0.8 unless stated). */
  readonly friction?: number;
  /** Whether bodies collide with each other (`false` unless stated). */
  readonly collisions?: boolean;
  /**
   * Passes over the ground and body contacts per substep (1 unless stated).
   * With the velocity solve one pass holds a pile of logs; more passes
   * settle a stack further. Without it, stacks want 2 or more.
   */
  readonly contactIterations?: number;
  /**
   * Rolling resistance at contacts (0 unless stated), as friction is for
   * sliding. Without it nothing stops a round body rolling, so a log resting
   * across another rolls away at the slightest tilt; stacks want about 0.05.
   */
  readonly rollingFriction?: number;
  /**
   * Whether each substep ends with Müller et al.'s velocity solve (`true`
   * unless stated): each contact's normal velocity taken off, before
   * restitution adds back any bounce. The position solve turns its corrections into speed, which
   * throws a body pushed out of an overlap and keeps a single-pass stack
   * jittering. Off, as in slop-cricket's ragdoll, that speed stays.
   */
  readonly velocitySolve?: boolean;
}

const emptyColumns = (count: number): Vector3Columns => ({
  x: new Float64Array(count),
  y: new Float64Array(count),
  z: new Float64Array(count),
});

/** An empty world. */
export const make = (options: Options = {}): World => {
  const capacity = options.capacity ?? 16;
  const gravity = options.gravity ?? [0, -9.81, 0];
  const ground = options.ground ?? [0, 1, 0, 0];
  return {
    count: 0,
    position: new Float64Array(3 * capacity),
    orientation: new Float64Array(4 * capacity),
    velocity: new Float64Array(3 * capacity),
    angularVelocity: new Float64Array(3 * capacity),
    previousPosition: new Float64Array(3 * capacity),
    previousOrientation: new Float64Array(4 * capacity),
    mass: new Float64Array(capacity),
    inertia: new Float64Array(3 * capacity),
    ends: new Float64Array(6 * capacity),
    radius: new Float64Array(capacity),
    restitution: new Float64Array(capacity),
    impact: new Float64Array(capacity),
    joints: [],
    drives: [],
    distances: [],
    gravity: Float64Array.from(gravity),
    ground: ground === false ? Option.none() : Option.some(Float64Array.from(ground)),
    friction: options.friction ?? 0.8,
    velocitySolve: options.velocitySolve ?? true,
    collisions: options.collisions ?? false,
    contactIterations: options.contactIterations ?? 1,
    pass: 0,
    rollingFriction: options.rollingFriction ?? 0,
    contacts: new Float64Array(CONTACT * 16),
    contactCount: 0,
    hits: new Float64Array(9 * 16),
    hitCount: 0,
    lastPass: false,
    firstPass: false,
    scratch: new Float64Array(72),
    contact: new Float64Array(7),
    contact2: new Float64Array(7),
    capsuleA: new Float64Array(7),
    capsuleB: new Float64Array(7),
    bounds: { min: emptyColumns(capacity), max: emptyColumns(capacity) },
    pairs: Broadphase.makePairs(),
    sweep: Broadphase.makeSweepAndPrune(),
  };
};

const grown = (array: Float64Array, length: number): Float64Array => {
  const next = new Float64Array(length);
  next.set(array);
  return next;
};

const reserve = (world: World, count: number): void => {
  if (world.mass.length >= count) return;
  const size = Math.max(count, world.mass.length * 2);
  world.position = grown(world.position, 3 * size);
  world.orientation = grown(world.orientation, 4 * size);
  world.velocity = grown(world.velocity, 3 * size);
  world.angularVelocity = grown(world.angularVelocity, 3 * size);
  world.previousPosition = grown(world.previousPosition, 3 * size);
  world.previousOrientation = grown(world.previousOrientation, 4 * size);
  world.mass = grown(world.mass, size);
  world.inertia = grown(world.inertia, 3 * size);
  world.ends = grown(world.ends, 6 * size);
  world.radius = grown(world.radius, size);
  world.restitution = grown(world.restitution, size);
  world.impact = grown(world.impact, size);
  world.bounds = { min: emptyColumns(size), max: emptyColumns(size) };
};

/** What `addCapsule` needs. */
export interface CapsuleOptions {
  /** Kilograms; `Infinity` makes a static body. */
  readonly mass: number;
  /** The end centres in the body's own frame, about its centre of mass. */
  readonly a: ReadonlyFloats;
  readonly b: ReadonlyFloats;
  readonly radius: number;
  readonly position: ReadonlyFloats;
  /** `[x, y, z, w]`; the identity unless stated. */
  readonly orientation?: ReadonlyFloats;
  /** Coefficient of restitution (0 unless stated): see `World.restitution`. */
  readonly restitution?: number;
}

/**
 * Adds a capsule body and returns its index. Its inertia is a solid
 * cylinder's along `a`–`b` (the caps' share is small at limb proportions),
 * with principal axes the body's own x, y and z, so a capsule should lie
 * near one of them.
 */
export const addCapsule = (world: World, options: CapsuleOptions): number => {
  const count = world.count;
  reserve(world, count + 1);
  world.count++;
  const { a: first, b: second, mass, radius } = options;
  const ax = second[0] - first[0];
  const ay = second[1] - first[1];
  const az = second[2] - first[2];
  const axisLength = hypot3(ax, ay, az);
  const sum = axisLength + radius;
  const along = 0.5 * mass * radius * radius;
  const across = (mass * (3 * radius * radius + sum * sum)) / 12;
  const quotient = 1 / axisLength;
  const long = axisLength > 1e-6;
  const ux = long ? ax * quotient : 0;
  const uy = long ? ay * quotient : 1;
  const uz = long ? az * quotient : 0;
  const finite = Number.isFinite(mass);
  world.inertia[3 * count] = finite ? across + (along - across) * ux * ux : Infinity;
  world.inertia[3 * count + 1] = finite ? across + (along - across) * uy * uy : Infinity;
  world.inertia[3 * count + 2] = finite ? across + (along - across) * uz * uz : Infinity;
  world.mass[count] = mass;
  world.radius[count] = radius;
  world.restitution[count] = options.restitution ?? 0;
  world.impact[count] = 0;
  for (let code = 0; code < 3; code++) {
    world.ends[6 * count + code] = first[code];
    world.ends[6 * count + 3 + code] = second[code];
    world.position[3 * count + code] = options.position[code];
    world.previousPosition[3 * count + code] = options.position[code];
    world.velocity[3 * count + code] = 0;
    world.angularVelocity[3 * count + code] = 0;
  }
  const orientation = options.orientation ?? [0, 0, 0, 1];
  for (let code = 0; code < 4; code++) {
    world.orientation[4 * count + code] = orientation[code];
    world.previousOrientation[4 * count + code] = orientation[code];
  }
  return count;
};

/** Adds a sphere body: a capsule whose ends meet at its centre. */
export const addSphere = (world: World, options: Omit<CapsuleOptions, "a" | "b">): number =>
  addCapsule(world, { ...options, a: [0, 0, 0], b: [0, 0, 0] });

// ------------------------------------------------------------ kernels
//
// Plain arithmetic over the world's arrays. Results match the code it was
// ported from to within rounding, not to the bit.
// Vectors in flight live in `world.scratch` at the slots below.

const S_N = 0; // a unit direction
const S_P = 3; // an impulse
const S_R1 = 6; // offsets from centres of mass
const S_R2 = 9;
const S_T = 12; // temporaries
const S_U = 15;
const S_V = 18;
const S_W = 21;
const S_Q1 = 24; // quaternions
const S_Q2 = 28;
const S_Q3 = 32;
const S_C = 36; // a correction
const S_K1 = 40; // each body's inverse inertia times r × n (or n), per unit λ
const S_K2 = 43;
const S_L = 46; // λ
// Per body of a contact pair: its axis, the lever to the axis point under the
// contact, that point's slide this substep, and the contact's height above it.
const S_A = 49;
const S_B = 59;
const CONTACT = 13; // numbers per noted contact

const isDynamic = (world: World, index: number): boolean =>
  index >= 0 && world.mass[index] !== Infinity;

/**
 * `|v|` by the plain square root, for the contact kernels' displacements
 * (metres), whose squares neither overflow nor, above the 1e-9 cut-offs,
 * underflow: much cheaper than `hypot3`'s scaling.
 */
const length3 = (xCoord: number, yCoord: number, zCoord: number): number =>
  Math.sqrt(xCoord * xCoord + yCoord * yCoord + zCoord * zCoord);

/** `v` rotated by `q`, written at `out[o]`: `v + 2w(u × v) + u × (2(u × v))`. */
const rotate = (
  out: Floats,
  value: number,
  qx: number,
  qy: number,
  qz: number,
  qw: number,
  vx: number,
  vy: number,
  vz: number,
): void => {
  const tx = (qy * vz - qz * vy) * 2;
  const ty = (qz * vx - qx * vz) * 2;
  const tz = (qx * vy - qy * vx) * 2;
  out[value] = vx + tx * qw + (qy * tz - qz * ty);
  out[value + 1] = vy + ty * qw + (qz * tx - qx * tz);
  out[value + 2] = vz + tz * qw + (qx * ty - qy * tx);
};

/** `vector` rotated by body `index`'s orientation (from `quaternion`), written at `out[o]`. */
const rotateBy = (
  out: Floats,
  value: number,
  quaternion: ReadonlyFloats,
  index: number,
  vector: ReadonlyFloats,
  vo: number,
): void =>
  rotate(
    out,
    value,
    quaternion[4 * index],
    quaternion[4 * index + 1],
    quaternion[4 * index + 2],
    quaternion[4 * index + 3],
    vector[vo],
    vector[vo + 1],
    vector[vo + 2],
  );

/** Unit `quaternion` turned by the small rotation vector `r` (`q + ½ r q`, renormalised), in place. */
const spin = (quaternion: Floats, value: number, rx: number, ry: number, rz: number): void => {
  const qx = quaternion[value];
  const qy = quaternion[value + 1];
  const qz = quaternion[value + 2];
  const qw = quaternion[value + 3];
  const sum = qx + 0.5 * (rx * qw + ry * qz - rz * qy);
  const yCoord = qy + 0.5 * (-rx * qz + ry * qw + rz * qx);
  const zCoord = qz + 0.5 * (rx * qy - ry * qx + rz * qw);
  const wCoord = qw + 0.5 * (-rx * qx - ry * qy - rz * qz);
  // Near unit length, so the squares can neither overflow nor underflow.
  const root = Math.sqrt(sum * sum + yCoord * yCoord + zCoord * zCoord + wCoord * wCoord);
  const quotient = root > 0 ? 1 / root : 1;
  quaternion[value] = sum * quotient;
  quaternion[value + 1] = yCoord * quotient;
  quaternion[value + 2] = zCoord * quotient;
  quaternion[value + 3] = wCoord * quotient;
};

/** `a ⊗ b`, written at `out[o]`. */
const multiply = (
  out: Floats,
  value: number,
  ax: number,
  ay: number,
  az: number,
  aw: number,
  bx: number,
  by: number,
  bz: number,
  bw: number,
): void => {
  const difference = aw * bw - ax * bx - ay * by - az * bz;
  const xCoord = aw * bx + ax * bw + ay * bz - az * by;
  const sum = aw * by - ax * bz + ay * bw + az * bx;
  const zCoord = aw * bz + ax * by - ay * bx + az * bw;
  out[value] = xCoord;
  out[value + 1] = sum;
  out[value + 2] = zCoord;
  out[value + 3] = difference;
};

/** The rotation vector (axis × angle) of unit quaternion `q[qo]`, the short way round, at `out[o]`. */
const rotationVector = (
  out: Floats,
  value: number,
  quaternion: ReadonlyFloats,
  qo: number,
): void => {
  const scale = quaternion[qo + 3] < 0 ? -1 : 1;
  const xCoord = quaternion[qo];
  const yCoord = quaternion[qo + 1];
  const zCoord = quaternion[qo + 2];
  const sin = hypot3(xCoord, yCoord, zCoord);
  if (sin < 1e-9) {
    out[value] = 2 * scale * xCoord;
    out[value + 1] = 2 * scale * yCoord;
    out[value + 2] = 2 * scale * zCoord;
    return;
  }
  const quotient = (2 * Math.atan2(sin, Math.abs(quaternion[qo + 3]))) / sin;
  out[value] = scale * xCoord * quotient;
  out[value + 1] = scale * yCoord * quotient;
  out[value + 2] = scale * zCoord * quotient;
};

/**
 * Body `index`'s inverse inertia applied to world vector `v[vo]`, written at
 * `out[o]`. A capsule's inertia is symmetric about its axis, so the work is
 * `v / I⊥ + (1 / I∥ − 1 / I⊥)(u · v) u` with `u` the axis in world space.
 */
const inverseInertia = (
  world: World,
  index: number,
  out: Floats,
  value: number,
  vector: ReadonlyFloats,
  vo: number,
): void => {
  const inertia = world.inertia;
  const ix = inertia[3 * index];
  const iy = inertia[3 * index + 1];
  const iz = inertia[3 * index + 2];
  if (ix === iy) symmetric(world, index, out, value, vector, vo, 2, ix, iz);
  else if (iy === iz) symmetric(world, index, out, value, vector, vo, 0, iy, ix);
  else if (ix === iz) symmetric(world, index, out, value, vector, vo, 1, ix, iy);
  else general(world, index, out, value, vector, vo);
};

/** `inverseInertia` for a body whose own axis `axis` (0–2) has moment `along`, the other two `across`. */
const symmetric = (
  world: World,
  index: number,
  out: Floats,
  value: number,
  vector: ReadonlyFloats,
  vo: number,
  axis: number,
  across: number,
  along: number,
): void => {
  const vx = vector[vo];
  const vy = vector[vo + 1];
  const vz = vector[vo + 2];
  const quotient = 1 / across;
  const extra = 1 / along - quotient;
  if (extra === 0) {
    out[value] = vx * quotient;
    out[value + 1] = vy * quotient;
    out[value + 2] = vz * quotient;
    return;
  }
  // The body's own axis in world space: a column of its rotation matrix.
  const orientation = world.orientation;
  const xCoord = orientation[4 * index];
  const yCoord = orientation[4 * index + 1];
  const zCoord = orientation[4 * index + 2];
  const wCoord = orientation[4 * index + 3];
  let ux = 1 - 2 * (yCoord * yCoord + zCoord * zCoord);
  let uy = 2 * (xCoord * yCoord + wCoord * zCoord);
  let uz = 2 * (xCoord * zCoord - wCoord * yCoord);
  if (axis === 1) {
    ux = 2 * (xCoord * yCoord - wCoord * zCoord);
    uy = 1 - 2 * (xCoord * xCoord + zCoord * zCoord);
    uz = 2 * (yCoord * zCoord + wCoord * xCoord);
  } else if (axis === 2) {
    ux = 2 * (xCoord * zCoord + wCoord * yCoord);
    uy = 2 * (yCoord * zCoord - wCoord * xCoord);
    uz = 1 - 2 * (xCoord * xCoord + yCoord * yCoord);
  }
  const product = (ux * vx + uy * vy + uz * vz) * extra;
  out[value] = vx * quotient + ux * product;
  out[value + 1] = vy * quotient + uy * product;
  out[value + 2] = vz * quotient + uz * product;
};

/** `inverseInertia` for any principal moments: into the body's frame, scaled, and back. */
const general = (
  world: World,
  index: number,
  out: Floats,
  value: number,
  vector: ReadonlyFloats,
  vo: number,
): void => {
  const orientation = world.orientation;
  const qx = orientation[4 * index];
  const qy = orientation[4 * index + 1];
  const qz = orientation[4 * index + 2];
  const qw = orientation[4 * index + 3];
  const scratch = world.scratch;
  rotate(scratch, S_T, -qx, -qy, -qz, qw, vector[vo], vector[vo + 1], vector[vo + 2]);
  const inertia = world.inertia;
  rotate(
    out,
    value,
    qx,
    qy,
    qz,
    qw,
    scratch[S_T] / inertia[3 * index],
    scratch[S_T + 1] / inertia[3 * index + 1],
    scratch[S_T + 2] / inertia[3 * index + 2],
  );
};

/**
 * Generalised inverse mass of body `i` for a push along unit `n` at offset
 * `r` (both in scratch), or for a pure turn about `n` when `ro` is negative.
 * Leaves the body's turn per unit impulse, I⁻¹ (r × n) or I⁻¹ n, at `ko`.
 */
const weight = (world: World, index: number, ro: number, no: number, ko: number): number => {
  if (!isDynamic(world, index)) return 0;
  const scratch = world.scratch;
  if (ro < 0) {
    inverseInertia(world, index, scratch, ko, scratch, no);
    return (
      scratch[no] * scratch[ko] +
      scratch[no + 1] * scratch[ko + 1] +
      scratch[no + 2] * scratch[ko + 2]
    );
  }
  // rn = r × n
  scratch[S_V] = scratch[ro + 1] * scratch[no + 2] - scratch[ro + 2] * scratch[no + 1];
  scratch[S_V + 1] = scratch[ro + 2] * scratch[no] - scratch[ro] * scratch[no + 2];
  scratch[S_V + 2] = scratch[ro] * scratch[no + 1] - scratch[ro + 1] * scratch[no];
  inverseInertia(world, index, scratch, ko, scratch, S_V);
  return (
    1 / world.mass[index] +
    (scratch[S_V] * scratch[ko] +
      scratch[S_V + 1] * scratch[ko + 1] +
      scratch[S_V + 2] * scratch[ko + 2])
  );
};

/** `r × p` (both in scratch), written at `S_W`. */
const crossInto = (scale: Float64Array, ro: number, po: number): void => {
  scale[S_W] = scale[ro + 1] * scale[po + 2] - scale[ro + 2] * scale[po + 1];
  scale[S_W + 1] = scale[ro + 2] * scale[po] - scale[ro] * scale[po + 2];
  scale[S_W + 2] = scale[ro] * scale[po + 1] - scale[ro + 1] * scale[po];
};

/**
 * XPBD's update for the correction at `S_C`, with the bodies' points at
 * scratch offsets `r1` and `r2` (−1 for a rotation): its direction at `S_N`
 * the impulse λ·n at `S_P`, and λ at `S_L`, at most `limit`. False (and λ
 * zero) when there is nothing to correct.
 */
const correction = (
  world: World,
  b1: number,
  r1: number,
  b2: number,
  r2: number,
  compliance: number,
  limit: number,
): boolean => {
  const scratch = world.scratch;
  scratch[S_L] = 0;
  const length3Value = length3(scratch[S_C], scratch[S_C + 1], scratch[S_C + 2]);
  if (length3Value < 1e-9) return false;
  const quotient = 1 / length3Value;
  scratch[S_N] = scratch[S_C] * quotient;
  scratch[S_N + 1] = scratch[S_C + 1] * quotient;
  scratch[S_N + 2] = scratch[S_C + 2] * quotient;
  const sum = weight(world, b1, r1, S_N, S_K1) + weight(world, b2, r2, S_N, S_K2);
  if (sum <= 0) return false;
  const lambda = Math.min(length3Value / (sum + compliance), limit);
  scratch[S_L] = lambda;
  scratch[S_P] = scratch[S_N] * lambda;
  scratch[S_P + 1] = scratch[S_N + 1] * lambda;
  scratch[S_P + 2] = scratch[S_N + 2] * lambda;
  return true;
};

/**
 * Moves body `b1`'s point at offset `S_R1` along the correction at `S_C`,
 * and body `b2`'s point at `S_R2` against it, shared by their generalised
 * inverse masses. `compliance` (XPBD's α / h²) makes it a spring; `limit`
 * caps its λ.
 */
const applyPositional = (
  world: World,
  b1: number,
  b2: number,
  compliance: number,
  limit = Infinity,
): void => {
  if (!correction(world, b1, S_R1, b2, S_R2, compliance, limit)) return;
  const scratch = world.scratch;
  const position = world.position;
  if (isDynamic(world, b1)) {
    const quotient = 1 / world.mass[b1];
    position[3 * b1] += scratch[S_P] * quotient;
    position[3 * b1 + 1] += scratch[S_P + 1] * quotient;
    position[3 * b1 + 2] += scratch[S_P + 2] * quotient;
    const length = scratch[S_L];
    spin(
      world.orientation,
      4 * b1,
      scratch[S_K1] * length,
      scratch[S_K1 + 1] * length,
      scratch[S_K1 + 2] * length,
    );
  }
  if (isDynamic(world, b2)) {
    const quotient = 1 / world.mass[b2];
    position[3 * b2] -= scratch[S_P] * quotient;
    position[3 * b2 + 1] -= scratch[S_P + 1] * quotient;
    position[3 * b2 + 2] -= scratch[S_P + 2] * quotient;
    const length = -scratch[S_L];
    spin(
      world.orientation,
      4 * b2,
      scratch[S_K2] * length,
      scratch[S_K2 + 1] * length,
      scratch[S_K2 + 2] * length,
    );
  }
};

/** Turns body `b1` by the rotation vector at `S_C` and `b2` the other way, shared by their inertia. */
const applyAngular = (world: World, b1: number, b2: number, compliance: number): void => {
  if (!correction(world, b1, -1, b2, -1, compliance, Infinity)) return;
  const scratch = world.scratch;
  const length = scratch[S_L];
  if (isDynamic(world, b1))
    spin(
      world.orientation,
      4 * b1,
      scratch[S_K1] * length,
      scratch[S_K1 + 1] * length,
      scratch[S_K1 + 2] * length,
    );
  if (isDynamic(world, b2))
    spin(
      world.orientation,
      4 * b2,
      -scratch[S_K2] * length,
      -scratch[S_K2 + 1] * length,
      -scratch[S_K2 + 2] * length,
    );
};

/** How far a drive closes its error in one substep `h`: a spring of natural frequency ω, implicitly. */
const driveFraction = (omega: number, h: number): number => {
  const product = omega * omega * h * h;
  return product / (1 + product);
};

/**
 * A muscle's compliance over one substep (α / h², the inverse of k h²):
 * with a load, k = load · ω²; without, chosen so the drive closes the
 * fraction a spring of ω would on the two bodies alone, whose weight is `wCoord`.
 */
const muscleCompliance = (muscle: Muscle, h: number, wCoord: number): number =>
  muscle.load !== undefined
    ? 1 / (muscle.load * muscle.omega * muscle.omega * h * h)
    : (wCoord * (1 - driveFraction(muscle.omega, h))) / driveFraction(muscle.omega, h);

/** The orientation of child relative to parent, `conj(qp) ⊗ qc`, at `S_Q2`. */
const relative = (world: World, parent: number, child: number): void => {
  const orientation = world.orientation;
  const firstProduct = 4 * parent;
  const secondProduct = 4 * child;
  multiply(
    world.scratch,
    S_Q2,
    -orientation[firstProduct],
    -orientation[firstProduct + 1],
    -orientation[firstProduct + 2],
    orientation[firstProduct + 3],
    orientation[secondProduct],
    orientation[secondProduct + 1],
    orientation[secondProduct + 2],
    orientation[secondProduct + 3],
  );
};

const solveMuscle = (world: World, joint: Joint, h: number): void => {
  const { child, parent } = joint;
  const scratch = world.scratch;
  const orientation = world.orientation;
  const target = joint.target;
  // want = qp ⊗ target; err = rotationVector(want ⊗ conj(qc))
  multiply(
    scratch,
    S_Q1,
    orientation[4 * parent],
    orientation[4 * parent + 1],
    orientation[4 * parent + 2],
    orientation[4 * parent + 3],
    target[0],
    target[1],
    target[2],
    target[3],
  );
  multiply(
    scratch,
    S_Q3,
    scratch[S_Q1],
    scratch[S_Q1 + 1],
    scratch[S_Q1 + 2],
    scratch[S_Q1 + 3],
    -orientation[4 * child],
    -orientation[4 * child + 1],
    -orientation[4 * child + 2],
    orientation[4 * child + 3],
  );
  rotationVector(scratch, S_C, scratch, S_Q3);
  const hypot3Value = hypot3(scratch[S_C], scratch[S_C + 1], scratch[S_C + 2]);
  if (hypot3Value <= 1e-9) return;
  const quotient = 1 / hypot3Value;
  scratch[S_N] = scratch[S_C] * quotient;
  scratch[S_N + 1] = scratch[S_C + 1] * quotient;
  scratch[S_N + 2] = scratch[S_C + 2] * quotient;
  const sum = weight(world, parent, -1, S_N, S_U) + weight(world, child, -1, S_N, S_U);
  scratch[S_C] = -scratch[S_C];
  scratch[S_C + 1] = -scratch[S_C + 1];
  scratch[S_C + 2] = -scratch[S_C + 2];
  applyAngular(world, parent, child, muscleCompliance(joint.muscle, h, sum));
};

const solveHinge = (
  world: World,
  joint: Joint,
  hinge: { readonly axis: ReadonlyFloats; readonly min: number; readonly max: number },
): void => {
  const { child, parent } = joint;
  const scratch = world.scratch;
  const orientation = world.orientation;
  const axis = hinge.axis;
  // Align the child's hinge axis with the parent's: turn by a1 × a2.
  rotateBy(scratch, S_R1, orientation, parent, axis, 0);
  rotateBy(scratch, S_R2, orientation, child, axis, 0);
  scratch[S_C] = scratch[S_R1 + 1] * scratch[S_R2 + 2] - scratch[S_R1 + 2] * scratch[S_R2 + 1];
  scratch[S_C + 1] = scratch[S_R1 + 2] * scratch[S_R2] - scratch[S_R1] * scratch[S_R2 + 2];
  scratch[S_C + 2] = scratch[S_R1] * scratch[S_R2 + 1] - scratch[S_R1 + 1] * scratch[S_R2];
  applyAngular(world, parent, child, 0);
  // The angle about the hinge, from rest, held within its range.
  relative(world, parent, child);
  rotationVector(scratch, S_C, scratch, S_Q2);
  const angle = scratch[S_C] * axis[0] + scratch[S_C + 1] * axis[1] + scratch[S_C + 2] * axis[2];
  const clamped = Math.min(hinge.max, Math.max(hinge.min, angle));
  if (clamped === angle) return;
  rotateBy(scratch, S_C, orientation, parent, axis, 0);
  const over = angle - clamped;
  scratch[S_C] *= over;
  scratch[S_C + 1] *= over;
  scratch[S_C + 2] *= over;
  applyAngular(world, parent, child, 0);
};

const solveCone = (world: World, joint: Joint, cone: number): void => {
  const { child, parent } = joint;
  const scratch = world.scratch;
  relative(world, parent, child);
  rotationVector(scratch, S_R1, scratch, S_Q2);
  const angle = hypot3(scratch[S_R1], scratch[S_R1 + 1], scratch[S_R1 + 2]);
  if (angle <= cone) return;
  rotateBy(scratch, S_C, world.orientation, parent, scratch, S_R1);
  const quotient = (angle - cone) / angle;
  scratch[S_C] *= quotient;
  scratch[S_C + 1] *= quotient;
  scratch[S_C + 2] *= quotient;
  applyAngular(world, parent, child, 0);
};

/** Sets `S_R1`/`S_R2` to the anchors' offsets and `S_C` to the gap from body 1's anchor to body 2's. */
const anchors = (
  world: World,
  b1: number,
  local1: ReadonlyFloats,
  b2: number,
  local2: ReadonlyFloats,
): void => {
  const scratch = world.scratch;
  const position = world.position;
  anchor(world, b1, local1, S_R1);
  anchor(world, b2, local2, S_R2);
  const p1x = b1 >= 0 ? position[3 * b1] : 0;
  const p1y = b1 >= 0 ? position[3 * b1 + 1] : 0;
  const p1z = b1 >= 0 ? position[3 * b1 + 2] : 0;
  const p2x = b2 >= 0 ? position[3 * b2] : 0;
  const p2y = b2 >= 0 ? position[3 * b2 + 1] : 0;
  const p2z = b2 >= 0 ? position[3 * b2 + 2] : 0;
  scratch[S_C] = p2x + scratch[S_R2] - (p1x + scratch[S_R1]);
  scratch[S_C + 1] = p2y + scratch[S_R2 + 1] - (p1y + scratch[S_R1 + 1]);
  scratch[S_C + 2] = p2z + scratch[S_R2 + 2] - (p1z + scratch[S_R1 + 2]);
};

/** A point given in body `bound`'s frame as an offset from its centre in world axes (a world point for −1). */
const anchor = (world: World, bound: number, local: ReadonlyFloats, value: number): void => {
  const scratch = world.scratch;
  if (bound >= 0) rotateBy(scratch, value, world.orientation, bound, local, 0);
  else {
    scratch[value] = local[0];
    scratch[value + 1] = local[1];
    scratch[value + 2] = local[2];
  }
};

const solveJoint = (world: World, joint: Joint, h: number): void => {
  if (joint.muscle.omega > 0) solveMuscle(world, joint, h);
  if (joint.hinge !== undefined) solveHinge(world, joint, joint.hinge);
  else if (joint.cone !== undefined) solveCone(world, joint, joint.cone);
  // The joint centre: the two bodies' anchors meet.
  anchors(world, joint.parent, joint.inParent, joint.child, joint.inChild);
  applyPositional(world, joint.parent, joint.child, 0);
};

const solveDistance = (world: World, distance: Distance, h: number): void => {
  anchors(world, distance.a, distance.pointA, distance.b, distance.pointB);
  const scratch = world.scratch;
  const gap = hypot3(scratch[S_C], scratch[S_C + 1], scratch[S_C + 2]);
  if (gap < 1e-12) return;
  const quotient = (gap - distance.length) / gap;
  scratch[S_C] *= quotient;
  scratch[S_C + 1] *= quotient;
  scratch[S_C + 2] *= quotient;
  applyPositional(world, distance.a, distance.b, distance.compliance / (h * h));
};

const solveDrive = (world: World, drive: Drive, h: number): void => {
  const { muscle } = drive;
  if (muscle.omega <= 0) return;
  const body = drive.body;
  const scratch = world.scratch;
  const w2 = muscle.omega * muscle.omega * h * h;
  const mass = drive.mass ?? world.mass[body];
  const worldInertia = world.inertia;
  const inertia =
    drive.inertia ??
    (worldInertia[3 * body] + worldInertia[3 * body + 1] + worldInertia[3 * body + 2]) / 3;
  const position = world.position;
  for (let code = 0; code < 3; code++) {
    scratch[S_R1 + code] = 0;
    scratch[S_R2 + code] = 0;
    scratch[S_C + code] = drive.position[code] - position[3 * body + code];
  }
  applyPositional(world, body, -1, 1 / (mass * w2));
  const firstOrientation = world.orientation;
  const secondOrientation = drive.orientation;
  multiply(
    scratch,
    S_Q1,
    secondOrientation[0],
    secondOrientation[1],
    secondOrientation[2],
    secondOrientation[3],
    -firstOrientation[4 * body],
    -firstOrientation[4 * body + 1],
    -firstOrientation[4 * body + 2],
    firstOrientation[4 * body + 3],
  );
  rotationVector(scratch, S_C, scratch, S_Q1);
  applyAngular(world, body, -1, 1 / (inertia * w2));
};

/** One end of body `bound` (offset `end` into `world.ends`) against the ground, with static friction. */
const solveGround = (world: World, ground: ReadonlyFloats, bound: number, end: number): void => {
  const scratch = world.scratch;
  const position = world.position;
  const ends = world.ends;
  rotateBy(scratch, S_R1, world.orientation, bound, ends, end);
  const nx = ground[0];
  const ny = ground[1];
  const nz = ground[2];
  const height =
    nx * (position[3 * bound] + scratch[S_R1]) +
    ny * (position[3 * bound + 1] + scratch[S_R1 + 1]) +
    nz * (position[3 * bound + 2] + scratch[S_R1 + 2]) +
    ground[3];
  const depth = world.radius[bound] - height;
  if (depth <= 0) return;
  scratch[S_C] = nx * depth;
  scratch[S_C + 1] = ny * depth;
  scratch[S_C + 2] = nz * depth;
  if (world.firstPass)
    hit(
      world,
      bound,
      -1,
      nx,
      ny,
      nz,
      position[3 * bound] + scratch[S_R1],
      position[3 * bound + 1] + scratch[S_R1 + 1],
      position[3 * bound + 2] + scratch[S_R1 + 2],
    );
  applyPositional(world, bound, -1, 0);
  const normal = scratch[S_L];
  // Static friction: undo the contact point's slide along the ground this
  // substep, as far as friction holds.
  const pq = world.previousOrientation;
  const px = world.previousPosition;
  rotateBy(scratch, S_T, pq, bound, ends, end);
  const wasX = px[3 * bound] + scratch[S_T];
  const wasY = px[3 * bound + 1] + scratch[S_T + 1];
  const wasZ = px[3 * bound + 2] + scratch[S_T + 2];
  rotateBy(scratch, S_R1, world.orientation, bound, ends, end);
  slide(
    world,
    bound,
    -1,
    normal,
    position[3 * bound] + scratch[S_R1] - wasX,
    position[3 * bound + 1] + scratch[S_R1 + 1] - wasY,
    position[3 * bound + 2] + scratch[S_R1 + 2] - wasZ,
    nx,
    ny,
    nz,
  );
  note(world, bound, -1, depth, world.radius[bound], ground, S_R1, S_R1);
};

/**
 * Undoes the tangential part of displacement `d` across normal `n`, with λ at
 * most `friction` times the normal correction's λ, `normal` (Coulomb's law).
 */
const slide = (
  world: World,
  b1: number,
  b2: number,
  normal: number,
  dx: number,
  dy: number,
  dz: number,
  nx: number,
  ny: number,
  nz: number,
): void => {
  const scratch = world.scratch;
  const dn = nx * dx + ny * dy + nz * dz;
  const tx = dx - nx * dn;
  const ty = dy - ny * dn;
  const tz = dz - nz * dn;
  const length = hypot3(tx, ty, tz);
  const limit = world.friction * normal;
  if (length < 1e-9 || limit <= 0) return;
  scratch[S_C] = -tx;
  scratch[S_C + 1] = -ty;
  scratch[S_C + 2] = -tz;
  applyPositional(world, b1, b2, 0, limit);
};

/**
 * Notes a contact of the last pass, with each body's lever to its axis under
 * the contact (at scratch `o1` and `o2`), for
 * the velocity solve and rolling resistance,
 * which act on the velocities once the substep's positions are solved.
 * (Undoing the turn on every contact pass fights the contacts and sets a
 * resting stack jittering.)
 */
const note = (
  world: World,
  b1: number,
  b2: number,
  depth: number,
  radius: number,
  contact: ReadonlyFloats,
  o1: number,
  o2: number,
): void => {
  if (!world.lastPass || (!world.velocitySolve && world.rollingFriction <= 0)) return;
  if (world.contacts.length < CONTACT * (world.contactCount + 1))
    world.contacts = grown(world.contacts, 2 * world.contacts.length);
  const contacts = world.contacts;
  const product = CONTACT * world.contactCount++;
  const scratch = world.scratch;
  contacts[product] = b1;
  contacts[product + 1] = b2;
  contacts[product + 2] = depth;
  contacts[product + 3] = radius;
  contacts[product + 4] = contact[0];
  contacts[product + 5] = contact[1];
  contacts[product + 6] = contact[2];
  for (let code = 0; code < 3; code++) {
    contacts[product + 7 + code] = scratch[o1 + code];
    contacts[product + 10 + code] = scratch[o2 + code];
  }
};

/**
 * Rolling resistance: at each contact the last pass found, takes up to
 * `rollingFriction · depth / (radius · h)` off the two bodies' relative turn
 * rate about axes in the contact plane.
 */
const resistRolling = (world: World, h: number): void => {
  if (world.rollingFriction <= 0) return;
  const { contacts, scratch } = world;
  for (let value = 0; value < CONTACT * world.contactCount; value += CONTACT) {
    const b1 = contacts[value];
    const b2 = contacts[value + 1];
    const rate = rollingRate(world, value);
    if (rate < 1e-12) continue;
    scratch[S_N] = scratch[S_C] / rate;
    scratch[S_N + 1] = scratch[S_C + 1] / rate;
    scratch[S_N + 2] = scratch[S_C + 2] / rate;
    const weights = weight(world, b1, -1, S_N, S_K1) + weight(world, b2, -1, S_N, S_K2);
    if (weights <= 0) continue;
    const cut =
      Math.min(rate, (world.rollingFriction * contacts[value + 2]) / (contacts[value + 3] * h)) /
      weights;
    addTurn(world, b1, S_K1, -cut);
    addTurn(world, b2, S_K2, cut);
  }
};

/** The two bodies' relative turn rate in the plane of the contact noted at `contacts[o]`, at `S_C`; returns its size. */
const rollingRate = (world: World, value: number): number => {
  const { contacts, scratch, angularVelocity } = world;
  const b1 = contacts[value];
  const b2 = contacts[value + 1];
  const nx = contacts[value + 4];
  const ny = contacts[value + 5];
  const nz = contacts[value + 6];
  const position = b2 >= 0 ? 1 : 0;
  const product = 3 * Math.max(b2, 0);
  const dx = angularVelocity[3 * b1] - position * angularVelocity[product];
  const dy = angularVelocity[3 * b1 + 1] - position * angularVelocity[product + 1];
  const dz = angularVelocity[3 * b1 + 2] - position * angularVelocity[product + 2];
  const dn = nx * dx + ny * dy + nz * dz;
  scratch[S_C] = dx - nx * dn;
  scratch[S_C + 1] = dy - ny * dn;
  scratch[S_C + 2] = dz - nz * dn;
  return hypot3(scratch[S_C], scratch[S_C + 1], scratch[S_C + 2]);
};

/**
 * Müller et al.'s velocity solve, before restitution: at each contact the
 * last pass found, takes off the two bodies' relative speed along the normal,
 * which the position solve leaves behind as rebound.
 */
const solveVelocities = (world: World): void => {
  const { contacts, scratch } = world;
  for (let value = 0; value < CONTACT * world.contactCount; value += CONTACT) {
    const b1 = contacts[value];
    const b2 = contacts[value + 1];
    for (let code = 0; code < 3; code++) {
      scratch[S_N + code] = contacts[value + 4 + code];
      scratch[S_R1 + code] = contacts[value + 7 + code];
      scratch[S_R2 + code] = contacts[value + 10 + code];
    }
    relativeVelocity(world, b1, b2);
    push(
      world,
      b1,
      b2,
      -(
        scratch[S_N] * scratch[S_C] +
        scratch[S_N + 1] * scratch[S_C + 1] +
        scratch[S_N + 2] * scratch[S_C + 2]
      ),
    );
  }
};

/** The relative velocity of body `b1`'s point at lever `S_R1` and `b2`'s at `S_R2` (−1: the ground), at `S_C`. */
const relativeVelocity = (world: World, b1: number, b2: number): void => {
  const { angularVelocity, scratch, velocity } = world;
  scratch[S_C] = 0;
  scratch[S_C + 1] = 0;
  scratch[S_C + 2] = 0;
  pointVelocity(velocity, angularVelocity, scratch, b1, S_R1, 1);
  if (b2 >= 0) pointVelocity(velocity, angularVelocity, scratch, b2, S_R2, -1);
};

/** Adds `position` times body `bound`'s velocity at lever `ro` to `S_C`. */
const pointVelocity = (
  vector: Float64Array,
  weights: Float64Array,
  scale: Float64Array,
  bound: number,
  ro: number,
  position: number,
): void => {
  const product = 3 * bound;
  scale[S_C] +=
    position *
    (vector[product] + weights[product + 1] * scale[ro + 2] - weights[product + 2] * scale[ro + 1]);
  scale[S_C + 1] +=
    position *
    (vector[product + 1] + weights[product + 2] * scale[ro] - weights[product] * scale[ro + 2]);
  scale[S_C + 2] +=
    position *
    (vector[product + 2] + weights[product] * scale[ro + 1] - weights[product + 1] * scale[ro]);
};

/** Changes the two bodies' relative velocity along `S_N`, at levers `S_R1` and `S_R2`, by `dv`. */
const push = (world: World, b1: number, b2: number, dv: number): void => {
  const weights = weight(world, b1, S_R1, S_N, S_K1) + weight(world, b2, S_R2, S_N, S_K2);
  if (weights <= 0) return;
  const quotient = dv / weights;
  kick(world, b1, S_K1, quotient);
  kick(world, b2, S_K2, -quotient);
};

/** Body `bound`'s velocity plus impulse `point` along `S_N`, its turn rate plus `point` times the vector at `ko`, if it moves. */
const kick = (world: World, bound: number, ko: number, point: number): void => {
  if (!isDynamic(world, bound)) return;
  const { scratch, velocity } = world;
  const quotient = point / world.mass[bound];
  velocity[3 * bound] += scratch[S_N] * quotient;
  velocity[3 * bound + 1] += scratch[S_N + 1] * quotient;
  velocity[3 * bound + 2] += scratch[S_N + 2] * quotient;
  addTurn(world, bound, ko, point);
};

/** Body `bound`'s angular velocity plus `position` times the vector at scratch `ko`, if it moves. */
const addTurn = (world: World, bound: number, ko: number, position: number): void => {
  if (!isDynamic(world, bound)) return;
  const scratch = world.scratch;
  const angularVelocity = world.angularVelocity;
  angularVelocity[3 * bound] += scratch[ko] * position;
  angularVelocity[3 * bound + 1] += scratch[ko + 1] * position;
  angularVelocity[3 * bound + 2] += scratch[ko + 2] * position;
};

/** Body `bound`'s capsule in world space, into `out`. */
const worldCapsule = (world: World, bound: number, out: Float64Array): void => {
  const position = world.position;
  rotateBy(out, 0, world.orientation, bound, world.ends, 6 * bound);
  rotateBy(out, 3, world.orientation, bound, world.ends, 6 * bound + 3);
  for (let code = 0; code < 3; code++) {
    out[code] += position[3 * bound + code];
    out[3 + code] += position[3 * bound + code];
  }
  out[6] = world.radius[bound];
};

const joined = (world: World, first: number, second: number): boolean => {
  for (const joint of world.joints)
    if (
      (joint.parent === first && joint.child === second) ||
      (joint.parent === second && joint.child === first)
    )
      return true;
  return false;
};

/**
 * Velocity of body `bound`'s material at world point `p` along `n`: `(v + ω × r) · n`
 * with `r = p − x`. Zero for a static body or none (−1).
 */
const normalSpeed = (
  world: World,
  bound: number,
  nx: number,
  ny: number,
  nz: number,
  px: number,
  py: number,
  pz: number,
): number => {
  if (!isDynamic(world, bound)) return 0;
  const velocity = world.velocity;
  const angularVelocity = world.angularVelocity;
  const position = world.position;
  const rx = px - position[3 * bound];
  const ry = py - position[3 * bound + 1];
  const rz = pz - position[3 * bound + 2];
  const wx = angularVelocity[3 * bound];
  const wy = angularVelocity[3 * bound + 1];
  const wz = angularVelocity[3 * bound + 2];
  return (
    (velocity[3 * bound] + wy * rz - wz * ry) * nx +
    (velocity[3 * bound + 1] + wz * rx - wx * rz) * ny +
    (velocity[3 * bound + 2] + wx * ry - wy * rx) * nz
  );
};

/**
 * Notes a contact for restitution, which `restitute` applies once velocities
 * are derived, with the speed body `b1` was closing on `b2` along `n` before
 * the substep's solve (negative when closing). Also records each body's hardest impact.
 */
const hit = (
  world: World,
  b1: number,
  b2: number,
  nx: number,
  ny: number,
  nz: number,
  px: number,
  py: number,
  pz: number,
): void => {
  const closing =
    normalSpeed(world, b1, nx, ny, nz, px, py, pz) - normalSpeed(world, b2, nx, ny, nz, px, py, pz);
  if (closing >= 0) return;
  noteImpact(world, b1, -closing);
  noteImpact(world, b2, -closing);
  const largest = Math.max(restitutionOf(world, b1), restitutionOf(world, b2));
  if (largest <= 0) return;
  if (world.hits.length < 9 * (world.hitCount + 1))
    world.hits = grown(world.hits, 2 * world.hits.length);
  const hits = world.hits;
  const product = 9 * world.hitCount++;
  hits[product] = b1;
  hits[product + 1] = b2;
  hits[product + 2] = nx;
  hits[product + 3] = ny;
  hits[product + 4] = nz;
  hits[product + 5] = px;
  hits[product + 6] = py;
  hits[product + 7] = pz;
  hits[product + 8] = closing * largest;
};

const noteImpact = (world: World, bound: number, speed: number): void => {
  if (bound >= 0 && speed > world.impact[bound]) world.impact[bound] = speed;
};

const restitutionOf = (world: World, bound: number): number =>
  bound >= 0 ? world.restitution[bound] : 0;

/**
 * Restitution (Müller et al. 2020, §3.6): at each contact the first pass
 * found (later passes see it already pushed apart), sets the bodies' relative normal speed to `−e` times what it was
 * before the solve. Below the speed gravity gives in two substeps it bounces
 * nothing, so resting bodies stay at rest.
 */
const restitute = (world: World, h: number): void => {
  const hits = world.hits;
  const scratch = world.scratch;
  const gravity = world.gravity;
  const still = 2 * h * hypot3(gravity[0], gravity[1], gravity[2]);
  for (let value = 0; value < 9 * world.hitCount; value += 9) {
    const target = -hits[value + 8];
    if (target <= still) continue;
    const b1 = hits[value];
    const b2 = hits[value + 1];
    const nx = hits[value + 2];
    const ny = hits[value + 3];
    const nz = hits[value + 4];
    const px = hits[value + 5];
    const py = hits[value + 6];
    const pz = hits[value + 7];
    const now =
      normalSpeed(world, b1, nx, ny, nz, px, py, pz) -
      normalSpeed(world, b2, nx, ny, nz, px, py, pz);
    const dv = target - now;
    if (dv <= 0) continue;
    scratch[S_N] = nx;
    scratch[S_N + 1] = ny;
    scratch[S_N + 2] = nz;
    offset(world, b1, S_R1, px, py, pz);
    offset(world, b2, S_R2, px, py, pz);
    const sum = weight(world, b1, S_R1, S_N, S_K1) + weight(world, b2, S_R2, S_N, S_K2);
    if (sum <= 0) continue;
    const lambda = dv / sum;
    if (isDynamic(world, b1)) applyImpulse(world, b1, S_K1, lambda);
    if (isDynamic(world, b2)) applyImpulse(world, b2, S_K2, -lambda);
  }
};

/** Point `p`'s offset from body `bound`'s centre of mass, at scratch offset `ro` (nothing for no body). */
const offset = (
  world: World,
  bound: number,
  ro: number,
  px: number,
  py: number,
  pz: number,
): void => {
  if (bound < 0) return;
  const scratch = world.scratch;
  const position = world.position;
  scratch[ro] = px - position[3 * bound];
  scratch[ro + 1] = py - position[3 * bound + 1];
  scratch[ro + 2] = pz - position[3 * bound + 2];
};

/** Body `bound`'s velocities after impulse `lambda` along `S_N`, its turn per unit impulse at `ko`. */
const applyImpulse = (world: World, bound: number, ko: number, lambda: number): void => {
  const scratch = world.scratch;
  const quotient = lambda / world.mass[bound];
  for (let code = 0; code < 3; code++) {
    world.velocity[3 * bound + code] += scratch[S_N + code] * quotient;
    world.angularVelocity[3 * bound + code] += scratch[ko + code] * lambda;
  }
};

/** Pushes overlapping bodies apart, found by sweep-and-prune over their capsules' bounds. */
const solveContacts = (world: World): void => {
  updateBounds(world);
  const pairs = Broadphase.sweepAndPrune(world.pairs, world.sweep, world.bounds, world.count);
  // Alternate the order from pass to pass (symmetric Gauss–Seidel), so the
  // bias one order gives a resting stack cancels rather than accumulates.
  const reverse = (world.pass++ & 1) === 1;
  for (let count = 0; count < pairs.count; count++) {
    const difference = reverse ? pairs.count - 1 - count : count;
    solvePair(world, pairs.first[difference], pairs.second[difference], reverse);
  }
};

/** Each body's capsule's bounds, for the broad phase. */
const updateBounds = (world: World): void => {
  const { bounds, capsuleA } = world;
  for (let bound = 0; bound < world.count; bound++) {
    worldCapsule(world, bound, capsuleA);
    bounds.min.x[bound] = Math.min(capsuleA[0], capsuleA[3]) - capsuleA[6];
    bounds.min.y[bound] = Math.min(capsuleA[1], capsuleA[4]) - capsuleA[6];
    bounds.min.z[bound] = Math.min(capsuleA[2], capsuleA[5]) - capsuleA[6];
    bounds.max.x[bound] = Math.max(capsuleA[0], capsuleA[3]) + capsuleA[6];
    bounds.max.y[bound] = Math.max(capsuleA[1], capsuleA[4]) + capsuleA[6];
    bounds.max.z[bound] = Math.max(capsuleA[2], capsuleA[5]) + capsuleA[6];
  }
};

/** Bodies `first` and `second`, whose bounds overlap, pushed apart at one or two contacts. */
const solvePair = (world: World, first: number, second: number, reverse: boolean): void => {
  if (!isDynamic(world, first) && !isDynamic(world, second)) return;
  if (joined(world, first, second)) return;
  const { capsuleA, capsuleB, contact, contact2 } = world;
  worldCapsule(world, first, capsuleA);
  worldCapsule(world, second, capsuleB);
  const count = Narrowphase.capsuleCapsuleManifold(contact, contact2, capsuleA, capsuleB);
  const radius = Math.min(capsuleA[6], capsuleB[6]);
  if (count === 1) solveContact(world, first, second, contact, radius);
  else if (count === 2) {
    solveContact(world, first, second, reverse ? contact2 : contact, radius);
    solveContact(world, first, second, reverse ? contact : contact2, radius);
  }
};

/** One contact between bodies `first` and `second`: pushed apart, then held by static and rolling friction. */
const solveContact = (
  world: World,
  first: number,
  second: number,
  contact: Float64Array,
  radius: number,
): void => {
  const depth = contact[3];
  if (depth <= 0) return;
  const scratch = world.scratch;
  const position = world.position;
  for (let code = 0; code < 3; code++) {
    scratch[S_C + code] = contact[code] * depth;
    scratch[S_R1 + code] = contact[4 + code] - position[3 * first + code];
    scratch[S_R2 + code] = contact[4 + code] - position[3 * second + code];
  }
  if (world.firstPass)
    hit(
      world,
      first,
      second,
      contact[0],
      contact[1],
      contact[2],
      contact[4],
      contact[5],
      contact[6],
    );
  applyPositional(world, first, second, 0);
  holdPair(world, first, second, contact, scratch[S_L]);
  note(world, first, second, depth, radius, contact, S_A + 3, S_B + 3);
};

/**
 * Static friction between bodies `first` and `second` at `contact`: undoes their
 * relative slide this substep, with λ at most `friction` times the normal
 * correction's λ, `normal` (Coulomb's law). Along each body's
 * length the slide and the lever are taken on its axis, and only across it at
 * the contact surface: a log rocking on its two end contacts then doesn't read
 * as slip, which friction would turn into a walk along its length.
 */
const holdPair = (
  world: World,
  first: number,
  second: number,
  contact: Float64Array,
  normal: number,
): void => {
  axisSlide(world, first, world.capsuleA, contact, S_A);
  axisSlide(world, second, world.capsuleB, contact, S_B);
  const scratch = world.scratch;
  const nx = contact[0];
  const ny = contact[1];
  const nz = contact[2];
  let tx = scratch[S_A + 6] - scratch[S_B + 6];
  let ty = scratch[S_A + 7] - scratch[S_B + 7];
  let tz = scratch[S_A + 8] - scratch[S_B + 8];
  const dn = nx * tx + ny * ty + nz * tz;
  tx -= nx * dn;
  ty -= ny * dn;
  tz -= nz * dn;
  const length = length3(tx, ty, tz);
  if (length < 1e-9) return;
  scratch[S_N] = tx / length;
  scratch[S_N + 1] = ty / length;
  scratch[S_N + 2] = tz / length;
  const weights =
    axisWeight(world, first, S_A, contact, S_K1) + axisWeight(world, second, S_B, contact, S_K2);
  if (weights <= 0) return;
  const lambda = Math.min(length / weights, world.friction * normal);
  shove(world, first, S_K1, -lambda);
  shove(world, second, S_K2, lambda);
};

/**
 * Body `index`'s part of a contact for `holdPair`, at scratch offset `value`: its
 * axis, the lever to its axis point under `contact`, how far its material
 * there slid this substep (on the axis along its length, at the surface
 * across it), and the contact's height above the axis.
 */
const axisSlide = (
  world: World,
  index: number,
  capsule: Float64Array,
  contact: Float64Array,
  value: number,
): void => {
  const scratch = world.scratch;
  const position = world.position;
  const lx = capsule[3] - capsule[0];
  const ly = capsule[4] - capsule[1];
  const lz = capsule[5] - capsule[2];
  const length = length3(lx, ly, lz);
  const quotient = length > 0 ? 1 / length : 0;
  scratch[value] = lx * quotient;
  scratch[value + 1] = ly * quotient;
  scratch[value + 2] = lz * quotient;
  const px = contact[4];
  const py = contact[5];
  const pz = contact[6];
  const height =
    (px - position[3 * index]) * contact[0] +
    (py - position[3 * index + 1]) * contact[1] +
    (pz - position[3 * index + 2]) * contact[2];
  scratch[value + 9] = height;
  const rx = px - height * contact[0] - position[3 * index];
  const ry = py - height * contact[1] - position[3 * index + 1];
  const rz = pz - height * contact[2] - position[3 * index + 2];
  scratch[value + 3] = rx;
  scratch[value + 4] = ry;
  scratch[value + 5] = rz;
  // The turn from the body's pose now back to its pose at the substep's start.
  const orientation = world.orientation;
  const pq = world.previousOrientation;
  multiply(
    scratch,
    S_Q1,
    pq[4 * index],
    pq[4 * index + 1],
    pq[4 * index + 2],
    pq[4 * index + 3],
    -orientation[4 * index],
    -orientation[4 * index + 1],
    -orientation[4 * index + 2],
    orientation[4 * index + 3],
  );
  const dx = scratch[S_Q1];
  const dy = scratch[S_Q1 + 1];
  const dz = scratch[S_Q1 + 2];
  const dw = scratch[S_Q1 + 3];
  // The axis point's slide, plus the surface's extra slide across the axis.
  const pp = world.previousPosition;
  rotate(scratch, S_Q3, dx, dy, dz, dw, rx, ry, rz);
  const mx = rx + position[3 * index] - pp[3 * index] - scratch[S_Q3];
  const my = ry + position[3 * index + 1] - pp[3 * index + 1] - scratch[S_Q3 + 1];
  const mz = rz + position[3 * index + 2] - pp[3 * index + 2] - scratch[S_Q3 + 2];
  rotate(scratch, S_Q3, dx, dy, dz, dw, contact[0], contact[1], contact[2]);
  let ex = height * (contact[0] - scratch[S_Q3]);
  let ey = height * (contact[1] - scratch[S_Q3 + 1]);
  let ez = height * (contact[2] - scratch[S_Q3 + 2]);
  const along = ex * scratch[value] + ey * scratch[value + 1] + ez * scratch[value + 2];
  ex -= along * scratch[value];
  ey -= along * scratch[value + 1];
  ez -= along * scratch[value + 2];
  scratch[value + 6] = mx + ex;
  scratch[value + 7] = my + ey;
  scratch[value + 8] = mz + ez;
};

/**
 * Body `index`'s generalised inverse mass for a push along `S_N` at the lever
 * `axisSlide` left at `value`: the push turns it about the axis point, plus, across
 * its length only, about the contact surface. Leaves I⁻¹τ at `ko`.
 */
const axisWeight = (
  world: World,
  index: number,
  value: number,
  contact: Float64Array,
  ko: number,
): number => {
  if (!isDynamic(world, index)) return 0;
  const scratch = world.scratch;
  const tx = scratch[S_N];
  const ty = scratch[S_N + 1];
  const tz = scratch[S_N + 2];
  const along = tx * scratch[value] + ty * scratch[value + 1] + tz * scratch[value + 2];
  const amount = scratch[value + 9];
  const cx = (tx - along * scratch[value]) * amount;
  const cy = (ty - along * scratch[value + 1]) * amount;
  const cz = (tz - along * scratch[value + 2]) * amount;
  const nx = contact[0];
  const ny = contact[1];
  const nz = contact[2];
  // τ = lever × t + n × (the across part of t) · height
  scratch[S_W] = scratch[value + 4] * tz - scratch[value + 5] * ty + ny * cz - nz * cy;
  scratch[S_W + 1] = scratch[value + 5] * tx - scratch[value + 3] * tz + nz * cx - nx * cz;
  scratch[S_W + 2] = scratch[value + 3] * ty - scratch[value + 4] * tx + nx * cy - ny * cx;
  inverseInertia(world, index, scratch, ko, scratch, S_W);
  return (
    1 / world.mass[index] +
    scratch[S_W] * scratch[ko] +
    scratch[S_W + 1] * scratch[ko + 1] +
    scratch[S_W + 2] * scratch[ko + 2]
  );
};

/** Moves body `index` by `lambda` along `S_N` and turns it by `lambda` times the I⁻¹τ at `ko`. */
const shove = (world: World, index: number, ko: number, lambda: number): void => {
  if (!isDynamic(world, index)) return;
  const scratch = world.scratch;
  const position = world.position;
  const quotient = lambda / world.mass[index];
  position[3 * index] += scratch[S_N] * quotient;
  position[3 * index + 1] += scratch[S_N + 1] * quotient;
  position[3 * index + 2] += scratch[S_N + 2] * quotient;
  spin(
    world.orientation,
    4 * index,
    scratch[ko] * lambda,
    scratch[ko + 1] * lambda,
    scratch[ko + 2] * lambda,
  );
};

/** Muscles also damp: the relative turn rate between parent and child bleeds away. */
const dampJoint = (world: World, joint: Joint, h: number): void => {
  const { muscle } = joint;
  if (muscle.omega <= 0 || muscle.zeta <= 0) return;
  const { child, parent } = joint;
  const scratch = world.scratch;
  const angularVelocity = world.angularVelocity;
  scratch[S_C] = angularVelocity[3 * child] - angularVelocity[3 * parent];
  scratch[S_C + 1] = angularVelocity[3 * child + 1] - angularVelocity[3 * parent + 1];
  scratch[S_C + 2] = angularVelocity[3 * child + 2] - angularVelocity[3 * parent + 2];
  const count = hypot3(scratch[S_C], scratch[S_C + 1], scratch[S_C + 2]);
  if (count < 1e-9) return;
  const quotient = 1 / count;
  scratch[S_N] = scratch[S_C] * quotient;
  scratch[S_N + 1] = scratch[S_C + 1] * quotient;
  scratch[S_N + 2] = scratch[S_C + 2] * quotient;
  const weights = weight(world, parent, -1, S_N, S_U) + weight(world, child, -1, S_N, S_U);
  // Damping torque 2ζω·load, taken implicitly over the substep.
  const load = muscle.load ?? 1 / weights;
  const ch = 2 * muscle.zeta * muscle.omega * load * h;
  const impulse = (count * ch) / (1 + weights * ch);
  scratch[S_P] = scratch[S_N] * impulse;
  scratch[S_P + 1] = scratch[S_N + 1] * impulse;
  scratch[S_P + 2] = scratch[S_N + 2] * impulse;
  if (isDynamic(world, parent)) {
    inverseInertia(world, parent, scratch, S_T, scratch, S_P);
    angularVelocity[3 * parent] += scratch[S_T];
    angularVelocity[3 * parent + 1] += scratch[S_T + 1];
    angularVelocity[3 * parent + 2] += scratch[S_T + 2];
  }
  if (isDynamic(world, child)) {
    inverseInertia(world, child, scratch, S_T, scratch, S_P);
    angularVelocity[3 * child] -= scratch[S_T];
    angularVelocity[3 * child + 1] -= scratch[S_T + 1];
    angularVelocity[3 * child + 2] -= scratch[S_T + 2];
  }
};

const dampDrive = (world: World, drive: Drive, h: number): void => {
  const { muscle } = drive;
  if (muscle.omega <= 0 || muscle.zeta <= 0) return;
  const body = drive.body;
  const product = 2 * muscle.zeta * muscle.omega * h;
  const mass = drive.mass ?? world.mass[body];
  const linear = (product * mass) / world.mass[body];
  const inertia = world.inertia;
  const own = (inertia[3 * body] + inertia[3 * body + 1] + inertia[3 * body + 2]) / 3;
  const angular = (product * (drive.inertia ?? own)) / own;
  const kv = 1 / (1 + linear);
  const kw = 1 / (1 + angular);
  for (let index = 0; index < 3; index++) {
    world.velocity[3 * body + index] *= kv;
    world.angularVelocity[3 * body + index] *= kw;
  }
};

const integrate = (world: World, h: number): void => {
  const { angularVelocity, gravity, orientation, position, velocity } = world;
  for (let bound = 0; bound < world.count; bound++) {
    if (!isDynamic(world, bound)) continue;
    for (let code = 0; code < 3; code++) {
      world.previousPosition[3 * bound + code] = position[3 * bound + code];
      velocity[3 * bound + code] = velocity[3 * bound + code] + gravity[code] * h;
      position[3 * bound + code] = position[3 * bound + code] + velocity[3 * bound + code] * h;
    }
    for (let code = 0; code < 4; code++)
      world.previousOrientation[4 * bound + code] = orientation[4 * bound + code];
    spin(
      orientation,
      4 * bound,
      angularVelocity[3 * bound] * h,
      angularVelocity[3 * bound + 1] * h,
      angularVelocity[3 * bound + 2] * h,
    );
  }
};

/** Velocities from how far each body moved this substep. */
const updateVelocities = (world: World, h: number): void => {
  const { angularVelocity, orientation, position, previousOrientation: pq, scratch } = world;
  const quotient = 1 / h;
  for (let bound = 0; bound < world.count; bound++) {
    if (!isDynamic(world, bound)) continue;
    for (let code = 0; code < 3; code++)
      world.velocity[3 * bound + code] =
        (position[3 * bound + code] - world.previousPosition[3 * bound + code]) * quotient;
    const product = 4 * bound;
    multiply(
      scratch,
      S_Q1,
      orientation[product],
      orientation[product + 1],
      orientation[product + 2],
      orientation[product + 3],
      -pq[product],
      -pq[product + 1],
      -pq[product + 2],
      pq[product + 3],
    );
    rotationVector(scratch, S_T, scratch, S_Q1);
    angularVelocity[3 * bound] = scratch[S_T] * quotient;
    angularVelocity[3 * bound + 1] = scratch[S_T + 1] * quotient;
    angularVelocity[3 * bound + 2] = scratch[S_T + 2] * quotient;
  }
};

/** Both ends of every dynamic body against the ground. */
const solveGrounds = (world: World, ground: ReadonlyFloats): void => {
  for (let bound = 0; bound < world.count; bound++) {
    if (!isDynamic(world, bound)) continue;
    solveGround(world, ground, bound, 6 * bound);
    solveGround(world, ground, bound, 6 * bound + 3);
  }
};

/**
 * Advances the world `dt` seconds in `substeps` substeps. Each substep
 * predicts every body under gravity, then solves, in order: joints (muscle,
 * limit, then the anchors meeting), distance constraints, drives, ground
 * contacts, and contacts between bodies; then derives velocities and applies
 * restitution, rolling resistance and the muscles' damping. `World.impact`
 * holds each body's hardest hit during the step.
 */
export const step = (world: World, dt: number, substeps = 20): void => {
  if (dt <= 0) return;
  world.impact.fill(0, 0, world.count);
  const quotient = dt / substeps;
  for (let count = 0; count < substeps; count++) substep(world, quotient);
};

const substep = (world: World, h: number): void => {
  integrate(world, h);
  for (const joint of world.joints) solveJoint(world, joint, h);
  for (const distance of world.distances) solveDistance(world, distance, h);
  for (const drive of world.drives) solveDrive(world, drive, h);
  solveAllContacts(world);
  updateVelocities(world, h);
  // Rebound off first, then any bounce restitution asks for.
  if (world.velocitySolve) solveVelocities(world);
  restitute(world, h);
  resistRolling(world, h);
  for (const joint of world.joints) dampJoint(world, joint, h);
  for (const drive of world.drives) dampDrive(world, drive, h);
};

/** The contact passes over bodies and the ground, noting the last pass's contacts and the first's hits. */
const solveAllContacts = (world: World): void => {
  world.contactCount = 0;
  world.hitCount = 0;
  for (let pass = 0; pass < world.contactIterations; pass++) {
    world.lastPass = pass === world.contactIterations - 1;
    world.firstPass = pass === 0;
    if (world.collisions) solveContacts(world);
    if (Option.isSome(world.ground)) solveGrounds(world, world.ground.value);
  }
};

/** A blow: impulse `impulse` (N s) at world point `at` on body `bound`. */
export const strike = (
  world: World,
  bound: number,
  at: ReadonlyFloats,
  impulse: ReadonlyFloats,
): void => {
  const scratch = world.scratch;
  const position = world.position;
  const quotient = 1 / world.mass[bound];
  for (let code = 0; code < 3; code++) {
    world.velocity[3 * bound + code] += impulse[code] * quotient;
    scratch[S_R1 + code] = at[code] - position[3 * bound + code];
    scratch[S_P + code] = impulse[code];
  }
  crossInto(scratch, S_R1, S_P);
  inverseInertia(world, bound, scratch, S_T, scratch, S_W);
  for (let code = 0; code < 3; code++)
    world.angularVelocity[3 * bound + code] += scratch[S_T + code];
};

/** A point given in body `bound`'s own frame, in world space. */
export const pointOn = (
  out: Floats,
  world: World,
  bound: number,
  local: ReadonlyFloats,
): Floats => {
  rotateBy(out, 0, world.orientation, bound, local, 0);
  out[0] += world.position[3 * bound];
  out[1] += world.position[3 * bound + 1];
  out[2] += world.position[3 * bound + 2];
  return out;
};

/** The child's rotation relative to its parent now, `[x, y, z, w]`: what its muscle aims to make `target`. */
export const jointRotation = (out: Floats, world: World, joint: Joint): Floats => {
  relative(world, joint.parent, joint.child);
  for (let code = 0; code < 4; code++) out[code] = world.scratch[S_Q2 + code];
  return out;
};

/** The rotation vector (axis × angle) of unit quaternion `quaternion`, the short way round. */
export const toRotationVector = (out: Floats, quaternion: ReadonlyFloats): Floats => {
  rotationVector(out, 0, quaternion, 0);
  return out;
};

const GROUND: ReadonlyFloats = [0, 1, 0, 0];

/** The lowest point of any body's surface above the ground plane (`y = 0` if there is none; negative is sunk in). */
export const lowestClearance = (world: World): number => {
  const ground = Option.getOrElse(world.ground, () => GROUND);
  let low = Infinity;
  for (let bound = 0; bound < world.count; bound++) {
    worldCapsule(world, bound, world.capsuleA);
    const capsuleA = world.capsuleA;
    for (let value = 0; value <= 3; value += 3)
      low = Math.min(
        low,
        ground[0] * capsuleA[value] +
          ground[1] * capsuleA[value + 1] +
          ground[2] * capsuleA[value + 2] +
          ground[3] -
          capsuleA[6],
      );
  }
  return low;
};

/** Total kinetic energy, ½mv² + ½ωᵀIω, of the dynamic bodies, in joules. */
export const kineticEnergy = (world: World): number => {
  const scratch = world.scratch;
  let energy = 0;
  for (let bound = 0; bound < world.count; bound++) {
    if (!isDynamic(world, bound)) continue;
    const velocity = world.velocity;
    energy +=
      0.5 *
      world.mass[bound] *
      (velocity[3 * bound] ** 2 + velocity[3 * bound + 1] ** 2 + velocity[3 * bound + 2] ** 2);
    const orientation = world.orientation;
    const angularVelocity = world.angularVelocity;
    rotate(
      scratch,
      S_T,
      -orientation[4 * bound],
      -orientation[4 * bound + 1],
      -orientation[4 * bound + 2],
      orientation[4 * bound + 3],
      angularVelocity[3 * bound],
      angularVelocity[3 * bound + 1],
      angularVelocity[3 * bound + 2],
    );
    const inertia = world.inertia;
    energy +=
      0.5 *
      (inertia[3 * bound] * scratch[S_T] ** 2 +
        inertia[3 * bound + 1] * scratch[S_T + 1] ** 2 +
        inertia[3 * bound + 2] * scratch[S_T + 2] ** 2);
  }
  return energy;
};

/** Total potential energy of the dynamic bodies in the world's gravity, in joules (zero at the origin). */
export const potentialEnergy = (world: World): number => {
  const gravity = world.gravity;
  const position = world.position;
  let energy = 0;
  for (let bound = 0; bound < world.count; bound++)
    if (isDynamic(world, bound))
      energy -=
        world.mass[bound] *
        (gravity[0] * position[3 * bound] +
          gravity[1] * position[3 * bound + 1] +
          gravity[2] * position[3 * bound + 2]);
  return energy;
};
