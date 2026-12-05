// slop-cricket's ragdoll solver (packages/engine/src/physics/Ragdoll.ts), copied verbatim
// apart from its imports, which helpers it exports, and three query helpers left out, as the reference `Xpbd` must reproduce.
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}
export interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}

// ------------------------------------------------------------ maths

const v3 = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const add = (a: Vec3, b: Vec3): Vec3 => v3(a.x + b.x, a.y + b.y, a.z + b.z);
const sub = (a: Vec3, b: Vec3): Vec3 => v3(a.x - b.x, a.y - b.y, a.z - b.z);
const scale = (a: Vec3, k: number): Vec3 => v3(a.x * k, a.y * k, a.z * k);
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: Vec3, b: Vec3): Vec3 =>
  v3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
const len = (a: Vec3) => Math.hypot(a.x, a.y, a.z);

const IDENTITY_QUAT: Quat = { x: 0, y: 0, z: 0, w: 1 };

const quatMultiply = (a: Quat, b: Quat): Quat => ({
  w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
  y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
  z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
});
const quatConjugate = (q: Quat): Quat => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w });
const normalizeQuat = (q: Quat): Quat => {
  const l = Math.hypot(q.x, q.y, q.z, q.w) || 1;
  return { x: q.x / l, y: q.y / l, z: q.z / l, w: q.w / l };
};
/** `v` rotated by unit `q`. */
const rotate = (q: Quat, v: Vec3): Vec3 => {
  const u = v3(q.x, q.y, q.z);
  const t = scale(cross(u, v), 2);
  return add(add(v, scale(t, q.w)), cross(u, t));
};
const unrotate = (q: Quat, v: Vec3) => rotate(quatConjugate(q), v);
/** The rotation vector (axis × angle) of unit `q`, the short way round. */
const rotationVector = (q: Quat): Vec3 => {
  const s = q.w < 0 ? -1 : 1;
  const sin = Math.hypot(q.x, q.y, q.z);
  if (sin < 1e-9) return v3(2 * s * q.x, 2 * s * q.y, 2 * s * q.z);
  const angle = 2 * Math.atan2(sin, Math.abs(q.w));
  return scale(v3(s * q.x, s * q.y, s * q.z), angle / sin);
};
/** Unit `q` turned by the small world rotation vector `r` (q ← q + ½ r q). */
const spin = (q: Quat, r: Vec3): Quat =>
  normalizeQuat({
    x: q.x + 0.5 * (r.x * q.w + r.y * q.z - r.z * q.y),
    y: q.y + 0.5 * (-r.x * q.z + r.y * q.w + r.z * q.x),
    z: q.z + 0.5 * (r.x * q.y - r.y * q.x + r.z * q.w),
    w: q.w + 0.5 * (-r.x * q.x - r.y * q.y - r.z * q.z),
  });

// ------------------------------------------------------------ the model

export interface CapsuleBody {
  /** Mass, kg. */
  readonly mass: number;
  /** Principal moments of inertia about the centre of mass, in the body's own axes. */
  readonly inertia: Vec3;
  /** The capsule's two end centres, in the body's own frame (about its centre of mass). */
  readonly a: Vec3;
  readonly b: Vec3;
  readonly radius: number;
  position: Vec3;
  orientation: Quat;
  velocity: Vec3;
  angularVelocity: Vec3;
  /** Where it was at the start of the substep. */
  previous: { position: Vec3; orientation: Quat };
}

export interface Muscle {
  /** Natural frequency of the drive, rad/s; 0 is limp. */
  omega: number;
  /** Damping ratio. */
  zeta: number;
  /**
   * The moment of inertia the muscle moves (kg m²): everything beyond the
   * joint, about the joint. A shoulder carries the whole arm, so it must be
   * as stiff as that load needs; left out, the drive works on the two
   * bodies alone.
   */
  load?: number;
}

export interface Joint {
  readonly parent: number;
  readonly child: number;
  /** The joint centre in each body's own frame. */
  readonly inParent: Vec3;
  readonly inChild: Vec3;
  /**
   * A hinge turns only about this axis (in the parent's frame, equal to the
   * child's at rest), between `min` and `max` radians. Left out, it is a
   * ball joint that turns at most `cone` radians from rest.
   */
  readonly hinge?: { readonly axis: Vec3; readonly min: number; readonly max: number };
  readonly cone?: number;
  /** Where the muscle pulls the child, relative to its parent. */
  target: Quat;
  muscle: Muscle;
}

export interface Ragdoll {
  readonly bodies: Array<CapsuleBody>;
  readonly joints: Array<Joint>;
  /** The body the support drive holds (the pelvis). */
  readonly root: number;
  /**
   * The hand of god: where the root should be and how firmly it's held there
   * (0 lets go). Real balance is the next step; until then this keeps a
   * standing figure up.
   */
  support: {
    position: Vec3;
    orientation: Quat;
    muscle: Muscle;
    /** The load it holds up: the whole body's mass (kg) and inertia about the root (kg m²). */
    mass?: number;
    inertia?: number;
  };
  gravity: number;
  /** Friction against the ground, static and sliding. */
  friction: number;
}

export const capsuleBody = (opts: {
  mass: number;
  a: Vec3;
  b: Vec3;
  radius: number;
  position: Vec3;
  orientation?: Quat;
}): CapsuleBody => {
  // A solid cylinder along a → b (the caps' share is small at these proportions).
  const axis = sub(opts.b, opts.a);
  const l = len(axis) + opts.radius;
  const r = opts.radius;
  const along = 0.5 * opts.mass * r * r;
  const across = (opts.mass * (3 * r * r + l * l)) / 12;
  // Principal axes: ours are x, y, z; a bone's axis is near one of them at rest.
  const u = len(axis) > 1e-6 ? scale(axis, 1 / len(axis)) : v3(0, 1, 0);
  const inertia = v3(
    across + (along - across) * u.x * u.x,
    across + (along - across) * u.y * u.y,
    across + (along - across) * u.z * u.z,
  );
  const orientation = opts.orientation ?? IDENTITY_QUAT;
  return {
    mass: opts.mass,
    inertia,
    a: opts.a,
    b: opts.b,
    radius: r,
    position: opts.position,
    orientation,
    velocity: v3(0, 0, 0),
    angularVelocity: v3(0, 0, 0),
    previous: { position: opts.position, orientation },
  };
};

/** Inverse inertia applied to a world vector. */
const invInertia = (b: CapsuleBody, w: Vec3): Vec3 => {
  const l = unrotate(b.orientation, w);
  return rotate(b.orientation, v3(l.x / b.inertia.x, l.y / b.inertia.y, l.z / b.inertia.z));
};

/** Generalised inverse mass for a push along unit `n` at world offset `r` (or a pure turn when `r` is null). */
const weight = (b: CapsuleBody | null, r: Vec3 | null, n: Vec3) => {
  if (!b) return 0;
  if (!r) return dot(n, invInertia(b, n));
  const rn = cross(r, n);
  return 1 / b.mass + dot(rn, invInertia(b, rn));
};

/** Moves the two bodies' points apart by `corr` (body 1's point moves along it, body 2's against). */
const applyPositional = (
  b1: CapsuleBody | null,
  r1: Vec3,
  b2: CapsuleBody | null,
  r2: Vec3,
  corr: Vec3,
  compliance = 0,
) => {
  const c = len(corr);
  if (c < 1e-9) return;
  const n = scale(corr, 1 / c);
  const w = weight(b1, r1, n) + weight(b2, r2, n);
  if (w <= 0) return;
  const p = scale(n, c / (w + compliance));
  if (b1) {
    b1.position = add(b1.position, scale(p, 1 / b1.mass));
    b1.orientation = spin(b1.orientation, invInertia(b1, cross(r1, p)));
  }
  if (b2) {
    b2.position = sub(b2.position, scale(p, 1 / b2.mass));
    b2.orientation = spin(b2.orientation, scale(invInertia(b2, cross(r2, p)), -1));
  }
};

/**
 * Turns body 1 by `corr` and body 2 the other way, shared by their inertia.
 * `compliance` (XPBD's α / h²) makes it a spring rather than a hard limit.
 */
const applyAngular = (
  b1: CapsuleBody | null,
  b2: CapsuleBody | null,
  corr: Vec3,
  compliance = 0,
) => {
  const c = len(corr);
  if (c < 1e-9) return;
  const n = scale(corr, 1 / c);
  const w = weight(b1, null, n) + weight(b2, null, n);
  if (w <= 0) return;
  const p = scale(n, c / (w + compliance));
  if (b1) b1.orientation = spin(b1.orientation, invInertia(b1, p));
  if (b2) b2.orientation = spin(b2.orientation, scale(invInertia(b2, p), -1));
};

/** How far a drive closes its error in one substep `h`: a spring of natural frequency ω, implicitly. */
const driveFraction = (omega: number, h: number) => {
  const k = omega * omega * h * h;
  return k / (1 + k);
};

/**
 * A muscle's compliance over one substep (α / h², the inverse of k h²): with
 * a load, k = load · ω²; without, it is chosen so the drive closes the
 * fraction a spring of ω would on the two bodies alone.
 */
const muscleCompliance = (m: Muscle, h: number, w: number) =>
  m.load !== undefined
    ? 1 / (m.load * m.omega * m.omega * h * h)
    : (w * (1 - driveFraction(m.omega, h))) / driveFraction(m.omega, h);

// ------------------------------------------------------------ the step

/** One substep's worth of joint constraints, limits and muscles. */
const solveJoint = (rd: Ragdoll, j: Joint, h: number) => {
  const p = rd.bodies[j.parent]!;
  const c = rd.bodies[j.child]!;
  // The muscle: turn the child towards parent · target.
  if (j.muscle.omega > 0) {
    const want = quatMultiply(p.orientation, j.target);
    const err = rotationVector(quatMultiply(want, quatConjugate(c.orientation)));
    const e = len(err);
    if (e > 1e-9) {
      const n = scale(err, 1 / e);
      const w = weight(p, null, n) + weight(c, null, n);
      applyAngular(p, c, scale(err, -1), muscleCompliance(j.muscle, h, w));
    }
  }
  // Limits.
  if (j.hinge) {
    const a1 = rotate(p.orientation, j.hinge.axis);
    const a2 = rotate(c.orientation, j.hinge.axis);
    applyAngular(p, c, cross(a1, a2));
    // The angle about the hinge, from rest.
    const r = rotationVector(quatMultiply(quatConjugate(p.orientation), c.orientation));
    const angle = dot(r, j.hinge.axis);
    const clamped = Math.min(j.hinge.max, Math.max(j.hinge.min, angle));
    if (clamped !== angle)
      applyAngular(p, c, scale(rotate(p.orientation, j.hinge.axis), angle - clamped));
  } else if (j.cone !== undefined) {
    const r = rotationVector(quatMultiply(quatConjugate(p.orientation), c.orientation));
    const angle = len(r);
    if (angle > j.cone)
      applyAngular(p, c, scale(rotate(p.orientation, r), (angle - j.cone) / angle));
  }
  // The joint centre: the two bodies' anchors meet.
  const r1 = rotate(p.orientation, j.inParent);
  const r2 = rotate(c.orientation, j.inChild);
  const gap = sub(add(c.position, r2), add(p.position, r1));
  applyPositional(p, r1, c, r2, gap);
};

/** A capsule end against the ground: pushed out, and held by friction against sliding. */
const solveGround = (rd: Ragdoll, b: CapsuleBody, end: Vec3) => {
  const r = rotate(b.orientation, end);
  const at = add(b.position, r);
  const depth = b.radius - at.y;
  if (depth <= 0) return;
  applyPositional(b, r, null, v3(0, 0, 0), v3(0, depth, 0));
  // Static friction: undo the sideways slide of the contact point this substep, as far as it holds.
  const was = add(b.previous.position, rotate(b.previous.orientation, end));
  const r2 = rotate(b.orientation, end);
  const now = add(b.position, r2);
  const slide = v3(now.x - was.x, 0, now.z - was.z);
  const s = len(slide);
  if (s < 1e-9) return;
  const k = Math.min(1, (rd.friction * depth) / s);
  applyPositional(b, r2, null, v3(0, 0, 0), scale(slide, -k));
};

/** Muscles also damp: the relative turn rate between parent and child bleeds away. */
const dampJoint = (rd: Ragdoll, j: Joint, h: number) => {
  if (j.muscle.omega <= 0 || j.muscle.zeta <= 0) return;
  const p = rd.bodies[j.parent]!;
  const c = rd.bodies[j.child]!;
  const rel = sub(c.angularVelocity, p.angularVelocity);
  const n = len(rel);
  if (n < 1e-9) return;
  const u = scale(rel, 1 / n);
  const w = weight(p, null, u) + weight(c, null, u);
  // Damping torque 2ζω·load, taken implicitly over the substep.
  const load = j.muscle.load ?? 1 / w;
  const ch = 2 * j.muscle.zeta * j.muscle.omega * load * h;
  const impulse = scale(u, (n * ch) / (1 + w * ch));
  p.angularVelocity = add(p.angularVelocity, invInertia(p, impulse));
  c.angularVelocity = sub(c.angularVelocity, invInertia(c, impulse));
};

/** Advances the ragdoll `dt` seconds in `substeps` substeps. */
export const stepRagdoll = (rd: Ragdoll, dt: number, substeps = 20) => {
  if (dt <= 0) return;
  const h = dt / substeps;
  for (let s = 0; s < substeps; s++) {
    for (const b of rd.bodies) {
      b.previous = { position: b.position, orientation: b.orientation };
      b.velocity = v3(b.velocity.x, b.velocity.y - rd.gravity * h, b.velocity.z);
      b.position = add(b.position, scale(b.velocity, h));
      b.orientation = spin(b.orientation, scale(b.angularVelocity, h));
    }
    for (const j of rd.joints) solveJoint(rd, j, h);
    // The support: the root pulled towards where the animation has it.
    const sup = rd.support;
    if (sup.muscle.omega > 0) {
      const root = rd.bodies[rd.root]!;
      const w2 = sup.muscle.omega * sup.muscle.omega * h * h;
      // Held as if it carried the whole body's mass and inertia.
      const mass = sup.mass ?? root.mass;
      const inertia = sup.inertia ?? (root.inertia.x + root.inertia.y + root.inertia.z) / 3;
      applyPositional(
        root,
        v3(0, 0, 0),
        null,
        v3(0, 0, 0),
        sub(sup.position, root.position),
        1 / (mass * w2),
      );
      const err = rotationVector(quatMultiply(sup.orientation, quatConjugate(root.orientation)));
      applyAngular(root, null, err, 1 / (inertia * w2));
    }
    for (const b of rd.bodies) {
      solveGround(rd, b, b.a);
      solveGround(rd, b, b.b);
    }
    for (const b of rd.bodies) {
      b.velocity = scale(sub(b.position, b.previous.position), 1 / h);
      const dq = quatMultiply(b.orientation, quatConjugate(b.previous.orientation));
      b.angularVelocity = scale(rotationVector(dq), 1 / h);
    }
    for (const j of rd.joints) dampJoint(rd, j, h);
    if (sup.muscle.omega > 0 && sup.muscle.zeta > 0) {
      const root = rd.bodies[rd.root]!;
      const c = 2 * sup.muscle.zeta * sup.muscle.omega * h;
      const mass = sup.mass ?? root.mass;
      const linear = (c * mass) / root.mass;
      root.velocity = scale(root.velocity, 1 / (1 + linear));
      const iRoot = (root.inertia.x + root.inertia.y + root.inertia.z) / 3;
      const angular = (c * (sup.inertia ?? iRoot)) / iRoot;
      root.angularVelocity = scale(root.angularVelocity, 1 / (1 + angular));
    }
  }
};

/** A blow: impulse `j` (N s) at world point `at` on body `i`. */
export const strike = (rd: Ragdoll, i: number, at: Vec3, j: Vec3) => {
  const b = rd.bodies[i]!;
  b.velocity = add(b.velocity, scale(j, 1 / b.mass));
  b.angularVelocity = add(b.angularVelocity, invInertia(b, cross(sub(at, b.position), j)));
};
