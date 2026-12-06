/**
 * Feet that stay where they land: a walker decides, foot by foot, when a
 * foot is planted and where a swinging one goes, from the body's motion and
 * where an animation would put each foot. World metres, y up, ground at 0;
 * headings are radians with forward `(sin h, 0, cos h)`.
 */

export interface V3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

// ------------------------------------------------------------ the human gait

/** Piecewise-linear through [x, y] rows (x ascending), held flat past the ends. */
const table =
  (rows: ReadonlyArray<readonly [number, number]>) =>
  (x: number): number => {
    if (x <= rows[0][0]) return rows[0][1];
    for (let i = 1; i < rows.length; i++) {
      const [x1, y1] = rows[i];
      if (x <= x1) {
        const [x0, y0] = rows[i - 1];
        return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
      }
    }
    return rows[rows.length - 1][1];
  };

/**
 * Gait cycles a second (one stride: each foot lands once) by speed, m/s.
 * Walking: about 108 steps a minute at 1.25 m/s, the average walking speed
 * (Lower-limb walking pattern). Running at 2.5–3.6 m/s: steps of 371 ms
 * (279 ms contact + 92 ms flight) to 350 ms (228 + 122) (Patoz et al. 2022,
 * Front. Physiol. 13:1044363, table 2). Sprinting at 9–10 m/s: about 4.5
 * steps a second. Walkers break into a run near 2 m/s.
 */
export const cadenceAt = table([
  [0, 0.75],
  [0.8, 0.82],
  [1.25, 0.9],
  [1.9, 1.02],
  [2.5, 1.35],
  [3.6, 1.43],
  [5, 1.52],
  [7, 1.8],
  [9, 2.2],
  [11, 2.4],
]);

/**
 * The share of a cycle each foot is on the ground. Walking: stance about 60%
 * of the cycle, swing 40% (Lower-limb walking pattern). Running: 37.7% at
 * 2.5 m/s, 34.7% at 3.1, 32.6% at 3.6 (Patoz et al. 2022); falling towards
 * a fifth at top speed.
 */
export const dutyAt = table([
  [0, 0.65],
  [1.25, 0.6],
  [1.9, 0.58],
  [2.5, 0.377],
  [3.06, 0.347],
  [3.6, 0.326],
  [5, 0.29],
  [7, 0.25],
  [9, 0.22],
]);

/** Metres the body travels in one cycle (two steps). */
export const strideLengthAt = (speed: number) => speed / cadenceAt(speed);

/** Seconds each foot is on the ground. */
export const contactTimeAt = (speed: number) => dutyAt(speed) / cadenceAt(speed);

/**
 * Peak vertical ground force, in body weights, as a foot lands. Walking
 * about 1.1–1.2; running about 2.5 at an easy pace, rising towards 3.5 when
 * sprinting (the usual figures of the running-mechanics literature, not
 * measured here).
 */
export const verticalLoadAt = table([
  [0, 1.05],
  [1.25, 1.15],
  [1.9, 1.25],
  [2.5, 2.4],
  [4, 2.6],
  [7, 3],
  [9, 3.5],
]);

/** Peak braking (horizontal) ground force as a foot lands, body weights. */
export const brakingLoadAt = table([
  [0, 0.05],
  [1.25, 0.2],
  [2.5, 0.35],
  [5, 0.45],
  [9, 0.6],
]);

/** How high a swinging foot clears the ground at mid-swing, metres (on top of the animation's own lift). */
export const clearanceAt = table([
  [0, 0.04],
  [1.25, 0.05],
  [2.5, 0.09],
  [6, 0.14],
  [9, 0.18],
]);

/**
 * How high the ball of a swinging foot rises behind the body as the knee
 * folds (a runner's heel kicking up towards the backside), metres.
 */
export const heelKickAt = table([
  [0, 0.05],
  [1.25, 0.09],
  [1.9, 0.12],
  [2.5, 0.25],
  [4, 0.36],
  [7, 0.48],
  [9, 0.55],
]);

/** How far the heel rises before the foot leaves the ground (toe-off), radians. */
export const heelRiseAt = table([
  [0, 0.15],
  [1.25, 0.45],
  [2.5, 0.35],
  [9, 0.25],
]);

export type GaitKind = "Walk" | "Run" | "Sprint" | "Step";
export const kindAt = (speed: number): GaitKind =>
  speed < 2.1 ? "Walk" : speed < 6.5 ? "Run" : "Sprint";

// ------------------------------------------------------------ state

export type Mode = "Gait" | "Free";

export interface Foot {
  planted: boolean;
  /** Planted: the contact point (ball of the foot) on the ground, and the foot's heading. */
  at: { x: number; z: number };
  heading: number;
  /** When it landed, seconds. */
  since: number;
  /** How far the contact point moved over the ground while planted, metres; and how far it turned, radians. */
  slip: number;
  twist: number;
  /** Swinging: the target less the goal as it lifted (shrinks to nothing by landing). */
  lift: { x: number; y: number; z: number; heading: number };
  /** Where it lifted from, relative to the body then. */
  liftRel: { x: number; z: number };
  /** Free-mode steps: when the swing started and how long it takes, seconds. */
  swingStart: number;
  swingTime: number;
  /** A step taken to settle the foot (on the spot), not a stride. */
  step: boolean;
  /** Where the foot should be drawn this frame. */
  target: { x: number; y: number; z: number };
  targetHeading: number;
  /** How far the heel is up (toe-off), radians. */
  heelRise: number;
}

export interface Walker {
  t: number;
  /** Gait cycles run; the left foot (0) lands at each whole number, the right (1) half a cycle later. */
  phase: number;
  x: number;
  z: number;
  heading: number;
  /** Smoothed velocity over the ground, m/s. */
  vx: number;
  vz: number;
  speed: number;
  mode: Mode;
  readonly feet: [Foot, Foot];
}

/** What the animation would like a foot to do, world space. */
export interface Goal {
  /** The contact point (ball of the foot) as animated. */
  readonly at: V3;
  readonly heading: number;
  /** On the ground in the animation. */
  readonly down: boolean;
}

export interface BodySample {
  /** Seconds. */
  readonly t: number;
  readonly x: number;
  readonly z: number;
  readonly heading: number;
}

export interface Settings {
  /** Half the distance between the two feet's lines when walking straight, metres. */
  readonly halfWidth: number;
  /** How far a planted foot may be left behind by the animation's before it steps (Free), metres. */
  readonly reach: number;
  /**
   * With the other foot off the ground (it can't step), how far a planted foot
   * may be left behind before it is dragged after the animation's, metres.
   */
  readonly dragReach: number;
  /** How far a planted foot will turn from the body before it pivots, radians. */
  readonly maxTwist: number;
  /** Seconds a settling step takes. */
  readonly stepTime: number;
  /** Body mass, kg. */
  readonly mass: number;
  /** Toes turned out from the heading, radians. */
  readonly toeOut: number;
  /** Hip to ankle with the leg straight, metres: a planted foot further than most of this from under the body lifts. */
  readonly legLength: number;
}

export const DEFAULT_SETTINGS: Settings = {
  halfWidth: 0.09,
  reach: 0.28,
  dragReach: 0.1,
  maxTwist: 0.75,
  stepTime: 0.26,
  mass: 78,
  toeOut: 0.12,
  legLength: 0.9,
};

/** A foot landing (`Down`) or lifting (`Up`). */
export interface FootEvent {
  readonly contact: "Down" | "Up";
  /** 0 left, 1 right. */
  readonly foot: 0 | 1;
  readonly x: number;
  readonly z: number;
  readonly heading: number;
  /** Seconds. */
  readonly t: number;
  readonly speed: number;
  readonly kind: GaitKind;
  /** Down: peak vertical force, N; and the horizontal (braking) force on the ground, N, world x/z. */
  readonly vertical: number;
  readonly fx: number;
  readonly fz: number;
  /** Up: how far it slid and turned while planted. */
  readonly slip: number;
  readonly twist: number;
}

const G = 9.81;
/** The furthest a foot is dragged over the ground before it lifts, metres. */
const MAX_DRAG = 0.35;
const frac = (x: number) => x - Math.floor(x);
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
/** The angle a − b, wrapped to (−π, π]. */
export const angleDiff = (a: number, b: number) => {
  let d = (a - b) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d <= -Math.PI) d += 2 * Math.PI;
  return d;
};

const newFoot = (g: Goal, t: number): Foot => ({
  planted: g.down,
  at: { x: g.at.x, z: g.at.z },
  heading: g.heading,
  since: t,
  slip: 0,
  twist: 0,
  lift: { x: 0, y: 0, z: 0, heading: 0 },
  liftRel: { x: 0, z: 0 },
  swingStart: t,
  swingTime: 0,
  step: false,
  target: { x: g.at.x, y: g.down ? 0 : g.at.y, z: g.at.z },
  targetHeading: g.heading,
  heelRise: 0,
});

export const newWalker = (body: BodySample, goals: readonly [Goal, Goal]): Walker => ({
  t: body.t,
  phase: 0,
  x: body.x,
  z: body.z,
  heading: body.heading,
  vx: 0,
  vz: 0,
  speed: 0,
  mode: "Free",
  feet: [newFoot(goals[0], body.t), newFoot(goals[1], body.t)],
});

/** Start again where the animation has the feet (a cut, a teleport). */
export const resetWalker = (w: Walker, body: BodySample, goals: readonly [Goal, Goal]) => {
  Object.assign(w, newWalker(body, goals));
};

/** A cycle point (0..1) of foot `i`: 0 is touchdown. */
export const cycleOf = (w: Walker, i: 0 | 1) => frac(w.phase - i * 0.5);

/**
 * Take in where the body is now: velocity, speed and, in Gait mode, how far
 * through the stride. Returns false if the body jumped (teleported) and the
 * walker should be reset.
 */
export const moveBody = (w: Walker, body: BodySample, mode: Mode): boolean => {
  const dt = body.t - w.t;
  const dx = body.x - w.x;
  const dz = body.z - w.z;
  w.t = body.t;
  w.x = body.x;
  w.z = body.z;
  w.heading = body.heading;
  if (dt <= 0) return true;
  if (dt > 0.5 || Math.hypot(dx, dz) > Math.max(1.5, 14 * dt)) return false;
  // Smoothed over about a tenth of a second: frame times jitter.
  const k = 1 - Math.exp(-dt / 0.06);
  w.vx += (dx / dt - w.vx) * k;
  w.vz += (dz / dt - w.vz) * k;
  w.speed = Math.hypot(w.vx, w.vz);
  if (mode === "Gait" && w.mode !== "Gait") enterGait(w);
  w.mode = mode;
  if (mode === "Gait") w.phase += cadenceAt(w.speed) * dt;
  return true;
};

/**
 * Into a stride from standing: the foot further behind (along the way the
 * body is going) lifts first.
 */
const enterGait = (w: Walker) => {
  const ux = w.speed > 1e-3 ? w.vx / w.speed : Math.sin(w.heading);
  const uz = w.speed > 1e-3 ? w.vz / w.speed : Math.cos(w.heading);
  const along = (f: Foot) => (f.target.x - w.x) * ux + (f.target.z - w.z) * uz;
  const back: 0 | 1 = along(w.feet[0]) <= along(w.feet[1]) ? 0 : 1;
  const duty = dutyAt(w.speed);
  // Foot `back` is at the end of its stance: its cycle point is the duty factor.
  w.phase = duty + back * 0.5 - 1e-6;
  w.feet[0].step = false;
  w.feet[1].step = false;
};

/** Where foot `i` lands relative to the body as it lands (Gait mode), and its heading: into `out`. */
const landingOf = (w: Walker, i: 0 | 1, s: Settings, out: Landing): Landing => {
  const speed = w.speed;
  const ux = speed > 1e-3 ? w.vx / speed : Math.sin(w.heading);
  const uz = speed > 1e-3 ? w.vz / speed : Math.cos(w.heading);
  // Ahead of the hip by about half the distance the body covers while the foot is down.
  // (A little under half: the body is over the foot a little before mid-stance, the leg pushing off behind.)
  const ahead = speed * contactTimeAt(speed) * 0.42;
  // Running feet land nearer the body's line than walking feet.
  const width = s.halfWidth * (speed > 2.1 ? 0.55 : 1) * (i === 0 ? -1 : 1);
  // The body's right, for heading h, is (−cos h, sin h): forward is (sin h, cos h).
  out.x = ux * ahead - Math.cos(w.heading) * width;
  out.z = uz * ahead + Math.sin(w.heading) * width;
  out.heading = w.heading + (i === 0 ? s.toeOut : -s.toeOut);
  return out;
};
interface Landing {
  x: number;
  z: number;
  heading: number;
}
const landing: Landing = { x: 0, z: 0, heading: 0 };

const lerpAngle = (a: number, b: number, k: number) => a + angleDiff(b, a) * k;

const liftFoot = (f: Foot, g: Goal, t: number, w: Walker, i: 0 | 1, out: FootEvent[]) => {
  out.push({
    contact: "Up",
    foot: i,
    x: f.at.x,
    z: f.at.z,
    heading: f.heading,
    t,
    speed: w.speed,
    kind: f.step ? "Step" : w.mode === "Gait" ? kindAt(w.speed) : "Step",
    vertical: 0,
    fx: 0,
    fz: 0,
    slip: f.slip,
    twist: f.twist,
  });
  f.planted = false;
  f.liftRel.x = f.target.x - w.x;
  f.liftRel.z = f.target.z - w.z;
  f.lift.x = f.target.x - g.at.x;
  f.lift.y = f.target.y - g.at.y;
  f.lift.z = f.target.z - g.at.z;
  f.lift.heading = angleDiff(f.targetHeading, g.heading);
  f.swingStart = t;
  f.heelRise = 0;
};

const plantFoot = (
  f: Foot,
  x: number,
  z: number,
  heading: number,
  t: number,
  w: Walker,
  i: 0 | 1,
  s: Settings,
  out: FootEvent[],
) => {
  const kind: GaitKind = f.step || w.mode === "Free" ? "Step" : kindAt(w.speed);
  const weight = s.mass * G;
  const vertical = weight * (kind === "Step" ? 1.1 : verticalLoadAt(w.speed));
  const brake = weight * (kind === "Step" ? 0.1 : brakingLoadAt(w.speed));
  // The ground pushes the foot back against the way the body goes; the foot pushes the ground forward.
  const ux = w.speed > 1e-3 ? w.vx / w.speed : 0;
  const uz = w.speed > 1e-3 ? w.vz / w.speed : 0;
  f.planted = true;
  f.at.x = x;
  f.at.z = z;
  f.heading = heading;
  f.since = t;
  f.slip = 0;
  f.twist = 0;
  out.push({
    contact: "Down",
    foot: i,
    x,
    z,
    heading,
    t,
    speed: w.speed,
    kind,
    vertical,
    fx: ux * brake,
    fz: uz * brake,
    slip: 0,
    twist: 0,
  });
  f.step = false;
};

/**
 * Both feet off the ground (a leap, a bound): each planted foot lifts, and
 * lands again when the animation next puts it down (Free mode).
 */
export const takeOff = (w: Walker, goals: readonly [Goal, Goal], out: FootEvent[]): void => {
  for (const i of [0, 1] as const) {
    const f = w.feet[i];
    if (f.planted) liftFoot(f, goals[i], w.t, w, i, out);
    f.swingTime = 0;
    f.step = false;
    f.target.x = goals[i].at.x;
    f.target.y = goals[i].at.y;
    f.target.z = goals[i].at.z;
    f.targetHeading = goals[i].heading;
  }
};

/** A foot in `Gait` mode: the phase decides stance and swing. */
const stepGait = (w: Walker, i: 0 | 1, g: Goal, s: Settings, out: FootEvent[]) => {
  const f = w.feet[i];
  const duty = dutyAt(w.speed);
  let c = cycleOf(w, i);
  if (f.planted && c < duty && Math.hypot(f.at.x - w.x, f.at.z - w.z) > s.legLength * 0.65) {
    // Left behind (the body sped up faster than the stride): this foot's stance ends now.
    w.phase += duty - c;
    c = duty;
  }
  const inStance = c < duty;
  if (f.planted && !inStance) liftFoot(f, g, w.t, w, i, out);
  if (!f.planted && !inStance) {
    const swing = clamp01((c - duty) / (1 - duty));
    swingStride(f, g, w, i, swing, (1 - duty) / cadenceAt(w.speed), s);
    return;
  }
  // Touchdown: where it was drawn coming in to land.
  if (!f.planted) plantFoot(f, f.target.x, f.target.z, f.targetHeading, w.t, w, i, s, out);
  holdPlanted(f, w, i, s);
  // Toe-off: the heel rises over the last part of stance, the foot pivoting on its ball.
  f.heelRise = heelRiseAt(w.speed) * smooth((c / duty - 0.55) / 0.45);
};

/**
 * Whether a planted foot the animation has moved on from can stay down:
 * within reach, or dragged a little after the body. Drags `f` if so.
 */
const canHold = (w: Walker, f: Foot, g: Goal, far: number, s: Settings, otherDown: boolean) => {
  const drag = otherDown ? s.reach : s.dragReach;
  // (Only once the body has gone far enough past it that the leg couldn't hold it.)
  const behind = Math.hypot(f.at.x - w.x, f.at.z - w.z) > s.legLength * 0.6;
  const excess = far - drag;
  if (excess <= 0 || !behind) return true;
  // A drag is a slide (as far as the body moves in a frame or two), not a jump, and only so long.
  if (excess >= 0.05 + w.speed * 0.04 || f.slip + excess > MAX_DRAG) return false;
  // Can't step (the other foot is up): the body drags it, as a thrower's or kicker's back foot is
  // dragged through the last stride. It slides over the ground to stay near the animation's.
  f.at.x += ((g.at.x - f.at.x) * excess) / far;
  f.at.z += ((g.at.z - f.at.z) * excess) / far;
  f.slip += excess;
  return true;
};

/**
 * A planted foot in `Free` mode: holds, is dragged, or lifts to step after
 * the animation's. True if it stays planted this frame.
 */
const holdOrLift = (w: Walker, i: 0 | 1, g: Goal, s: Settings, out: FootEvent[]): boolean => {
  const f = w.feet[i];
  const otherDown = w.feet[1 - i].planted;
  const far = Math.hypot(g.at.x - f.at.x, g.at.z - f.at.z);
  const turned = Math.abs(angleDiff(g.heading, f.heading));
  // Left behind with the other foot down: a settling step to where the animation has it.
  const settle = (far > s.reach || turned > s.maxTwist) && otherDown;
  if (g.down && !settle && canHold(w, f, g, far, s, otherDown)) return true;
  liftFoot(f, g, w.t, w, i, out);
  // Lifted while the animation still has it down: it steps after the body.
  f.step = g.down;
  return false;
};

/** A foot in `Free` mode: the animation says when a foot is down. */
const stepFree = (w: Walker, i: 0 | 1, g: Goal, s: Settings, out: FootEvent[]) => {
  const f = w.feet[i];
  f.heelRise = 0;
  if (f.planted) {
    if (holdOrLift(w, i, g, s, out)) {
      holdPlanted(f, w, i, s);
      return;
    }
    f.swingTime = s.stepTime;
  }
  const k = f.swingTime > 0 ? (w.t - f.swingStart) / f.swingTime : 1;
  if (g.down && k >= 1) {
    plantFoot(f, g.at.x, g.at.z, g.heading, w.t, w, i, s, out);
    holdPlanted(f, w, i, s);
    return;
  }
  swingTo(f, g, clamp01(k), f.step ? 0.07 : 0);
};

/**
 * Decide each foot for this frame (after `moveBody`) and set its `target`.
 * Footfalls and lifts are pushed onto `out`.
 */
export const stepFeet = (
  w: Walker,
  goals: readonly [Goal, Goal],
  s: Settings,
  out: FootEvent[],
): void => {
  const step = w.mode === "Gait" ? stepGait : stepFree;
  step(w, 0, goals[0], s, out);
  step(w, 1, goals[1], s, out);
};

/**
 * A foot swinging through a stride, over `swing` 0..1 of `time` seconds. Its
 * path is drawn relative to the moving body: from where it lifted (behind)
 * to where it lands (ahead), leaving the ground and meeting it again at
 * rest over the grass (slowing over the grass as it comes down; a cubic Hermite curve between). The height is the
 * animation's (a runner's heel kicks up behind) and a little clearance.
 */
const swingStride = (
  f: Foot,
  g: Goal,
  w: Walker,
  i: 0 | 1,
  swing: number,
  time: number,
  s: Settings,
) => {
  const land = landingOf(w, i, s, landing);
  const u = swing;
  const h00 = 2 * u ** 3 - 3 * u * u + 1;
  const h10 = u ** 3 - 2 * u * u + u;
  const h01 = -2 * u ** 3 + 3 * u * u;
  const h11 = u ** 3 - u * u;
  // Leaving the ground the foot is already on its way up and forward (the knee folding), so it
  // starts at a third of the body's speed back; it comes down to meet the ground nearly at rest.
  const mx = -w.vx * time;
  const mz = -w.vz * time;
  f.target.x = w.x + h00 * f.liftRel.x + h10 * mx * 0.35 + h01 * land.x + h11 * mx * 0.6;
  f.target.z = w.z + h00 * f.liftRel.z + h10 * mz * 0.35 + h01 * land.z + h11 * mz * 0.6;
  f.target.y =
    Math.max(
      0,
      (g.at.y + f.lift.y * (1 - smooth(u / 0.25))) * (1 - smooth((u - 0.75) / 0.25)),
      heelKickAt(w.speed) * Math.sin(Math.PI * Math.min(1, u / 0.9)) ** 0.7,
    ) *
      (1 - smooth((u - 0.88) / 0.12)) +
    // Carried clear of the grass through the swing, reaching down for it at the end.
    clearanceAt(w.speed) * smooth(u / 0.12) * (1 - smooth((u - 0.86) / 0.14));
  f.targetHeading = lerpAngle(
    g.heading + f.lift.heading * (1 - smooth(u)),
    land.heading,
    smooth(u),
  );
};

/** A foot stepping (Free mode): from where it lifted to where the animation has it, over `swing` 0..1. */
const swingTo = (f: Foot, g: Goal, swing: number, clearance: number) => {
  const k = smooth(swing);
  const carried = 1 - k;
  f.target.x = g.at.x + f.lift.x * carried;
  // As high as the animation lifts it, less the gap it lifted from at first.
  f.target.y = Math.max(
    0,
    g.at.y + f.lift.y * (1 - smooth(swing / 0.25)) + clearance * Math.sin(Math.PI * swing),
  );
  f.target.z = g.at.z + f.lift.z * carried;
  f.targetHeading = g.heading + f.lift.heading * carried;
};

/** A planted foot stays put; it pivots on its ball if the body turns too far from it. */
const holdPlanted = (f: Foot, w: Walker, i: 0 | 1, s: Settings) => {
  const wants = w.heading + (i === 0 ? s.toeOut : -s.toeOut);
  const d = angleDiff(wants, f.heading);
  if (Math.abs(d) > s.maxTwist) {
    const turn = d - Math.sign(d) * s.maxTwist;
    f.heading += turn;
    f.twist += Math.abs(turn);
  }
  f.target.x = f.at.x;
  f.target.y = 0;
  f.target.z = f.at.z;
  f.targetHeading = f.heading;
};
