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

const emptyColumns = (n: number): Vector3Columns => ({
  x: new Float64Array(n),
  y: new Float64Array(n),
  z: new Float64Array(n),
});

/** An empty world. */
export const make = (options: Options = {}): World => {
  const n = options.capacity ?? 16;
  const gravity = options.gravity ?? [0, -9.81, 0];
  const ground = options.ground ?? [0, 1, 0, 0];
  return {
    count: 0,
    position: new Float64Array(3 * n),
    orientation: new Float64Array(4 * n),
    velocity: new Float64Array(3 * n),
    angularVelocity: new Float64Array(3 * n),
    previousPosition: new Float64Array(3 * n),
    previousOrientation: new Float64Array(4 * n),
    mass: new Float64Array(n),
    inertia: new Float64Array(3 * n),
    ends: new Float64Array(6 * n),
    radius: new Float64Array(n),
    restitution: new Float64Array(n),
    impact: new Float64Array(n),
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
    bounds: { min: emptyColumns(n), max: emptyColumns(n) },
    pairs: Broadphase.makePairs(),
    sweep: Broadphase.makeSweepAndPrune(),
  };
};

const grown = (array: Float64Array, length: number): Float64Array => {
  const next = new Float64Array(length);
  next.set(array);
  return next;
};

const reserve = (world: World, n: number): void => {
  if (world.mass.length >= n) return;
  const size = Math.max(n, world.mass.length * 2);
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
  const i = world.count;
  reserve(world, i + 1);
  world.count++;
  const { a, b, mass, radius: r } = options;
  const ax = b[0] - a[0];
  const ay = b[1] - a[1];
  const az = b[2] - a[2];
  const axisLength = hypot3(ax, ay, az);
  const l = axisLength + r;
  const along = 0.5 * mass * r * r;
  const across = (mass * (3 * r * r + l * l)) / 12;
  const k = 1 / axisLength;
  const long = axisLength > 1e-6;
  const ux = long ? ax * k : 0;
  const uy = long ? ay * k : 1;
  const uz = long ? az * k : 0;
  const finite = Number.isFinite(mass);
  world.inertia[3 * i] = finite ? across + (along - across) * ux * ux : Infinity;
  world.inertia[3 * i + 1] = finite ? across + (along - across) * uy * uy : Infinity;
  world.inertia[3 * i + 2] = finite ? across + (along - across) * uz * uz : Infinity;
  world.mass[i] = mass;
  world.radius[i] = r;
  world.restitution[i] = options.restitution ?? 0;
  world.impact[i] = 0;
  for (let c = 0; c < 3; c++) {
    world.ends[6 * i + c] = a[c];
    world.ends[6 * i + 3 + c] = b[c];
    world.position[3 * i + c] = options.position[c];
    world.previousPosition[3 * i + c] = options.position[c];
    world.velocity[3 * i + c] = 0;
    world.angularVelocity[3 * i + c] = 0;
  }
  const q = options.orientation ?? [0, 0, 0, 1];
  for (let c = 0; c < 4; c++) {
    world.orientation[4 * i + c] = q[c];
    world.previousOrientation[4 * i + c] = q[c];
  }
  return i;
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

const isDynamic = (world: World, i: number): boolean => i >= 0 && world.mass[i] !== Infinity;

/**
 * `|v|` by the plain square root, for the contact kernels' displacements
 * (metres), whose squares neither overflow nor, above the 1e-9 cut-offs,
 * underflow: much cheaper than `hypot3`'s scaling.
 */
const length3 = (x: number, y: number, z: number): number => Math.sqrt(x * x + y * y + z * z);

/** `v` rotated by `q`, written at `out[o]`: `v + 2w(u × v) + u × (2(u × v))`. */
const rotate = (
  out: Floats,
  o: number,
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
  out[o] = vx + tx * qw + (qy * tz - qz * ty);
  out[o + 1] = vy + ty * qw + (qz * tx - qx * tz);
  out[o + 2] = vz + tz * qw + (qx * ty - qy * tx);
};

/** `v` rotated by body `i`'s orientation (from `q`), written at `out[o]`. */
const rotateBy = (
  out: Floats,
  o: number,
  q: ReadonlyFloats,
  i: number,
  v: ReadonlyFloats,
  vo: number,
): void =>
  rotate(out, o, q[4 * i], q[4 * i + 1], q[4 * i + 2], q[4 * i + 3], v[vo], v[vo + 1], v[vo + 2]);

/** Unit `q` turned by the small rotation vector `r` (`q + ½ r q`, renormalised), in place. */
const spin = (q: Floats, o: number, rx: number, ry: number, rz: number): void => {
  const qx = q[o];
  const qy = q[o + 1];
  const qz = q[o + 2];
  const qw = q[o + 3];
  const x = qx + 0.5 * (rx * qw + ry * qz - rz * qy);
  const y = qy + 0.5 * (-rx * qz + ry * qw + rz * qx);
  const z = qz + 0.5 * (rx * qy - ry * qx + rz * qw);
  const w = qw + 0.5 * (-rx * qx - ry * qy - rz * qz);
  // Near unit length, so the squares can neither overflow nor underflow.
  const l = Math.sqrt(x * x + y * y + z * z + w * w);
  const k = l > 0 ? 1 / l : 1;
  q[o] = x * k;
  q[o + 1] = y * k;
  q[o + 2] = z * k;
  q[o + 3] = w * k;
};

/** `a ⊗ b`, written at `out[o]`. */
const multiply = (
  out: Floats,
  o: number,
  ax: number,
  ay: number,
  az: number,
  aw: number,
  bx: number,
  by: number,
  bz: number,
  bw: number,
): void => {
  const w = aw * bw - ax * bx - ay * by - az * bz;
  const x = aw * bx + ax * bw + ay * bz - az * by;
  const y = aw * by - ax * bz + ay * bw + az * bx;
  const z = aw * bz + ax * by - ay * bx + az * bw;
  out[o] = x;
  out[o + 1] = y;
  out[o + 2] = z;
  out[o + 3] = w;
};

/** The rotation vector (axis × angle) of unit quaternion `q[qo]`, the short way round, at `out[o]`. */
const rotationVector = (out: Floats, o: number, q: ReadonlyFloats, qo: number): void => {
  const s = q[qo + 3] < 0 ? -1 : 1;
  const x = q[qo];
  const y = q[qo + 1];
  const z = q[qo + 2];
  const sin = hypot3(x, y, z);
  if (sin < 1e-9) {
    out[o] = 2 * s * x;
    out[o + 1] = 2 * s * y;
    out[o + 2] = 2 * s * z;
    return;
  }
  const k = (2 * Math.atan2(sin, Math.abs(q[qo + 3]))) / sin;
  out[o] = s * x * k;
  out[o + 1] = s * y * k;
  out[o + 2] = s * z * k;
};

/**
 * Body `i`'s inverse inertia applied to world vector `v[vo]`, written at
 * `out[o]`. A capsule's inertia is symmetric about its axis, so the work is
 * `v / I⊥ + (1 / I∥ − 1 / I⊥)(u · v) u` with `u` the axis in world space.
 */
const inverseInertia = (
  world: World,
  i: number,
  out: Floats,
  o: number,
  v: ReadonlyFloats,
  vo: number,
): void => {
  const inertia = world.inertia;
  const ix = inertia[3 * i];
  const iy = inertia[3 * i + 1];
  const iz = inertia[3 * i + 2];
  if (ix === iy) symmetric(world, i, out, o, v, vo, 2, ix, iz);
  else if (iy === iz) symmetric(world, i, out, o, v, vo, 0, iy, ix);
  else if (ix === iz) symmetric(world, i, out, o, v, vo, 1, ix, iy);
  else general(world, i, out, o, v, vo);
};

/** `inverseInertia` for a body whose own axis `axis` (0–2) has moment `along`, the other two `across`. */
const symmetric = (
  world: World,
  i: number,
  out: Floats,
  o: number,
  v: ReadonlyFloats,
  vo: number,
  axis: number,
  across: number,
  along: number,
): void => {
  const vx = v[vo];
  const vy = v[vo + 1];
  const vz = v[vo + 2];
  const k = 1 / across;
  const extra = 1 / along - k;
  if (extra === 0) {
    out[o] = vx * k;
    out[o + 1] = vy * k;
    out[o + 2] = vz * k;
    return;
  }
  // The body's own axis in world space: a column of its rotation matrix.
  const q = world.orientation;
  const x = q[4 * i];
  const y = q[4 * i + 1];
  const z = q[4 * i + 2];
  const w = q[4 * i + 3];
  let ux = 1 - 2 * (y * y + z * z);
  let uy = 2 * (x * y + w * z);
  let uz = 2 * (x * z - w * y);
  if (axis === 1) {
    ux = 2 * (x * y - w * z);
    uy = 1 - 2 * (x * x + z * z);
    uz = 2 * (y * z + w * x);
  } else if (axis === 2) {
    ux = 2 * (x * z + w * y);
    uy = 2 * (y * z - w * x);
    uz = 1 - 2 * (x * x + y * y);
  }
  const d = (ux * vx + uy * vy + uz * vz) * extra;
  out[o] = vx * k + ux * d;
  out[o + 1] = vy * k + uy * d;
  out[o + 2] = vz * k + uz * d;
};

/** `inverseInertia` for any principal moments: into the body's frame, scaled, and back. */
const general = (
  world: World,
  i: number,
  out: Floats,
  o: number,
  v: ReadonlyFloats,
  vo: number,
): void => {
  const q = world.orientation;
  const qx = q[4 * i];
  const qy = q[4 * i + 1];
  const qz = q[4 * i + 2];
  const qw = q[4 * i + 3];
  const s = world.scratch;
  rotate(s, S_T, -qx, -qy, -qz, qw, v[vo], v[vo + 1], v[vo + 2]);
  const inertia = world.inertia;
  rotate(
    out,
    o,
    qx,
    qy,
    qz,
    qw,
    s[S_T] / inertia[3 * i],
    s[S_T + 1] / inertia[3 * i + 1],
    s[S_T + 2] / inertia[3 * i + 2],
  );
};

/**
 * Generalised inverse mass of body `i` for a push along unit `n` at offset
 * `r` (both in scratch), or for a pure turn about `n` when `ro` is negative.
 * Leaves the body's turn per unit impulse, I⁻¹ (r × n) or I⁻¹ n, at `ko`.
 */
const weight = (world: World, i: number, ro: number, no: number, ko: number): number => {
  if (!isDynamic(world, i)) return 0;
  const s = world.scratch;
  if (ro < 0) {
    inverseInertia(world, i, s, ko, s, no);
    return s[no] * s[ko] + s[no + 1] * s[ko + 1] + s[no + 2] * s[ko + 2];
  }
  // rn = r × n
  s[S_V] = s[ro + 1] * s[no + 2] - s[ro + 2] * s[no + 1];
  s[S_V + 1] = s[ro + 2] * s[no] - s[ro] * s[no + 2];
  s[S_V + 2] = s[ro] * s[no + 1] - s[ro + 1] * s[no];
  inverseInertia(world, i, s, ko, s, S_V);
  return 1 / world.mass[i] + (s[S_V] * s[ko] + s[S_V + 1] * s[ko + 1] + s[S_V + 2] * s[ko + 2]);
};

/** `r × p` (both in scratch), written at `S_W`. */
const crossInto = (s: Float64Array, ro: number, po: number): void => {
  s[S_W] = s[ro + 1] * s[po + 2] - s[ro + 2] * s[po + 1];
  s[S_W + 1] = s[ro + 2] * s[po] - s[ro] * s[po + 2];
  s[S_W + 2] = s[ro] * s[po + 1] - s[ro + 1] * s[po];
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
  const s = world.scratch;
  s[S_L] = 0;
  const c = length3(s[S_C], s[S_C + 1], s[S_C + 2]);
  if (c < 1e-9) return false;
  const k = 1 / c;
  s[S_N] = s[S_C] * k;
  s[S_N + 1] = s[S_C + 1] * k;
  s[S_N + 2] = s[S_C + 2] * k;
  const w = weight(world, b1, r1, S_N, S_K1) + weight(world, b2, r2, S_N, S_K2);
  if (w <= 0) return false;
  const lambda = Math.min(c / (w + compliance), limit);
  s[S_L] = lambda;
  s[S_P] = s[S_N] * lambda;
  s[S_P + 1] = s[S_N + 1] * lambda;
  s[S_P + 2] = s[S_N + 2] * lambda;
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
  const s = world.scratch;
  const position = world.position;
  if (isDynamic(world, b1)) {
    const m = 1 / world.mass[b1];
    position[3 * b1] += s[S_P] * m;
    position[3 * b1 + 1] += s[S_P + 1] * m;
    position[3 * b1 + 2] += s[S_P + 2] * m;
    const l = s[S_L];
    spin(world.orientation, 4 * b1, s[S_K1] * l, s[S_K1 + 1] * l, s[S_K1 + 2] * l);
  }
  if (isDynamic(world, b2)) {
    const m = 1 / world.mass[b2];
    position[3 * b2] -= s[S_P] * m;
    position[3 * b2 + 1] -= s[S_P + 1] * m;
    position[3 * b2 + 2] -= s[S_P + 2] * m;
    const l = -s[S_L];
    spin(world.orientation, 4 * b2, s[S_K2] * l, s[S_K2 + 1] * l, s[S_K2 + 2] * l);
  }
};

/** Turns body `b1` by the rotation vector at `S_C` and `b2` the other way, shared by their inertia. */
const applyAngular = (world: World, b1: number, b2: number, compliance: number): void => {
  if (!correction(world, b1, -1, b2, -1, compliance, Infinity)) return;
  const s = world.scratch;
  const l = s[S_L];
  if (isDynamic(world, b1))
    spin(world.orientation, 4 * b1, s[S_K1] * l, s[S_K1 + 1] * l, s[S_K1 + 2] * l);
  if (isDynamic(world, b2))
    spin(world.orientation, 4 * b2, -s[S_K2] * l, -s[S_K2 + 1] * l, -s[S_K2 + 2] * l);
};

/** How far a drive closes its error in one substep `h`: a spring of natural frequency ω, implicitly. */
const driveFraction = (omega: number, h: number): number => {
  const k = omega * omega * h * h;
  return k / (1 + k);
};

/**
 * A muscle's compliance over one substep (α / h², the inverse of k h²):
 * with a load, k = load · ω²; without, chosen so the drive closes the
 * fraction a spring of ω would on the two bodies alone, whose weight is `w`.
 */
const muscleCompliance = (muscle: Muscle, h: number, w: number): number =>
  muscle.load !== undefined
    ? 1 / (muscle.load * muscle.omega * muscle.omega * h * h)
    : (w * (1 - driveFraction(muscle.omega, h))) / driveFraction(muscle.omega, h);

/** The orientation of child relative to parent, `conj(qp) ⊗ qc`, at `S_Q2`. */
const relative = (world: World, parent: number, child: number): void => {
  const q = world.orientation;
  const p = 4 * parent;
  const c = 4 * child;
  multiply(
    world.scratch,
    S_Q2,
    -q[p],
    -q[p + 1],
    -q[p + 2],
    q[p + 3],
    q[c],
    q[c + 1],
    q[c + 2],
    q[c + 3],
  );
};

const solveMuscle = (world: World, joint: Joint, h: number): void => {
  const { child: c, parent: p } = joint;
  const s = world.scratch;
  const q = world.orientation;
  const t = joint.target;
  // want = qp ⊗ target; err = rotationVector(want ⊗ conj(qc))
  multiply(s, S_Q1, q[4 * p], q[4 * p + 1], q[4 * p + 2], q[4 * p + 3], t[0], t[1], t[2], t[3]);
  multiply(
    s,
    S_Q3,
    s[S_Q1],
    s[S_Q1 + 1],
    s[S_Q1 + 2],
    s[S_Q1 + 3],
    -q[4 * c],
    -q[4 * c + 1],
    -q[4 * c + 2],
    q[4 * c + 3],
  );
  rotationVector(s, S_C, s, S_Q3);
  const e = hypot3(s[S_C], s[S_C + 1], s[S_C + 2]);
  if (e <= 1e-9) return;
  const k = 1 / e;
  s[S_N] = s[S_C] * k;
  s[S_N + 1] = s[S_C + 1] * k;
  s[S_N + 2] = s[S_C + 2] * k;
  const w = weight(world, p, -1, S_N, S_U) + weight(world, c, -1, S_N, S_U);
  s[S_C] = -s[S_C];
  s[S_C + 1] = -s[S_C + 1];
  s[S_C + 2] = -s[S_C + 2];
  applyAngular(world, p, c, muscleCompliance(joint.muscle, h, w));
};

const solveHinge = (
  world: World,
  joint: Joint,
  hinge: { readonly axis: ReadonlyFloats; readonly min: number; readonly max: number },
): void => {
  const { child: c, parent: p } = joint;
  const s = world.scratch;
  const q = world.orientation;
  const axis = hinge.axis;
  // Align the child's hinge axis with the parent's: turn by a1 × a2.
  rotateBy(s, S_R1, q, p, axis, 0);
  rotateBy(s, S_R2, q, c, axis, 0);
  s[S_C] = s[S_R1 + 1] * s[S_R2 + 2] - s[S_R1 + 2] * s[S_R2 + 1];
  s[S_C + 1] = s[S_R1 + 2] * s[S_R2] - s[S_R1] * s[S_R2 + 2];
  s[S_C + 2] = s[S_R1] * s[S_R2 + 1] - s[S_R1 + 1] * s[S_R2];
  applyAngular(world, p, c, 0);
  // The angle about the hinge, from rest, held within its range.
  relative(world, p, c);
  rotationVector(s, S_C, s, S_Q2);
  const angle = s[S_C] * axis[0] + s[S_C + 1] * axis[1] + s[S_C + 2] * axis[2];
  const clamped = Math.min(hinge.max, Math.max(hinge.min, angle));
  if (clamped === angle) return;
  rotateBy(s, S_C, q, p, axis, 0);
  const over = angle - clamped;
  s[S_C] *= over;
  s[S_C + 1] *= over;
  s[S_C + 2] *= over;
  applyAngular(world, p, c, 0);
};

const solveCone = (world: World, joint: Joint, cone: number): void => {
  const { child: c, parent: p } = joint;
  const s = world.scratch;
  relative(world, p, c);
  rotationVector(s, S_R1, s, S_Q2);
  const angle = hypot3(s[S_R1], s[S_R1 + 1], s[S_R1 + 2]);
  if (angle <= cone) return;
  rotateBy(s, S_C, world.orientation, p, s, S_R1);
  const k = (angle - cone) / angle;
  s[S_C] *= k;
  s[S_C + 1] *= k;
  s[S_C + 2] *= k;
  applyAngular(world, p, c, 0);
};

/** Sets `S_R1`/`S_R2` to the anchors' offsets and `S_C` to the gap from body 1's anchor to body 2's. */
const anchors = (
  world: World,
  b1: number,
  local1: ReadonlyFloats,
  b2: number,
  local2: ReadonlyFloats,
): void => {
  const s = world.scratch;
  const x = world.position;
  anchor(world, b1, local1, S_R1);
  anchor(world, b2, local2, S_R2);
  const p1x = b1 >= 0 ? x[3 * b1] : 0;
  const p1y = b1 >= 0 ? x[3 * b1 + 1] : 0;
  const p1z = b1 >= 0 ? x[3 * b1 + 2] : 0;
  const p2x = b2 >= 0 ? x[3 * b2] : 0;
  const p2y = b2 >= 0 ? x[3 * b2 + 1] : 0;
  const p2z = b2 >= 0 ? x[3 * b2 + 2] : 0;
  s[S_C] = p2x + s[S_R2] - (p1x + s[S_R1]);
  s[S_C + 1] = p2y + s[S_R2 + 1] - (p1y + s[S_R1 + 1]);
  s[S_C + 2] = p2z + s[S_R2 + 2] - (p1z + s[S_R1 + 2]);
};

/** A point given in body `b`'s frame as an offset from its centre in world axes (a world point for −1). */
const anchor = (world: World, b: number, local: ReadonlyFloats, o: number): void => {
  const s = world.scratch;
  if (b >= 0) rotateBy(s, o, world.orientation, b, local, 0);
  else {
    s[o] = local[0];
    s[o + 1] = local[1];
    s[o + 2] = local[2];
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

const solveDistance = (world: World, d: Distance, h: number): void => {
  anchors(world, d.a, d.pointA, d.b, d.pointB);
  const s = world.scratch;
  const gap = hypot3(s[S_C], s[S_C + 1], s[S_C + 2]);
  if (gap < 1e-12) return;
  const k = (gap - d.length) / gap;
  s[S_C] *= k;
  s[S_C + 1] *= k;
  s[S_C + 2] *= k;
  applyPositional(world, d.a, d.b, d.compliance / (h * h));
};

const solveDrive = (world: World, drive: Drive, h: number): void => {
  const { muscle } = drive;
  if (muscle.omega <= 0) return;
  const b = drive.body;
  const s = world.scratch;
  const w2 = muscle.omega * muscle.omega * h * h;
  const mass = drive.mass ?? world.mass[b];
  const I = world.inertia;
  const inertia = drive.inertia ?? (I[3 * b] + I[3 * b + 1] + I[3 * b + 2]) / 3;
  const x = world.position;
  for (let c = 0; c < 3; c++) {
    s[S_R1 + c] = 0;
    s[S_R2 + c] = 0;
    s[S_C + c] = drive.position[c] - x[3 * b + c];
  }
  applyPositional(world, b, -1, 1 / (mass * w2));
  const q = world.orientation;
  const t = drive.orientation;
  multiply(s, S_Q1, t[0], t[1], t[2], t[3], -q[4 * b], -q[4 * b + 1], -q[4 * b + 2], q[4 * b + 3]);
  rotationVector(s, S_C, s, S_Q1);
  applyAngular(world, b, -1, 1 / (inertia * w2));
};

/** One end of body `b` (offset `end` into `world.ends`) against the ground, with static friction. */
const solveGround = (world: World, ground: ReadonlyFloats, b: number, end: number): void => {
  const s = world.scratch;
  const x = world.position;
  const ends = world.ends;
  rotateBy(s, S_R1, world.orientation, b, ends, end);
  const nx = ground[0];
  const ny = ground[1];
  const nz = ground[2];
  const height =
    nx * (x[3 * b] + s[S_R1]) +
    ny * (x[3 * b + 1] + s[S_R1 + 1]) +
    nz * (x[3 * b + 2] + s[S_R1 + 2]) +
    ground[3];
  const depth = world.radius[b] - height;
  if (depth <= 0) return;
  s[S_C] = nx * depth;
  s[S_C + 1] = ny * depth;
  s[S_C + 2] = nz * depth;
  if (world.firstPass)
    hit(
      world,
      b,
      -1,
      nx,
      ny,
      nz,
      x[3 * b] + s[S_R1],
      x[3 * b + 1] + s[S_R1 + 1],
      x[3 * b + 2] + s[S_R1 + 2],
    );
  applyPositional(world, b, -1, 0);
  const normal = s[S_L];
  // Static friction: undo the contact point's slide along the ground this
  // substep, as far as friction holds.
  const pq = world.previousOrientation;
  const px = world.previousPosition;
  rotateBy(s, S_T, pq, b, ends, end);
  const wasX = px[3 * b] + s[S_T];
  const wasY = px[3 * b + 1] + s[S_T + 1];
  const wasZ = px[3 * b + 2] + s[S_T + 2];
  rotateBy(s, S_R1, world.orientation, b, ends, end);
  slide(
    world,
    b,
    -1,
    normal,
    x[3 * b] + s[S_R1] - wasX,
    x[3 * b + 1] + s[S_R1 + 1] - wasY,
    x[3 * b + 2] + s[S_R1 + 2] - wasZ,
    nx,
    ny,
    nz,
  );
  note(world, b, -1, depth, world.radius[b], ground, S_R1, S_R1);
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
  const s = world.scratch;
  const dn = nx * dx + ny * dy + nz * dz;
  const tx = dx - nx * dn;
  const ty = dy - ny * dn;
  const tz = dz - nz * dn;
  const length = hypot3(tx, ty, tz);
  const limit = world.friction * normal;
  if (length < 1e-9 || limit <= 0) return;
  s[S_C] = -tx;
  s[S_C + 1] = -ty;
  s[S_C + 2] = -tz;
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
  const r = world.contacts;
  const o = CONTACT * world.contactCount++;
  const s = world.scratch;
  r[o] = b1;
  r[o + 1] = b2;
  r[o + 2] = depth;
  r[o + 3] = radius;
  r[o + 4] = contact[0];
  r[o + 5] = contact[1];
  r[o + 6] = contact[2];
  for (let c = 0; c < 3; c++) {
    r[o + 7 + c] = s[o1 + c];
    r[o + 10 + c] = s[o2 + c];
  }
};

/**
 * Rolling resistance: at each contact the last pass found, takes up to
 * `rollingFriction · depth / (radius · h)` off the two bodies' relative turn
 * rate about axes in the contact plane.
 */
const resistRolling = (world: World, h: number): void => {
  if (world.rollingFriction <= 0) return;
  const { contacts: r, scratch: s } = world;
  for (let o = 0; o < CONTACT * world.contactCount; o += CONTACT) {
    const b1 = r[o];
    const b2 = r[o + 1];
    const rate = rollingRate(world, o);
    if (rate < 1e-12) continue;
    s[S_N] = s[S_C] / rate;
    s[S_N + 1] = s[S_C + 1] / rate;
    s[S_N + 2] = s[S_C + 2] / rate;
    const weights = weight(world, b1, -1, S_N, S_K1) + weight(world, b2, -1, S_N, S_K2);
    if (weights <= 0) continue;
    const cut = Math.min(rate, (world.rollingFriction * r[o + 2]) / (r[o + 3] * h)) / weights;
    addTurn(world, b1, S_K1, -cut);
    addTurn(world, b2, S_K2, cut);
  }
};

/** The two bodies' relative turn rate in the plane of the contact noted at `contacts[o]`, at `S_C`; returns its size. */
const rollingRate = (world: World, o: number): number => {
  const { contacts: r, scratch: s, angularVelocity: w } = world;
  const b1 = r[o];
  const b2 = r[o + 1];
  const nx = r[o + 4];
  const ny = r[o + 5];
  const nz = r[o + 6];
  const k = b2 >= 0 ? 1 : 0;
  const j = 3 * Math.max(b2, 0);
  const dx = w[3 * b1] - k * w[j];
  const dy = w[3 * b1 + 1] - k * w[j + 1];
  const dz = w[3 * b1 + 2] - k * w[j + 2];
  const dn = nx * dx + ny * dy + nz * dz;
  s[S_C] = dx - nx * dn;
  s[S_C + 1] = dy - ny * dn;
  s[S_C + 2] = dz - nz * dn;
  return hypot3(s[S_C], s[S_C + 1], s[S_C + 2]);
};

/**
 * Müller et al.'s velocity solve, before restitution: at each contact the
 * last pass found, takes off the two bodies' relative speed along the normal,
 * which the position solve leaves behind as rebound.
 */
const solveVelocities = (world: World): void => {
  const { contacts: r, scratch: s } = world;
  for (let o = 0; o < CONTACT * world.contactCount; o += CONTACT) {
    const b1 = r[o];
    const b2 = r[o + 1];
    for (let c = 0; c < 3; c++) {
      s[S_N + c] = r[o + 4 + c];
      s[S_R1 + c] = r[o + 7 + c];
      s[S_R2 + c] = r[o + 10 + c];
    }
    relativeVelocity(world, b1, b2);
    push(world, b1, b2, -(s[S_N] * s[S_C] + s[S_N + 1] * s[S_C + 1] + s[S_N + 2] * s[S_C + 2]));
  }
};

/** The relative velocity of body `b1`'s point at lever `S_R1` and `b2`'s at `S_R2` (−1: the ground), at `S_C`. */
const relativeVelocity = (world: World, b1: number, b2: number): void => {
  const { angularVelocity: w, scratch: s, velocity: v } = world;
  s[S_C] = 0;
  s[S_C + 1] = 0;
  s[S_C + 2] = 0;
  pointVelocity(v, w, s, b1, S_R1, 1);
  if (b2 >= 0) pointVelocity(v, w, s, b2, S_R2, -1);
};

/** Adds `k` times body `b`'s velocity at lever `ro` to `S_C`. */
const pointVelocity = (
  v: Float64Array,
  w: Float64Array,
  s: Float64Array,
  b: number,
  ro: number,
  k: number,
): void => {
  const i = 3 * b;
  s[S_C] += k * (v[i] + w[i + 1] * s[ro + 2] - w[i + 2] * s[ro + 1]);
  s[S_C + 1] += k * (v[i + 1] + w[i + 2] * s[ro] - w[i] * s[ro + 2]);
  s[S_C + 2] += k * (v[i + 2] + w[i] * s[ro + 1] - w[i + 1] * s[ro]);
};

/** Changes the two bodies' relative velocity along `S_N`, at levers `S_R1` and `S_R2`, by `dv`. */
const push = (world: World, b1: number, b2: number, dv: number): void => {
  const weights = weight(world, b1, S_R1, S_N, S_K1) + weight(world, b2, S_R2, S_N, S_K2);
  if (weights <= 0) return;
  const p = dv / weights;
  kick(world, b1, S_K1, p);
  kick(world, b2, S_K2, -p);
};

/** Body `b`'s velocity plus impulse `p` along `S_N`, its turn rate plus `p` times the vector at `ko`, if it moves. */
const kick = (world: World, b: number, ko: number, p: number): void => {
  if (!isDynamic(world, b)) return;
  const { scratch: s, velocity: v } = world;
  const m = p / world.mass[b];
  v[3 * b] += s[S_N] * m;
  v[3 * b + 1] += s[S_N + 1] * m;
  v[3 * b + 2] += s[S_N + 2] * m;
  addTurn(world, b, ko, p);
};

/** Body `b`'s angular velocity plus `k` times the vector at scratch `ko`, if it moves. */
const addTurn = (world: World, b: number, ko: number, k: number): void => {
  if (!isDynamic(world, b)) return;
  const s = world.scratch;
  const w = world.angularVelocity;
  w[3 * b] += s[ko] * k;
  w[3 * b + 1] += s[ko + 1] * k;
  w[3 * b + 2] += s[ko + 2] * k;
};

/** Body `b`'s capsule in world space, into `out`. */
const worldCapsule = (world: World, b: number, out: Float64Array): void => {
  const x = world.position;
  rotateBy(out, 0, world.orientation, b, world.ends, 6 * b);
  rotateBy(out, 3, world.orientation, b, world.ends, 6 * b + 3);
  for (let c = 0; c < 3; c++) {
    out[c] += x[3 * b + c];
    out[3 + c] += x[3 * b + c];
  }
  out[6] = world.radius[b];
};

const joined = (world: World, a: number, b: number): boolean => {
  for (const j of world.joints)
    if ((j.parent === a && j.child === b) || (j.parent === b && j.child === a)) return true;
  return false;
};

/**
 * Velocity of body `b`'s material at world point `p` along `n`: `(v + ω × r) · n`
 * with `r = p − x`. Zero for a static body or none (−1).
 */
const normalSpeed = (
  world: World,
  b: number,
  nx: number,
  ny: number,
  nz: number,
  px: number,
  py: number,
  pz: number,
): number => {
  if (!isDynamic(world, b)) return 0;
  const v = world.velocity;
  const w = world.angularVelocity;
  const x = world.position;
  const rx = px - x[3 * b];
  const ry = py - x[3 * b + 1];
  const rz = pz - x[3 * b + 2];
  const wx = w[3 * b];
  const wy = w[3 * b + 1];
  const wz = w[3 * b + 2];
  return (
    (v[3 * b] + wy * rz - wz * ry) * nx +
    (v[3 * b + 1] + wz * rx - wx * rz) * ny +
    (v[3 * b + 2] + wx * ry - wy * rx) * nz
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
  const e = Math.max(restitutionOf(world, b1), restitutionOf(world, b2));
  if (e <= 0) return;
  if (world.hits.length < 9 * (world.hitCount + 1))
    world.hits = grown(world.hits, 2 * world.hits.length);
  const r = world.hits;
  const o = 9 * world.hitCount++;
  r[o] = b1;
  r[o + 1] = b2;
  r[o + 2] = nx;
  r[o + 3] = ny;
  r[o + 4] = nz;
  r[o + 5] = px;
  r[o + 6] = py;
  r[o + 7] = pz;
  r[o + 8] = closing * e;
};

const noteImpact = (world: World, b: number, speed: number): void => {
  if (b >= 0 && speed > world.impact[b]) world.impact[b] = speed;
};

const restitutionOf = (world: World, b: number): number => (b >= 0 ? world.restitution[b] : 0);

/**
 * Restitution (Müller et al. 2020, §3.6): at each contact the first pass
 * found (later passes see it already pushed apart), sets the bodies' relative normal speed to `−e` times what it was
 * before the solve. Below the speed gravity gives in two substeps it bounces
 * nothing, so resting bodies stay at rest.
 */
const restitute = (world: World, h: number): void => {
  const r = world.hits;
  const s = world.scratch;
  const g = world.gravity;
  const still = 2 * h * hypot3(g[0], g[1], g[2]);
  for (let o = 0; o < 9 * world.hitCount; o += 9) {
    const target = -r[o + 8];
    if (target <= still) continue;
    const b1 = r[o];
    const b2 = r[o + 1];
    const nx = r[o + 2];
    const ny = r[o + 3];
    const nz = r[o + 4];
    const px = r[o + 5];
    const py = r[o + 6];
    const pz = r[o + 7];
    const now =
      normalSpeed(world, b1, nx, ny, nz, px, py, pz) -
      normalSpeed(world, b2, nx, ny, nz, px, py, pz);
    const dv = target - now;
    if (dv <= 0) continue;
    s[S_N] = nx;
    s[S_N + 1] = ny;
    s[S_N + 2] = nz;
    offset(world, b1, S_R1, px, py, pz);
    offset(world, b2, S_R2, px, py, pz);
    const w = weight(world, b1, S_R1, S_N, S_K1) + weight(world, b2, S_R2, S_N, S_K2);
    if (w <= 0) continue;
    const lambda = dv / w;
    if (isDynamic(world, b1)) applyImpulse(world, b1, S_K1, lambda);
    if (isDynamic(world, b2)) applyImpulse(world, b2, S_K2, -lambda);
  }
};

/** Point `p`'s offset from body `b`'s centre of mass, at scratch offset `ro` (nothing for no body). */
const offset = (world: World, b: number, ro: number, px: number, py: number, pz: number): void => {
  if (b < 0) return;
  const s = world.scratch;
  const x = world.position;
  s[ro] = px - x[3 * b];
  s[ro + 1] = py - x[3 * b + 1];
  s[ro + 2] = pz - x[3 * b + 2];
};

/** Body `b`'s velocities after impulse `lambda` along `S_N`, its turn per unit impulse at `ko`. */
const applyImpulse = (world: World, b: number, ko: number, lambda: number): void => {
  const s = world.scratch;
  const m = lambda / world.mass[b];
  for (let c = 0; c < 3; c++) {
    world.velocity[3 * b + c] += s[S_N + c] * m;
    world.angularVelocity[3 * b + c] += s[ko + c] * lambda;
  }
};

/** Pushes overlapping bodies apart, found by sweep-and-prune over their capsules' bounds. */
const solveContacts = (world: World): void => {
  updateBounds(world);
  const pairs = Broadphase.sweepAndPrune(world.pairs, world.sweep, world.bounds, world.count);
  // Alternate the order from pass to pass (symmetric Gauss–Seidel), so the
  // bias one order gives a resting stack cancels rather than accumulates.
  const reverse = (world.pass++ & 1) === 1;
  for (let n = 0; n < pairs.count; n++) {
    const i = reverse ? pairs.count - 1 - n : n;
    solvePair(world, pairs.first[i], pairs.second[i], reverse);
  }
};

/** Each body's capsule's bounds, for the broad phase. */
const updateBounds = (world: World): void => {
  const { bounds, capsuleA } = world;
  for (let b = 0; b < world.count; b++) {
    worldCapsule(world, b, capsuleA);
    bounds.min.x[b] = Math.min(capsuleA[0], capsuleA[3]) - capsuleA[6];
    bounds.min.y[b] = Math.min(capsuleA[1], capsuleA[4]) - capsuleA[6];
    bounds.min.z[b] = Math.min(capsuleA[2], capsuleA[5]) - capsuleA[6];
    bounds.max.x[b] = Math.max(capsuleA[0], capsuleA[3]) + capsuleA[6];
    bounds.max.y[b] = Math.max(capsuleA[1], capsuleA[4]) + capsuleA[6];
    bounds.max.z[b] = Math.max(capsuleA[2], capsuleA[5]) + capsuleA[6];
  }
};

/** Bodies `a` and `b`, whose bounds overlap, pushed apart at one or two contacts. */
const solvePair = (world: World, a: number, b: number, reverse: boolean): void => {
  if (!isDynamic(world, a) && !isDynamic(world, b)) return;
  if (joined(world, a, b)) return;
  const { capsuleA, capsuleB, contact, contact2 } = world;
  worldCapsule(world, a, capsuleA);
  worldCapsule(world, b, capsuleB);
  const count = Narrowphase.capsuleCapsuleManifold(contact, contact2, capsuleA, capsuleB);
  const radius = Math.min(capsuleA[6], capsuleB[6]);
  if (count === 1) solveContact(world, a, b, contact, radius);
  else if (count === 2) {
    solveContact(world, a, b, reverse ? contact2 : contact, radius);
    solveContact(world, a, b, reverse ? contact : contact2, radius);
  }
};

/** One contact between bodies `a` and `b`: pushed apart, then held by static and rolling friction. */
const solveContact = (
  world: World,
  a: number,
  b: number,
  contact: Float64Array,
  radius: number,
): void => {
  const depth = contact[3];
  if (depth <= 0) return;
  const s = world.scratch;
  const x = world.position;
  for (let c = 0; c < 3; c++) {
    s[S_C + c] = contact[c] * depth;
    s[S_R1 + c] = contact[4 + c] - x[3 * a + c];
    s[S_R2 + c] = contact[4 + c] - x[3 * b + c];
  }
  if (world.firstPass)
    hit(world, a, b, contact[0], contact[1], contact[2], contact[4], contact[5], contact[6]);
  applyPositional(world, a, b, 0);
  holdPair(world, a, b, contact, s[S_L]);
  note(world, a, b, depth, radius, contact, S_A + 3, S_B + 3);
};

/**
 * Static friction between bodies `a` and `b` at `contact`: undoes their
 * relative slide this substep, with λ at most `friction` times the normal
 * correction's λ, `normal` (Coulomb's law). Along each body's
 * length the slide and the lever are taken on its axis, and only across it at
 * the contact surface: a log rocking on its two end contacts then doesn't read
 * as slip, which friction would turn into a walk along its length.
 */
const holdPair = (
  world: World,
  a: number,
  b: number,
  contact: Float64Array,
  normal: number,
): void => {
  axisSlide(world, a, world.capsuleA, contact, S_A);
  axisSlide(world, b, world.capsuleB, contact, S_B);
  const s = world.scratch;
  const nx = contact[0];
  const ny = contact[1];
  const nz = contact[2];
  let tx = s[S_A + 6] - s[S_B + 6];
  let ty = s[S_A + 7] - s[S_B + 7];
  let tz = s[S_A + 8] - s[S_B + 8];
  const dn = nx * tx + ny * ty + nz * tz;
  tx -= nx * dn;
  ty -= ny * dn;
  tz -= nz * dn;
  const length = length3(tx, ty, tz);
  if (length < 1e-9) return;
  s[S_N] = tx / length;
  s[S_N + 1] = ty / length;
  s[S_N + 2] = tz / length;
  const weights =
    axisWeight(world, a, S_A, contact, S_K1) + axisWeight(world, b, S_B, contact, S_K2);
  if (weights <= 0) return;
  const lambda = Math.min(length / weights, world.friction * normal);
  shove(world, a, S_K1, -lambda);
  shove(world, b, S_K2, lambda);
};

/**
 * Body `i`'s part of a contact for `holdPair`, at scratch offset `o`: its
 * axis, the lever to its axis point under `contact`, how far its material
 * there slid this substep (on the axis along its length, at the surface
 * across it), and the contact's height above the axis.
 */
const axisSlide = (
  world: World,
  i: number,
  capsule: Float64Array,
  contact: Float64Array,
  o: number,
): void => {
  const s = world.scratch;
  const x = world.position;
  const lx = capsule[3] - capsule[0];
  const ly = capsule[4] - capsule[1];
  const lz = capsule[5] - capsule[2];
  const length = length3(lx, ly, lz);
  const k = length > 0 ? 1 / length : 0;
  s[o] = lx * k;
  s[o + 1] = ly * k;
  s[o + 2] = lz * k;
  const px = contact[4];
  const py = contact[5];
  const pz = contact[6];
  const height =
    (px - x[3 * i]) * contact[0] +
    (py - x[3 * i + 1]) * contact[1] +
    (pz - x[3 * i + 2]) * contact[2];
  s[o + 9] = height;
  const rx = px - height * contact[0] - x[3 * i];
  const ry = py - height * contact[1] - x[3 * i + 1];
  const rz = pz - height * contact[2] - x[3 * i + 2];
  s[o + 3] = rx;
  s[o + 4] = ry;
  s[o + 5] = rz;
  // The turn from the body's pose now back to its pose at the substep's start.
  const q = world.orientation;
  const pq = world.previousOrientation;
  multiply(
    s,
    S_Q1,
    pq[4 * i],
    pq[4 * i + 1],
    pq[4 * i + 2],
    pq[4 * i + 3],
    -q[4 * i],
    -q[4 * i + 1],
    -q[4 * i + 2],
    q[4 * i + 3],
  );
  const dx = s[S_Q1];
  const dy = s[S_Q1 + 1];
  const dz = s[S_Q1 + 2];
  const dw = s[S_Q1 + 3];
  // The axis point's slide, plus the surface's extra slide across the axis.
  const pp = world.previousPosition;
  rotate(s, S_Q3, dx, dy, dz, dw, rx, ry, rz);
  const mx = rx + x[3 * i] - pp[3 * i] - s[S_Q3];
  const my = ry + x[3 * i + 1] - pp[3 * i + 1] - s[S_Q3 + 1];
  const mz = rz + x[3 * i + 2] - pp[3 * i + 2] - s[S_Q3 + 2];
  rotate(s, S_Q3, dx, dy, dz, dw, contact[0], contact[1], contact[2]);
  let ex = height * (contact[0] - s[S_Q3]);
  let ey = height * (contact[1] - s[S_Q3 + 1]);
  let ez = height * (contact[2] - s[S_Q3 + 2]);
  const along = ex * s[o] + ey * s[o + 1] + ez * s[o + 2];
  ex -= along * s[o];
  ey -= along * s[o + 1];
  ez -= along * s[o + 2];
  s[o + 6] = mx + ex;
  s[o + 7] = my + ey;
  s[o + 8] = mz + ez;
};

/**
 * Body `i`'s generalised inverse mass for a push along `S_N` at the lever
 * `axisSlide` left at `o`: the push turns it about the axis point, plus, across
 * its length only, about the contact surface. Leaves I⁻¹τ at `ko`.
 */
const axisWeight = (
  world: World,
  i: number,
  o: number,
  contact: Float64Array,
  ko: number,
): number => {
  if (!isDynamic(world, i)) return 0;
  const s = world.scratch;
  const tx = s[S_N];
  const ty = s[S_N + 1];
  const tz = s[S_N + 2];
  const along = tx * s[o] + ty * s[o + 1] + tz * s[o + 2];
  const h = s[o + 9];
  const cx = (tx - along * s[o]) * h;
  const cy = (ty - along * s[o + 1]) * h;
  const cz = (tz - along * s[o + 2]) * h;
  const nx = contact[0];
  const ny = contact[1];
  const nz = contact[2];
  // τ = lever × t + n × (the across part of t) · height
  s[S_W] = s[o + 4] * tz - s[o + 5] * ty + ny * cz - nz * cy;
  s[S_W + 1] = s[o + 5] * tx - s[o + 3] * tz + nz * cx - nx * cz;
  s[S_W + 2] = s[o + 3] * ty - s[o + 4] * tx + nx * cy - ny * cx;
  inverseInertia(world, i, s, ko, s, S_W);
  return 1 / world.mass[i] + s[S_W] * s[ko] + s[S_W + 1] * s[ko + 1] + s[S_W + 2] * s[ko + 2];
};

/** Moves body `i` by `lambda` along `S_N` and turns it by `lambda` times the I⁻¹τ at `ko`. */
const shove = (world: World, i: number, ko: number, lambda: number): void => {
  if (!isDynamic(world, i)) return;
  const s = world.scratch;
  const x = world.position;
  const m = lambda / world.mass[i];
  x[3 * i] += s[S_N] * m;
  x[3 * i + 1] += s[S_N + 1] * m;
  x[3 * i + 2] += s[S_N + 2] * m;
  spin(world.orientation, 4 * i, s[ko] * lambda, s[ko + 1] * lambda, s[ko + 2] * lambda);
};

/** Muscles also damp: the relative turn rate between parent and child bleeds away. */
const dampJoint = (world: World, joint: Joint, h: number): void => {
  const { muscle } = joint;
  if (muscle.omega <= 0 || muscle.zeta <= 0) return;
  const { child: c, parent: p } = joint;
  const s = world.scratch;
  const w = world.angularVelocity;
  s[S_C] = w[3 * c] - w[3 * p];
  s[S_C + 1] = w[3 * c + 1] - w[3 * p + 1];
  s[S_C + 2] = w[3 * c + 2] - w[3 * p + 2];
  const n = hypot3(s[S_C], s[S_C + 1], s[S_C + 2]);
  if (n < 1e-9) return;
  const k = 1 / n;
  s[S_N] = s[S_C] * k;
  s[S_N + 1] = s[S_C + 1] * k;
  s[S_N + 2] = s[S_C + 2] * k;
  const weights = weight(world, p, -1, S_N, S_U) + weight(world, c, -1, S_N, S_U);
  // Damping torque 2ζω·load, taken implicitly over the substep.
  const load = muscle.load ?? 1 / weights;
  const ch = 2 * muscle.zeta * muscle.omega * load * h;
  const impulse = (n * ch) / (1 + weights * ch);
  s[S_P] = s[S_N] * impulse;
  s[S_P + 1] = s[S_N + 1] * impulse;
  s[S_P + 2] = s[S_N + 2] * impulse;
  if (isDynamic(world, p)) {
    inverseInertia(world, p, s, S_T, s, S_P);
    w[3 * p] += s[S_T];
    w[3 * p + 1] += s[S_T + 1];
    w[3 * p + 2] += s[S_T + 2];
  }
  if (isDynamic(world, c)) {
    inverseInertia(world, c, s, S_T, s, S_P);
    w[3 * c] -= s[S_T];
    w[3 * c + 1] -= s[S_T + 1];
    w[3 * c + 2] -= s[S_T + 2];
  }
};

const dampDrive = (world: World, drive: Drive, h: number): void => {
  const { muscle } = drive;
  if (muscle.omega <= 0 || muscle.zeta <= 0) return;
  const b = drive.body;
  const c = 2 * muscle.zeta * muscle.omega * h;
  const mass = drive.mass ?? world.mass[b];
  const linear = (c * mass) / world.mass[b];
  const I = world.inertia;
  const own = (I[3 * b] + I[3 * b + 1] + I[3 * b + 2]) / 3;
  const angular = (c * (drive.inertia ?? own)) / own;
  const kv = 1 / (1 + linear);
  const kw = 1 / (1 + angular);
  for (let i = 0; i < 3; i++) {
    world.velocity[3 * b + i] *= kv;
    world.angularVelocity[3 * b + i] *= kw;
  }
};

const integrate = (world: World, h: number): void => {
  const { angularVelocity: w, gravity: g, orientation: q, position: x, velocity: v } = world;
  for (let b = 0; b < world.count; b++) {
    if (!isDynamic(world, b)) continue;
    for (let c = 0; c < 3; c++) {
      world.previousPosition[3 * b + c] = x[3 * b + c];
      v[3 * b + c] = v[3 * b + c] + g[c] * h;
      x[3 * b + c] = x[3 * b + c] + v[3 * b + c] * h;
    }
    for (let c = 0; c < 4; c++) world.previousOrientation[4 * b + c] = q[4 * b + c];
    spin(q, 4 * b, w[3 * b] * h, w[3 * b + 1] * h, w[3 * b + 2] * h);
  }
};

/** Velocities from how far each body moved this substep. */
const updateVelocities = (world: World, h: number): void => {
  const {
    angularVelocity: w,
    orientation: q,
    position: x,
    previousOrientation: pq,
    scratch: s,
  } = world;
  const k = 1 / h;
  for (let b = 0; b < world.count; b++) {
    if (!isDynamic(world, b)) continue;
    for (let c = 0; c < 3; c++)
      world.velocity[3 * b + c] = (x[3 * b + c] - world.previousPosition[3 * b + c]) * k;
    const o = 4 * b;
    multiply(
      s,
      S_Q1,
      q[o],
      q[o + 1],
      q[o + 2],
      q[o + 3],
      -pq[o],
      -pq[o + 1],
      -pq[o + 2],
      pq[o + 3],
    );
    rotationVector(s, S_T, s, S_Q1);
    w[3 * b] = s[S_T] * k;
    w[3 * b + 1] = s[S_T + 1] * k;
    w[3 * b + 2] = s[S_T + 2] * k;
  }
};

/** Both ends of every dynamic body against the ground. */
const solveGrounds = (world: World, ground: ReadonlyFloats): void => {
  for (let b = 0; b < world.count; b++) {
    if (!isDynamic(world, b)) continue;
    solveGround(world, ground, b, 6 * b);
    solveGround(world, ground, b, 6 * b + 3);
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
  const h = dt / substeps;
  for (let n = 0; n < substeps; n++) substep(world, h);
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

/** A blow: impulse `impulse` (N s) at world point `at` on body `b`. */
export const strike = (
  world: World,
  b: number,
  at: ReadonlyFloats,
  impulse: ReadonlyFloats,
): void => {
  const s = world.scratch;
  const x = world.position;
  const m = 1 / world.mass[b];
  for (let c = 0; c < 3; c++) {
    world.velocity[3 * b + c] += impulse[c] * m;
    s[S_R1 + c] = at[c] - x[3 * b + c];
    s[S_P + c] = impulse[c];
  }
  crossInto(s, S_R1, S_P);
  inverseInertia(world, b, s, S_T, s, S_W);
  for (let c = 0; c < 3; c++) world.angularVelocity[3 * b + c] += s[S_T + c];
};

/** A point given in body `b`'s own frame, in world space. */
export const pointOn = (out: Floats, world: World, b: number, local: ReadonlyFloats): Floats => {
  rotateBy(out, 0, world.orientation, b, local, 0);
  out[0] += world.position[3 * b];
  out[1] += world.position[3 * b + 1];
  out[2] += world.position[3 * b + 2];
  return out;
};

/** The child's rotation relative to its parent now, `[x, y, z, w]`: what its muscle aims to make `target`. */
export const jointRotation = (out: Floats, world: World, joint: Joint): Floats => {
  relative(world, joint.parent, joint.child);
  for (let c = 0; c < 4; c++) out[c] = world.scratch[S_Q2 + c];
  return out;
};

/** The rotation vector (axis × angle) of unit quaternion `q`, the short way round. */
export const toRotationVector = (out: Floats, q: ReadonlyFloats): Floats => {
  rotationVector(out, 0, q, 0);
  return out;
};

const GROUND: ReadonlyFloats = [0, 1, 0, 0];

/** The lowest point of any body's surface above the ground plane (`y = 0` if there is none; negative is sunk in). */
export const lowestClearance = (world: World): number => {
  const ground = Option.getOrElse(world.ground, () => GROUND);
  let low = Infinity;
  for (let b = 0; b < world.count; b++) {
    worldCapsule(world, b, world.capsuleA);
    const c = world.capsuleA;
    for (let o = 0; o <= 3; o += 3)
      low = Math.min(
        low,
        ground[0] * c[o] + ground[1] * c[o + 1] + ground[2] * c[o + 2] + ground[3] - c[6],
      );
  }
  return low;
};

/** Total kinetic energy, ½mv² + ½ωᵀIω, of the dynamic bodies, in joules. */
export const kineticEnergy = (world: World): number => {
  const s = world.scratch;
  let energy = 0;
  for (let b = 0; b < world.count; b++) {
    if (!isDynamic(world, b)) continue;
    const v = world.velocity;
    energy += 0.5 * world.mass[b] * (v[3 * b] ** 2 + v[3 * b + 1] ** 2 + v[3 * b + 2] ** 2);
    const q = world.orientation;
    const w = world.angularVelocity;
    rotate(
      s,
      S_T,
      -q[4 * b],
      -q[4 * b + 1],
      -q[4 * b + 2],
      q[4 * b + 3],
      w[3 * b],
      w[3 * b + 1],
      w[3 * b + 2],
    );
    const I = world.inertia;
    energy +=
      0.5 *
      (I[3 * b] * s[S_T] ** 2 + I[3 * b + 1] * s[S_T + 1] ** 2 + I[3 * b + 2] * s[S_T + 2] ** 2);
  }
  return energy;
};

/** Total potential energy of the dynamic bodies in the world's gravity, in joules (zero at the origin). */
export const potentialEnergy = (world: World): number => {
  const g = world.gravity;
  const x = world.position;
  let energy = 0;
  for (let b = 0; b < world.count; b++)
    if (isDynamic(world, b))
      energy -= world.mass[b] * (g[0] * x[3 * b] + g[1] * x[3 * b + 1] + g[2] * x[3 * b + 2]);
  return energy;
};
