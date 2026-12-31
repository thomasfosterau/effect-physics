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

const v3 = (xCoord: number, yCoord: number, zCoord: number): Vec3 => ({
  x: xCoord,
  y: yCoord,
  z: zCoord,
});
const add = (left: Vec3, right: Vec3): Vec3 =>
  v3(left.x + right.x, left.y + right.y, left.z + right.z);
const sub = (left: Vec3, right: Vec3): Vec3 =>
  v3(left.x - right.x, left.y - right.y, left.z - right.z);
const scale = (vec3: Vec3, position: number): Vec3 =>
  v3(vec3.x * position, vec3.y * position, vec3.z * position);
const dot = (left: Vec3, right: Vec3) => left.x * right.x + left.y * right.y + left.z * right.z;
const cross = (left: Vec3, right: Vec3): Vec3 =>
  v3(
    left.y * right.z - left.z * right.y,
    left.z * right.x - left.x * right.z,
    left.x * right.y - left.y * right.x,
  );
const len = (vec3: Vec3) => Math.hypot(vec3.x, vec3.y, vec3.z);

const IDENTITY_QUAT: Quat = { x: 0, y: 0, z: 0, w: 1 };

const quatMultiply = (left: Quat, right: Quat): Quat => ({
  w: left.w * right.w - left.x * right.x - left.y * right.y - left.z * right.z,
  x: left.w * right.x + left.x * right.w + left.y * right.z - left.z * right.y,
  y: left.w * right.y - left.x * right.z + left.y * right.w + left.z * right.x,
  z: left.w * right.z + left.x * right.y - left.y * right.x + left.z * right.w,
});
const quatConjugate = (quat: Quat): Quat => ({ x: -quat.x, y: -quat.y, z: -quat.z, w: quat.w });
const normalizeQuat = (quat: Quat): Quat => {
  const hypotenuse = Math.hypot(quat.x, quat.y, quat.z, quat.w) || 1;
  return {
    x: quat.x / hypotenuse,
    y: quat.y / hypotenuse,
    z: quat.z / hypotenuse,
    w: quat.w / hypotenuse,
  };
};
/** `v` rotated by unit `q`. */
const rotate = (quat: Quat, vec3: Vec3): Vec3 => {
  const firstVec3 = v3(quat.x, quat.y, quat.z);
  const secondVec3 = scale(cross(firstVec3, vec3), 2);
  return add(add(vec3, scale(secondVec3, quat.w)), cross(firstVec3, secondVec3));
};
const unrotate = (quat: Quat, vec3: Vec3) => rotate(quatConjugate(quat), vec3);
/** The rotation vector (axis × angle) of unit `q`, the short way round. */
const rotationVector = (quat: Quat): Vec3 => {
  const value = quat.w < 0 ? -1 : 1;
  const sin = Math.hypot(quat.x, quat.y, quat.z);
  if (sin < 1e-9) return v3(2 * value * quat.x, 2 * value * quat.y, 2 * value * quat.z);
  const angle = 2 * Math.atan2(sin, Math.abs(quat.w));
  return scale(v3(value * quat.x, value * quat.y, value * quat.z), angle / sin);
};
/** Unit `quat` turned by the small world rotation vector `vec3` (q ← q + ½ r q). */
const spin = (quat: Quat, vec3: Vec3): Quat =>
  normalizeQuat({
    x: quat.x + 0.5 * (vec3.x * quat.w + vec3.y * quat.z - vec3.z * quat.y),
    y: quat.y + 0.5 * (-vec3.x * quat.z + vec3.y * quat.w + vec3.z * quat.x),
    z: quat.z + 0.5 * (vec3.x * quat.y - vec3.y * quat.x + vec3.z * quat.w),
    w: quat.w + 0.5 * (-vec3.x * quat.x - vec3.y * quat.y - vec3.z * quat.z),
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
  const sum = len(axis) + opts.radius;
  const radius = opts.radius;
  const along = 0.5 * opts.mass * radius * radius;
  const across = (opts.mass * (3 * radius * radius + sum * sum)) / 12;
  // Principal axes: ours are x, y, z; a bone's axis is near one of them at rest.
  const vec3 = len(axis) > 1e-6 ? scale(axis, 1 / len(axis)) : v3(0, 1, 0);
  const inertia = v3(
    across + (along - across) * vec3.x * vec3.x,
    across + (along - across) * vec3.y * vec3.y,
    across + (along - across) * vec3.z * vec3.z,
  );
  const orientation = opts.orientation ?? IDENTITY_QUAT;
  return {
    mass: opts.mass,
    inertia,
    a: opts.a,
    b: opts.b,
    radius,
    position: opts.position,
    orientation,
    velocity: v3(0, 0, 0),
    angularVelocity: v3(0, 0, 0),
    previous: { position: opts.position, orientation },
  };
};

/** Inverse inertia applied to a world vector. */
const invInertia = (other: CapsuleBody, vec3: Vec3): Vec3 => {
  const unrotateResult = unrotate(other.orientation, vec3);
  return rotate(
    other.orientation,
    v3(
      unrotateResult.x / other.inertia.x,
      unrotateResult.y / other.inertia.y,
      unrotateResult.z / other.inertia.z,
    ),
  );
};

/** Generalised inverse mass for a push along unit `n` at world offset `r` (or a pure turn when `r` is null). */
const weight = (other: CapsuleBody | null, firstVec3: Vec3 | null, secondVec3: Vec3) => {
  if (!other) return 0;
  if (!firstVec3) return dot(secondVec3, invInertia(other, secondVec3));
  const rn = cross(firstVec3, secondVec3);
  return 1 / other.mass + dot(rn, invInertia(other, rn));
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
  const lenValue = len(corr);
  if (lenValue < 1e-9) return;
  const firstVec3 = scale(corr, 1 / lenValue);
  const sum = weight(b1, r1, firstVec3) + weight(b2, r2, firstVec3);
  if (sum <= 0) return;
  const secondVec3 = scale(firstVec3, lenValue / (sum + compliance));
  if (b1) {
    b1.position = add(b1.position, scale(secondVec3, 1 / b1.mass));
    b1.orientation = spin(b1.orientation, invInertia(b1, cross(r1, secondVec3)));
  }
  if (b2) {
    b2.position = sub(b2.position, scale(secondVec3, 1 / b2.mass));
    b2.orientation = spin(b2.orientation, scale(invInertia(b2, cross(r2, secondVec3)), -1));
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
  const lenValue = len(corr);
  if (lenValue < 1e-9) return;
  const firstVec3 = scale(corr, 1 / lenValue);
  const sum = weight(b1, null, firstVec3) + weight(b2, null, firstVec3);
  if (sum <= 0) return;
  const secondVec3 = scale(firstVec3, lenValue / (sum + compliance));
  if (b1) b1.orientation = spin(b1.orientation, invInertia(b1, secondVec3));
  if (b2) b2.orientation = spin(b2.orientation, scale(invInertia(b2, secondVec3), -1));
};

/** How far a drive closes its error in one substep `h`: a spring of natural frequency ω, implicitly. */
const driveFraction = (omega: number, h: number) => {
  const product = omega * omega * h * h;
  return product / (1 + product);
};

/**
 * A muscle's compliance over one substep (α / h², the inverse of k h²): with
 * a load, k = load · ω²; without, it is chosen so the drive closes the
 * fraction a spring of ω would on the two bodies alone.
 */
const muscleCompliance = (muscle: Muscle, h: number, wCoord: number) =>
  muscle.load !== undefined
    ? 1 / (muscle.load * muscle.omega * muscle.omega * h * h)
    : (wCoord * (1 - driveFraction(muscle.omega, h))) / driveFraction(muscle.omega, h);

// ------------------------------------------------------------ the step

/** One substep's worth of joint constraints, limits and muscles. */
const solveJoint = (rd: Ragdoll, joint: Joint, h: number) => {
  const firstBody = rd.bodies[joint.parent]!;
  const secondBody = rd.bodies[joint.child]!;
  // The muscle: turn the child towards parent · target.
  if (joint.muscle.omega > 0) {
    const want = quatMultiply(firstBody.orientation, joint.target);
    const err = rotationVector(quatMultiply(want, quatConjugate(secondBody.orientation)));
    const lenValue = len(err);
    if (lenValue > 1e-9) {
      const vec3 = scale(err, 1 / lenValue);
      const sum = weight(firstBody, null, vec3) + weight(secondBody, null, vec3);
      applyAngular(firstBody, secondBody, scale(err, -1), muscleCompliance(joint.muscle, h, sum));
    }
  }
  // Limits.
  if (joint.hinge) {
    const a1 = rotate(firstBody.orientation, joint.hinge.axis);
    const a2 = rotate(secondBody.orientation, joint.hinge.axis);
    applyAngular(firstBody, secondBody, cross(a1, a2));
    // The angle about the hinge, from rest.
    const vec3 = rotationVector(
      quatMultiply(quatConjugate(firstBody.orientation), secondBody.orientation),
    );
    const angle = dot(vec3, joint.hinge.axis);
    const clamped = Math.min(joint.hinge.max, Math.max(joint.hinge.min, angle));
    if (clamped !== angle)
      applyAngular(
        firstBody,
        secondBody,
        scale(rotate(firstBody.orientation, joint.hinge.axis), angle - clamped),
      );
  } else if (joint.cone !== undefined) {
    const vec3 = rotationVector(
      quatMultiply(quatConjugate(firstBody.orientation), secondBody.orientation),
    );
    const angle = len(vec3);
    if (angle > joint.cone)
      applyAngular(
        firstBody,
        secondBody,
        scale(rotate(firstBody.orientation, vec3), (angle - joint.cone) / angle),
      );
  }
  // The joint centre: the two bodies' anchors meet.
  const r1 = rotate(firstBody.orientation, joint.inParent);
  const r2 = rotate(secondBody.orientation, joint.inChild);
  const gap = sub(add(secondBody.position, r2), add(firstBody.position, r1));
  applyPositional(firstBody, r1, secondBody, r2, gap);
};

/** A capsule end against the ground: pushed out, and held by friction against sliding. */
const solveGround = (rd: Ragdoll, other: CapsuleBody, end: Vec3) => {
  const vec3 = rotate(other.orientation, end);
  const at = add(other.position, vec3);
  const depth = other.radius - at.y;
  if (depth <= 0) return;
  applyPositional(other, vec3, null, v3(0, 0, 0), v3(0, depth, 0));
  // Static friction: undo the sideways slide of the contact point this substep, as far as it holds.
  const was = add(other.previous.position, rotate(other.previous.orientation, end));
  const r2 = rotate(other.orientation, end);
  const now = add(other.position, r2);
  const slide = v3(now.x - was.x, 0, now.z - was.z);
  const lenValue = len(slide);
  if (lenValue < 1e-9) return;
  const smallest = Math.min(1, (rd.friction * depth) / lenValue);
  applyPositional(other, r2, null, v3(0, 0, 0), scale(slide, -smallest));
};

/** Muscles also damp: the relative turn rate between parent and child bleeds away. */
const dampJoint = (rd: Ragdoll, joint: Joint, h: number) => {
  if (joint.muscle.omega <= 0 || joint.muscle.zeta <= 0) return;
  const firstBody = rd.bodies[joint.parent]!;
  const secondBody = rd.bodies[joint.child]!;
  const rel = sub(secondBody.angularVelocity, firstBody.angularVelocity);
  const count = len(rel);
  if (count < 1e-9) return;
  const vec3 = scale(rel, 1 / count);
  const sum = weight(firstBody, null, vec3) + weight(secondBody, null, vec3);
  // Damping torque 2ζω·load, taken implicitly over the substep.
  const load = joint.muscle.load ?? 1 / sum;
  const ch = 2 * joint.muscle.zeta * joint.muscle.omega * load * h;
  const impulse = scale(vec3, (count * ch) / (1 + sum * ch));
  firstBody.angularVelocity = add(firstBody.angularVelocity, invInertia(firstBody, impulse));
  secondBody.angularVelocity = sub(secondBody.angularVelocity, invInertia(secondBody, impulse));
};

/** Advances the ragdoll `dt` seconds in `substeps` substeps. */
export const stepRagdoll = (rd: Ragdoll, dt: number, substeps = 20) => {
  if (dt <= 0) return;
  const quotient = dt / substeps;
  for (let value = 0; value < substeps; value++) {
    for (const body of rd.bodies) {
      body.previous = { position: body.position, orientation: body.orientation };
      body.velocity = v3(body.velocity.x, body.velocity.y - rd.gravity * quotient, body.velocity.z);
      body.position = add(body.position, scale(body.velocity, quotient));
      body.orientation = spin(body.orientation, scale(body.angularVelocity, quotient));
    }
    for (const joint of rd.joints) solveJoint(rd, joint, quotient);
    // The support: the root pulled towards where the animation has it.
    const sup = rd.support;
    if (sup.muscle.omega > 0) {
      const root = rd.bodies[rd.root]!;
      const w2 = sup.muscle.omega * sup.muscle.omega * quotient * quotient;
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
    for (const body of rd.bodies) {
      solveGround(rd, body, body.a);
      solveGround(rd, body, body.b);
    }
    for (const body of rd.bodies) {
      body.velocity = scale(sub(body.position, body.previous.position), 1 / quotient);
      const dq = quatMultiply(body.orientation, quatConjugate(body.previous.orientation));
      body.angularVelocity = scale(rotationVector(dq), 1 / quotient);
    }
    for (const joint of rd.joints) dampJoint(rd, joint, quotient);
    if (sup.muscle.omega > 0 && sup.muscle.zeta > 0) {
      const root = rd.bodies[rd.root]!;
      const product = 2 * sup.muscle.zeta * sup.muscle.omega * quotient;
      const mass = sup.mass ?? root.mass;
      const linear = (product * mass) / root.mass;
      root.velocity = scale(root.velocity, 1 / (1 + linear));
      const iRoot = (root.inertia.x + root.inertia.y + root.inertia.z) / 3;
      const angular = (product * (sup.inertia ?? iRoot)) / iRoot;
      root.angularVelocity = scale(root.angularVelocity, 1 / (1 + angular));
    }
  }
};

/** A blow: impulse `vec3` (N s) at world point `at` on body `index`. */
export const strike = (rd: Ragdoll, index: number, at: Vec3, vec3: Vec3) => {
  const body = rd.bodies[index]!;
  body.velocity = add(body.velocity, scale(vec3, 1 / body.mass));
  body.angularVelocity = add(
    body.angularVelocity,
    invInertia(body, cross(sub(at, body.position), vec3)),
  );
};
