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
  m: Motion,
  nx: number,
  ny: number,
  nz: number,
  ball: Ball,
  limit: number,
): Friction => {
  const r = ball.radius;
  const k = ball.inertia;
  // Contact point velocity: v + ω × (−r n).
  let ux = m[0] - r * (m[4] * nz - m[5] * ny);
  let uy = m[1] - r * (m[5] * nx - m[3] * nz);
  let uz = m[2] - r * (m[3] * ny - m[4] * nx);
  // Only the part in the plane slips.
  const un = ux * nx + uy * ny + uz * nz;
  ux -= un * nx;
  uy -= un * ny;
  uz -= un * nz;
  const slip = Math.sqrt(ux * ux + uy * uy + uz * uz);
  if (slip < 1e-12) return GRIPPED;
  // The impulse that takes the whole slip out: J = slip · k / (1 + k).
  const toRoll = (slip * k) / (1 + k);
  const gripped = toRoll <= limit;
  const j = (gripped ? toRoll : limit) / slip;
  const jx = -ux * j;
  const jy = -uy * j;
  const jz = -uz * j;
  m[0] += jx;
  m[1] += jy;
  m[2] += jz;
  // Δω = (−r n × J) / (k r²).
  const s = -1 / (k * r);
  m[3] += s * (ny * jz - nz * jy);
  m[4] += s * (nz * jx - nx * jz);
  m[5] += s * (nx * jy - ny * jx);
  return gripped ? GRIPPED : SLID;
};

/**
 * A bounce off ground with unit normal `n`: the normal speed comes back
 * times the restitution at that speed; soft ground ploughs some of the
 * tangential speed away; friction, up to `friction` times the normal
 * impulse, works against the slip and turns spin into speed or speed into
 * spin. Returns the normal impulse per unit mass (0 when the ball was
 * moving away), so callers can size a mark or a sound; `gripped` reports
 * whether friction left the ball rolling.
 */
export const bounce = (
  m: Motion,
  n: ReadonlyFloats,
  surface: Surface,
  ball: Ball,
  gripped: Floats = SCRATCH_FLAG,
): number => {
  const nx = n[0];
  const ny = n[1];
  const nz = n[2];
  const vn = m[0] * nx + m[1] * ny + m[2] * nz;
  if (vn >= 0) {
    gripped[0] = 0;
    return 0;
  }
  const e = restitutionAt(surface, -vn);
  const jn = -(1 + e) * vn;
  m[0] += jn * nx;
  m[1] += jn * ny;
  m[2] += jn * nz;
  if (surface.ploughing > 0) ploughBy(m, nx, ny, nz, surface.ploughing * jn);
  gripped[0] = frictionImpulse(m, nx, ny, nz, ball, surface.friction * jn);
  return jn;
};

const SCRATCH_FLAG = new Float64Array(1);

/** Takes up to `loss` off the tangential velocity, through the centre. */
const ploughBy = (m: Motion, nx: number, ny: number, nz: number, loss: number) => {
  const vn = m[0] * nx + m[1] * ny + m[2] * nz;
  const tx = m[0] - vn * nx;
  const ty = m[1] - vn * ny;
  const tz = m[2] - vn * nz;
  const t = Math.sqrt(tx * tx + ty * ty + tz * tz);
  if (t < 1e-12) return;
  const f = Math.min(t, loss) / t;
  m[0] -= tx * f;
  m[1] -= ty * f;
  m[2] -= tz * f;
};

/** What a ball on the ground is doing, as `step` reports it. */
export const Phase = { Resting: 0, Rolling: 1, Sliding: 2 } as const;
export type Phase = (typeof Phase)[keyof typeof Phase];

/**
 * Advances a ball resting on the ground (normal `n`, normal speed already
 * zero) by `dt` under `gravity`: while the contact point slips, kinetic
 * friction slows the slip and spins the ball up (or down) until it rolls;
 * rolling, it loses `rolling · g` plus `drag · v` each second (sliding,
 * `drag · v` through the centre), and
 * runs down any slope at `g sinθ / (1 + k)`. Spin about the normal dies to
 * the friction of the contact patch. A ball that rolls slower than one
 * step's loss, on ground too flat to move it, stops.
 */
export const step = (
  m: Motion,
  n: ReadonlyFloats,
  surface: Surface,
  ball: Ball,
  gravity: ReadonlyFloats,
  dt: number,
): Phase => {
  const nx = n[0];
  const ny = n[1];
  const nz = n[2];
  const r = ball.radius;
  const k = ball.inertia;
  // Load per unit mass, and the downhill pull.
  const gn = gravity[0] * nx + gravity[1] * ny + gravity[2] * nz;
  const load = Math.max(0, -gn);
  const gx = gravity[0] - gn * nx;
  const gy = gravity[1] - gn * ny;
  const gz = gravity[2] - gn * nz;
  // Keep the ball on the plane.
  const vn = m[0] * nx + m[1] * ny + m[2] * nz;
  m[0] -= vn * nx;
  m[1] -= vn * ny;
  m[2] -= vn * nz;
  // Pivoting: spin about the normal against the patch's friction torque.
  const wn = m[3] * nx + m[4] * ny + m[5] * nz;
  if (wn !== 0) {
    const pivot = (surface.friction * load * surface.patch * dt) / (k * r * r);
    const keep = Math.abs(wn) <= pivot ? -wn : -Math.sign(wn) * pivot;
    m[3] += keep * nx;
    m[4] += keep * ny;
    m[5] += keep * nz;
  }
  // Grass drag, exactly over the step.
  const drag = surface.drag > 0 ? Math.exp(-surface.drag * dt) : 1;
  // Sliding: kinetic friction for this step, which may be enough to make it roll.
  const gripped = frictionImpulse(m, nx, ny, nz, ball, surface.friction * load * dt);
  if (gripped === SLID) {
    m[0] = m[0] * drag + gx * dt;
    m[1] = m[1] * drag + gy * dt;
    m[2] = m[2] * drag + gz * dt;
    return Phase.Sliding;
  }
  // Rolling: downhill pull reduced by the inertia, against rolling resistance.
  const roll = 1 / (1 + k);
  let vx = m[0] * drag + gx * roll * dt;
  let vy = m[1] * drag + gy * roll * dt;
  let vz = m[2] * drag + gz * roll * dt;
  const speed = Math.sqrt(vx * vx + vy * vy + vz * vz);
  const loss = surface.rolling * load * dt;
  const downhill = Math.sqrt(gx * gx + gy * gy + gz * gz) * roll;
  if (speed <= loss && downhill <= surface.rolling * load) {
    // At rest, but still turning on the spot until the patch stops it.
    const spin = m[3] * nx + m[4] * ny + m[5] * nz;
    m[0] = m[1] = m[2] = 0;
    m[3] = spin * nx;
    m[4] = spin * ny;
    m[5] = spin * nz;
    return spin === 0 ? Phase.Resting : Phase.Rolling;
  }
  const f = speed > loss ? (speed - loss) / speed : 0;
  vx *= f;
  vy *= f;
  vz *= f;
  m[0] = vx;
  m[1] = vy;
  m[2] = vz;
  // Rolling without slip: ω⊥ = n × v / r, keeping the spin about the normal.
  const wn2 = m[3] * nx + m[4] * ny + m[5] * nz;
  m[3] = (ny * vz - nz * vy) / r + wn2 * nx;
  m[4] = (nz * vx - nx * vz) / r + wn2 * ny;
  m[5] = (nx * vy - ny * vx) / r + wn2 * nz;
  return Phase.Rolling;
};

/** Seconds a ball rolling at `speed` on flat ground takes to stop (closed form), with gravity `g`. */
export const rollingTime = (surface: Surface, speed: number, g = 9.81): number => {
  const a = surface.rolling * g;
  const b = surface.drag;
  if (speed <= 0) return 0;
  if (a <= 0) return Number.POSITIVE_INFINITY;
  return b > 0 ? Math.log(1 + (b * speed) / a) / b : speed / a;
};

/**
 * How far a ball rolling at `speed` on flat ground goes before it stops,
 * under rolling resistance and drag (closed form), with gravity `g`.
 */
export const rollingDistance = (surface: Surface, speed: number, g = 9.81): number => {
  const a = surface.rolling * g;
  const b = surface.drag;
  if (speed <= 0) return 0;
  // v̇ = −a − b·v, so v₀ = a·t + b·x at the stop.
  if (b > 0) return a > 0 ? (speed - a * rollingTime(surface, speed, g)) / b : speed / b;
  return a > 0 ? (speed * speed) / (2 * a) : Number.POSITIVE_INFINITY;
};
