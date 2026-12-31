/**
 * A ball meeting the ground: the impulse of a bounce, then sliding until
 * friction makes it roll, then rolling resistance until it stops. The ball's
 * motion is six numbers, `[vx, vy, vz, ωx, ωy, ωz]`; the ground at the point
 * of contact is a unit normal and a `Surface`. Every function writes into
 * the motion it is given and allocates nothing.
 */
import type { Floats, ReadonlyFloats } from "./Floats.ts";

/** Velocity at 0–2 and angular velocity (rad/s) at 3–5. */
export type Motion = Floats;

/** A new motion at rest. */
export const makeMotion = (): Float64Array<ArrayBuffer> => new Float64Array(6);

/** The ball: its radius and moment of inertia as a fraction of `m r²` (0.4 for a solid sphere). */
export interface Ball {
  readonly radius: number;
  readonly inertia: number;
}

/** How the ground meets a ball. Speeds in m/s, accelerations per unit of normal load. */
export interface Surface {
  /** Normal coefficient of restitution of an impact at `restitutionSpeed`. */
  readonly restitution: number;
  /**
   * The normal speed at which `restitution` holds. Faster impacts deform the
   * ground and ball more and give back less: `e = restitution · (restitutionSpeed / |vn|)^restitutionFalloff`.
   * Slower impacts keep `restitution`.
   */
  readonly restitutionSpeed: number;
  /** Exponent of that fall-off; 0 keeps restitution constant. */
  readonly restitutionFalloff: number;
  /** Coulomb friction against the slip of the contact point. */
  readonly friction: number;
  /**
   * Tangential speed lost per unit of normal impulse as the ball ploughs
   * into soft ground (long grass, damp soil), acting through the centre.
   */
  readonly ploughing: number;
  /** Rolling resistance coefficient: deceleration `rolling · g` while rolling. */
  readonly rolling: number;
  /** Speed-proportional drag of the ground on a rolling or sliding ball, 1/s (grass blades). */
  readonly drag: number;
  /** Radius of the contact patch, metres: its friction stops spin about the normal. */
  readonly patch: number;
}

/** A firm, dry, flat surface. */
export const FIRM: Surface = {
  restitution: 0.6,
  restitutionSpeed: 5,
  restitutionFalloff: 0,
  friction: 0.3,
  ploughing: 0,
  rolling: 0.02,
  drag: 0,
  patch: 0.002,
};

/** The restitution of an impact with normal speed `speed` (positive). */
export const restitutionAt = (surface: Surface, speed: number): number =>
  speed > surface.restitutionSpeed && surface.restitutionFalloff > 0
    ? surface.restitution * (surface.restitutionSpeed / speed) ** surface.restitutionFalloff
    : surface.restitution;

/** Friction ran out before the slip did (0), or took the slip out so the contact point is at rest (1). */
type Friction = 0 | 1;
const SLID = 0;
const GRIPPED = 1;

/**
 * Applies a friction impulse of at most `limit` (per unit mass) against the
 * slip of the contact point below the centre along `−n`. Returns whether it
 * stopped the slip.
 */
const frictionImpulse = (
  matrix: Motion,
  nx: number,
  ny: number,
  nz: number,
  ball: Ball,
  limit: number,
): Friction => {
  const radius = ball.radius;
  const inertia = ball.inertia;
  // Contact point velocity: v + ω × (−r n).
  let ux = matrix[0] - radius * (matrix[4] * nz - matrix[5] * ny);
  let uy = matrix[1] - radius * (matrix[5] * nx - matrix[3] * nz);
  let uz = matrix[2] - radius * (matrix[3] * ny - matrix[4] * nx);
  // Only the part in the plane slips.
  const un = ux * nx + uy * ny + uz * nz;
  ux -= un * nx;
  uy -= un * ny;
  uz -= un * nz;
  const slip = Math.sqrt(ux * ux + uy * uy + uz * uz);
  if (slip < 1e-12) return GRIPPED;
  // The impulse that takes the whole slip out: J = slip · k / (1 + k).
  const toRoll = (slip * inertia) / (1 + inertia);
  const gripped = toRoll <= limit;
  const firstQuotient = (gripped ? toRoll : limit) / slip;
  const jx = -ux * firstQuotient;
  const jy = -uy * firstQuotient;
  const jz = -uz * firstQuotient;
  matrix[0] += jx;
  matrix[1] += jy;
  matrix[2] += jz;
  // Δω = (−r n × J) / (k r²).
  const secondQuotient = -1 / (inertia * radius);
  matrix[3] += secondQuotient * (ny * jz - nz * jy);
  matrix[4] += secondQuotient * (nz * jx - nx * jz);
  matrix[5] += secondQuotient * (nx * jy - ny * jx);
  return gripped ? GRIPPED : SLID;
};

/**
 * A bounce off ground with unit normal `normal`: the normal speed comes back
 * times the restitution at that speed; soft ground ploughs some of the
 * tangential speed away; friction, up to `friction` times the normal
 * impulse, works against the slip and turns spin into speed or speed into
 * spin. Returns the normal impulse per unit mass (0 when the ball was
 * moving away), so callers can size a mark or a sound; `gripped` reports
 * whether friction left the ball rolling.
 */
export const bounce = (
  matrix: Motion,
  normal: ReadonlyFloats,
  surface: Surface,
  ball: Ball,
  gripped: Floats = SCRATCH_FLAG,
): number => {
  const nx = normal[0];
  const ny = normal[1];
  const nz = normal[2];
  const vn = matrix[0] * nx + matrix[1] * ny + matrix[2] * nz;
  if (vn >= 0) {
    gripped[0] = 0;
    return 0;
  }
  const restitutionAtValue = restitutionAt(surface, -vn);
  const jn = -(1 + restitutionAtValue) * vn;
  matrix[0] += jn * nx;
  matrix[1] += jn * ny;
  matrix[2] += jn * nz;
  if (surface.ploughing > 0) ploughBy(matrix, nx, ny, nz, surface.ploughing * jn);
  gripped[0] = frictionImpulse(matrix, nx, ny, nz, ball, surface.friction * jn);
  return jn;
};

const SCRATCH_FLAG = new Float64Array(1);

/** Takes up to `loss` off the tangential velocity, through the centre. */
const ploughBy = (matrix: Motion, nx: number, ny: number, nz: number, loss: number) => {
  const vn = matrix[0] * nx + matrix[1] * ny + matrix[2] * nz;
  const tx = matrix[0] - vn * nx;
  const ty = matrix[1] - vn * ny;
  const tz = matrix[2] - vn * nz;
  const root = Math.sqrt(tx * tx + ty * ty + tz * tz);
  if (root < 1e-12) return;
  const quotient = Math.min(root, loss) / root;
  matrix[0] -= tx * quotient;
  matrix[1] -= ty * quotient;
  matrix[2] -= tz * quotient;
};

/** What a ball on the ground is doing, as `step` reports it. */
export const Phase = { Resting: 0, Rolling: 1, Sliding: 2 } as const;
export type Phase = (typeof Phase)[keyof typeof Phase];

/**
 * Advances a ball resting on the ground (normal `normal`, normal speed already
 * zero) by `dt` under `gravity`: while the contact point slips, kinetic
 * friction slows the slip and spins the ball up (or down) until it rolls;
 * rolling, it loses `rolling · g` plus `drag · v` each second (sliding,
 * `drag · v` through the centre), and
 * runs down any slope at `g sinθ / (1 + k)`. Spin about the normal dies to
 * the friction of the contact patch. A ball that rolls slower than one
 * step's loss, on ground too flat to move it, stops.
 */
export const step = (
  matrix: Motion,
  normal: ReadonlyFloats,
  surface: Surface,
  ball: Ball,
  gravity: ReadonlyFloats,
  dt: number,
): Phase => {
  const nx = normal[0];
  const ny = normal[1];
  const nz = normal[2];
  const radius = ball.radius;
  const inertia = ball.inertia;
  // Load per unit mass, and the downhill pull.
  const gn = gravity[0] * nx + gravity[1] * ny + gravity[2] * nz;
  const load = Math.max(0, -gn);
  const gx = gravity[0] - gn * nx;
  const gy = gravity[1] - gn * ny;
  const gz = gravity[2] - gn * nz;
  // Keep the ball on the plane.
  const vn = matrix[0] * nx + matrix[1] * ny + matrix[2] * nz;
  matrix[0] -= vn * nx;
  matrix[1] -= vn * ny;
  matrix[2] -= vn * nz;
  // Pivoting: spin about the normal against the patch's friction torque.
  const wn = matrix[3] * nx + matrix[4] * ny + matrix[5] * nz;
  if (wn !== 0) {
    const pivot = (surface.friction * load * surface.patch * dt) / (inertia * radius * radius);
    const keep = Math.abs(wn) <= pivot ? -wn : -Math.sign(wn) * pivot;
    matrix[3] += keep * nx;
    matrix[4] += keep * ny;
    matrix[5] += keep * nz;
  }
  // Grass drag, exactly over the step.
  const drag = surface.drag > 0 ? Math.exp(-surface.drag * dt) : 1;
  // Sliding: kinetic friction for this step, which may be enough to make it roll.
  const gripped = frictionImpulse(matrix, nx, ny, nz, ball, surface.friction * load * dt);
  if (gripped === SLID) {
    matrix[0] = matrix[0] * drag + gx * dt;
    matrix[1] = matrix[1] * drag + gy * dt;
    matrix[2] = matrix[2] * drag + gz * dt;
    return Phase.Sliding;
  }
  // Rolling: downhill pull reduced by the inertia, against rolling resistance.
  const roll = 1 / (1 + inertia);
  let vx = matrix[0] * drag + gx * roll * dt;
  let vy = matrix[1] * drag + gy * roll * dt;
  let vz = matrix[2] * drag + gz * roll * dt;
  const speed = Math.sqrt(vx * vx + vy * vy + vz * vz);
  const loss = surface.rolling * load * dt;
  const downhill = Math.sqrt(gx * gx + gy * gy + gz * gz) * roll;
  if (speed <= loss && downhill <= surface.rolling * load) {
    // At rest, but still turning on the spot until the patch stops it.
    const spin = matrix[3] * nx + matrix[4] * ny + matrix[5] * nz;
    matrix[0] = matrix[1] = matrix[2] = 0;
    matrix[3] = spin * nx;
    matrix[4] = spin * ny;
    matrix[5] = spin * nz;
    return spin === 0 ? Phase.Resting : Phase.Rolling;
  }
  const quotient = speed > loss ? (speed - loss) / speed : 0;
  vx *= quotient;
  vy *= quotient;
  vz *= quotient;
  matrix[0] = vx;
  matrix[1] = vy;
  matrix[2] = vz;
  // Rolling without slip: ω⊥ = n × v / r, keeping the spin about the normal.
  const wn2 = matrix[3] * nx + matrix[4] * ny + matrix[5] * nz;
  matrix[3] = (ny * vz - nz * vy) / radius + wn2 * nx;
  matrix[4] = (nz * vx - nx * vz) / radius + wn2 * ny;
  matrix[5] = (nx * vy - ny * vx) / radius + wn2 * nz;
  return Phase.Rolling;
};

/** Seconds a ball rolling at `speed` on flat ground takes to stop (closed form), with gravity `gain`. */
export const rollingTime = (surface: Surface, speed: number, gain = 9.81): number => {
  const product = surface.rolling * gain;
  const drag = surface.drag;
  if (speed <= 0) return 0;
  if (product <= 0) return Number.POSITIVE_INFINITY;
  return drag > 0 ? Math.log(1 + (drag * speed) / product) / drag : speed / product;
};

/**
 * How far a ball rolling at `speed` on flat ground goes before it stops,
 * under rolling resistance and drag (closed form), with gravity `gain`.
 */
export const rollingDistance = (surface: Surface, speed: number, gain = 9.81): number => {
  const product = surface.rolling * gain;
  const drag = surface.drag;
  if (speed <= 0) return 0;
  // v̇ = −a − b·v, so v₀ = a·t + b·x at the stop.
  if (drag > 0)
    return product > 0
      ? (speed - product * rollingTime(surface, speed, gain)) / drag
      : speed / drag;
  return product > 0 ? (speed * speed) / (2 * product) : Number.POSITIVE_INFINITY;
};
