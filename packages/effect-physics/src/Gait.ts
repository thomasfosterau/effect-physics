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
  (xCoord: number): number => {
    if (xCoord <= rows[0][0]) return rows[0][1];
    for (let index = 1; index < rows.length; index++) {
      const [x1, y1] = rows[index];
      if (xCoord <= x1) {
        const [x0, y0] = rows[index - 1];
        return y0 + ((y1 - y0) * (xCoord - x0)) / (x1 - x0);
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

const gradient = 9.81;
/** The furthest a foot is dragged over the ground before it lifts, metres. */
const MAX_DRAG = 0.35;
const frac = (xCoord: number) => xCoord - Math.floor(xCoord);
const clamp01 = (xCoord: number) => (xCoord < 0 ? 0 : xCoord > 1 ? 1 : xCoord);
const smooth = (xCoord: number) => {
  const clamp01Value = clamp01(xCoord);
  return clamp01Value * clamp01Value * (3 - 2 * clamp01Value);
};
/** The angle a − b, wrapped to (−π, π]. */
export const angleDiff = (left: number, right: number) => {
  let remainder = (left - right) % (2 * Math.PI);
  if (remainder > Math.PI) remainder -= 2 * Math.PI;
  if (remainder <= -Math.PI) remainder += 2 * Math.PI;
  return remainder;
};

const newFoot = (goal: Goal, time: number): Foot => ({
  planted: goal.down,
  at: { x: goal.at.x, z: goal.at.z },
  heading: goal.heading,
  since: time,
  slip: 0,
  twist: 0,
  lift: { x: 0, y: 0, z: 0, heading: 0 },
  liftRel: { x: 0, z: 0 },
  swingStart: time,
  swingTime: 0,
  step: false,
  target: { x: goal.at.x, y: goal.down ? 0 : goal.at.y, z: goal.at.z },
  targetHeading: goal.heading,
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
export const resetWalker = (walker: Walker, body: BodySample, goals: readonly [Goal, Goal]) => {
  Object.assign(walker, newWalker(body, goals));
};

/** A cycle point (0..1) of foot `i`: 0 is touchdown. */
export const cycleOf = (walker: Walker, index: 0 | 1) => frac(walker.phase - index * 0.5);

/**
 * Take in where the body is now: velocity, speed and, in Gait mode, how far
 * through the stride. Returns false if the body jumped (teleported) and the
 * walker should be reset.
 */
export const moveBody = (walker: Walker, body: BodySample, mode: Mode): boolean => {
  const dt = body.t - walker.t;
  const dx = body.x - walker.x;
  const dz = body.z - walker.z;
  walker.t = body.t;
  walker.x = body.x;
  walker.z = body.z;
  walker.heading = body.heading;
  if (dt <= 0) return true;
  if (dt > 0.5 || Math.hypot(dx, dz) > Math.max(1.5, 14 * dt)) return false;
  // Smoothed over about a tenth of a second: frame times jitter.
  const difference = 1 - Math.exp(-dt / 0.06);
  walker.vx += (dx / dt - walker.vx) * difference;
  walker.vz += (dz / dt - walker.vz) * difference;
  walker.speed = Math.hypot(walker.vx, walker.vz);
  if (mode === "Gait" && walker.mode !== "Gait") enterGait(walker);
  walker.mode = mode;
  if (mode === "Gait") walker.phase += cadenceAt(walker.speed) * dt;
  return true;
};

/**
 * Into a stride from standing: the foot further behind (along the way the
 * body is going) lifts first.
 */
const enterGait = (walker: Walker) => {
  const ux = walker.speed > 1e-3 ? walker.vx / walker.speed : Math.sin(walker.heading);
  const uz = walker.speed > 1e-3 ? walker.vz / walker.speed : Math.cos(walker.heading);
  const along = (foot: Foot) => (foot.target.x - walker.x) * ux + (foot.target.z - walker.z) * uz;
  const back: 0 | 1 = along(walker.feet[0]) <= along(walker.feet[1]) ? 0 : 1;
  const duty = dutyAt(walker.speed);
  // Foot `back` is at the end of its stance: its cycle point is the duty factor.
  walker.phase = duty + back * 0.5 - 1e-6;
  walker.feet[0].step = false;
  walker.feet[1].step = false;
};

/** Where foot `index` lands relative to the body as it lands (Gait mode), and its heading: into `out`. */
const landingOf = (walker: Walker, index: 0 | 1, settings: Settings, out: Landing): Landing => {
  const speed = walker.speed;
  const ux = speed > 1e-3 ? walker.vx / speed : Math.sin(walker.heading);
  const uz = speed > 1e-3 ? walker.vz / speed : Math.cos(walker.heading);
  // Ahead of the hip by about half the distance the body covers while the foot is down.
  // (A little under half: the body is over the foot a little before mid-stance, the leg pushing off behind.)
  const ahead = speed * contactTimeAt(speed) * 0.42;
  // Running feet land nearer the body's line than walking feet.
  const width = settings.halfWidth * (speed > 2.1 ? 0.55 : 1) * (index === 0 ? -1 : 1);
  // The body's right, for heading h, is (−cos h, sin h): forward is (sin h, cos h).
  out.x = ux * ahead - Math.cos(walker.heading) * width;
  out.z = uz * ahead + Math.sin(walker.heading) * width;
  out.heading = walker.heading + (index === 0 ? settings.toeOut : -settings.toeOut);
  return out;
};
interface Landing {
  x: number;
  z: number;
  heading: number;
}
const landing: Landing = { x: 0, z: 0, heading: 0 };

const lerpAngle = (first: number, second: number, position: number) =>
  first + angleDiff(second, first) * position;

const liftFoot = (
  foot: Foot,
  goal: Goal,
  time: number,
  walker: Walker,
  index: 0 | 1,
  out: FootEvent[],
) => {
  out.push({
    contact: "Up",
    foot: index,
    x: foot.at.x,
    z: foot.at.z,
    heading: foot.heading,
    t: time,
    speed: walker.speed,
    kind: foot.step ? "Step" : walker.mode === "Gait" ? kindAt(walker.speed) : "Step",
    vertical: 0,
    fx: 0,
    fz: 0,
    slip: foot.slip,
    twist: foot.twist,
  });
  foot.planted = false;
  foot.liftRel.x = foot.target.x - walker.x;
  foot.liftRel.z = foot.target.z - walker.z;
  foot.lift.x = foot.target.x - goal.at.x;
  foot.lift.y = foot.target.y - goal.at.y;
  foot.lift.z = foot.target.z - goal.at.z;
  foot.lift.heading = angleDiff(foot.targetHeading, goal.heading);
  foot.swingStart = time;
  foot.heelRise = 0;
};

const plantFoot = (
  foot: Foot,
  xCoord: number,
  zCoord: number,
  heading: number,
  time: number,
  walker: Walker,
  index: 0 | 1,
  settings: Settings,
  out: FootEvent[],
) => {
  const kind: GaitKind = foot.step || walker.mode === "Free" ? "Step" : kindAt(walker.speed);
  const weight = settings.mass * gradient;
  const vertical = weight * (kind === "Step" ? 1.1 : verticalLoadAt(walker.speed));
  const brake = weight * (kind === "Step" ? 0.1 : brakingLoadAt(walker.speed));
  // The ground pushes the foot back against the way the body goes; the foot pushes the ground forward.
  const ux = walker.speed > 1e-3 ? walker.vx / walker.speed : 0;
  const uz = walker.speed > 1e-3 ? walker.vz / walker.speed : 0;
  foot.planted = true;
  foot.at.x = xCoord;
  foot.at.z = zCoord;
  foot.heading = heading;
  foot.since = time;
  foot.slip = 0;
  foot.twist = 0;
  out.push({
    contact: "Down",
    foot: index,
    x: xCoord,
    z: zCoord,
    heading,
    t: time,
    speed: walker.speed,
    kind,
    vertical,
    fx: ux * brake,
    fz: uz * brake,
    slip: 0,
    twist: 0,
  });
  foot.step = false;
};

/**
 * Both feet off the ground (a leap, a bound): each planted foot lifts, and
 * lands again when the animation next puts it down (Free mode).
 */
export const takeOff = (walker: Walker, goals: readonly [Goal, Goal], out: FootEvent[]): void => {
  for (const index of [0, 1] as const) {
    const feetEntry = walker.feet[index];
    if (feetEntry.planted) liftFoot(feetEntry, goals[index], walker.t, walker, index, out);
    feetEntry.swingTime = 0;
    feetEntry.step = false;
    feetEntry.target.x = goals[index].at.x;
    feetEntry.target.y = goals[index].at.y;
    feetEntry.target.z = goals[index].at.z;
    feetEntry.targetHeading = goals[index].heading;
  }
};

/** A foot in `Gait` mode: the phase decides stance and swing. */
const stepGait = (
  walker: Walker,
  index: 0 | 1,
  goal: Goal,
  settings: Settings,
  out: FootEvent[],
) => {
  const feetEntry = walker.feet[index];
  const duty = dutyAt(walker.speed);
  let cycleOfValue = cycleOf(walker, index);
  if (
    feetEntry.planted &&
    cycleOfValue < duty &&
    Math.hypot(feetEntry.at.x - walker.x, feetEntry.at.z - walker.z) > settings.legLength * 0.65
  ) {
    // Left behind (the body sped up faster than the stride): this foot's stance ends now.
    walker.phase += duty - cycleOfValue;
    cycleOfValue = duty;
  }
  const inStance = cycleOfValue < duty;
  if (feetEntry.planted && !inStance) liftFoot(feetEntry, goal, walker.t, walker, index, out);
  if (!feetEntry.planted && !inStance) {
    const swing = clamp01((cycleOfValue - duty) / (1 - duty));
    swingStride(
      feetEntry,
      goal,
      walker,
      index,
      swing,
      (1 - duty) / cadenceAt(walker.speed),
      settings,
    );
    return;
  }
  // Touchdown: where it was drawn coming in to land.
  if (!feetEntry.planted)
    plantFoot(
      feetEntry,
      feetEntry.target.x,
      feetEntry.target.z,
      feetEntry.targetHeading,
      walker.t,
      walker,
      index,
      settings,
      out,
    );
  holdPlanted(feetEntry, walker, index, settings);
  // Toe-off: the heel rises over the last part of stance, the foot pivoting on its ball.
  feetEntry.heelRise = heelRiseAt(walker.speed) * smooth((cycleOfValue / duty - 0.55) / 0.45);
};

/**
 * Whether a planted foot the animation has moved on from can stay down:
 * within reach, or dragged a little after the body. Drags `foot` if so.
 */
const canHold = (
  walker: Walker,
  foot: Foot,
  goal: Goal,
  far: number,
  settings: Settings,
  otherDown: boolean,
) => {
  const drag = otherDown ? settings.reach : settings.dragReach;
  // (Only once the body has gone far enough past it that the leg couldn't hold it.)
  const behind = Math.hypot(foot.at.x - walker.x, foot.at.z - walker.z) > settings.legLength * 0.6;
  const excess = far - drag;
  if (excess <= 0 || !behind) return true;
  // A drag is a slide (as far as the body moves in a frame or two), not a jump, and only so long.
  if (excess >= 0.05 + walker.speed * 0.04 || foot.slip + excess > MAX_DRAG) return false;
  // Can't step (the other foot is up): the body drags it, as a thrower's or kicker's back foot is
  // dragged through the last stride. It slides over the ground to stay near the animation's.
  foot.at.x += ((goal.at.x - foot.at.x) * excess) / far;
  foot.at.z += ((goal.at.z - foot.at.z) * excess) / far;
  foot.slip += excess;
  return true;
};

/**
 * A planted foot in `Free` mode: holds, is dragged, or lifts to step after
 * the animation's. True if it stays planted this frame.
 */
const holdOrLift = (
  walker: Walker,
  index: 0 | 1,
  goal: Goal,
  settings: Settings,
  out: FootEvent[],
): boolean => {
  const feetEntry = walker.feet[index];
  const otherDown = walker.feet[1 - index].planted;
  const far = Math.hypot(goal.at.x - feetEntry.at.x, goal.at.z - feetEntry.at.z);
  const turned = Math.abs(angleDiff(goal.heading, feetEntry.heading));
  // Left behind with the other foot down: a settling step to where the animation has it.
  const settle = (far > settings.reach || turned > settings.maxTwist) && otherDown;
  if (goal.down && !settle && canHold(walker, feetEntry, goal, far, settings, otherDown))
    return true;
  liftFoot(feetEntry, goal, walker.t, walker, index, out);
  // Lifted while the animation still has it down: it steps after the body.
  feetEntry.step = goal.down;
  return false;
};

/** A foot in `Free` mode: the animation says when a foot is down. */
const stepFree = (
  walker: Walker,
  index: 0 | 1,
  goal: Goal,
  settings: Settings,
  out: FootEvent[],
) => {
  const feetEntry = walker.feet[index];
  feetEntry.heelRise = 0;
  if (feetEntry.planted) {
    if (holdOrLift(walker, index, goal, settings, out)) {
      holdPlanted(feetEntry, walker, index, settings);
      return;
    }
    feetEntry.swingTime = settings.stepTime;
  }
  const quotient =
    feetEntry.swingTime > 0 ? (walker.t - feetEntry.swingStart) / feetEntry.swingTime : 1;
  if (goal.down && quotient >= 1) {
    plantFoot(
      feetEntry,
      goal.at.x,
      goal.at.z,
      goal.heading,
      walker.t,
      walker,
      index,
      settings,
      out,
    );
    holdPlanted(feetEntry, walker, index, settings);
    return;
  }
  swingTo(feetEntry, goal, clamp01(quotient), feetEntry.step ? 0.07 : 0);
};

/**
 * Decide each foot for this frame (after `moveBody`) and set its `target`.
 * Footfalls and lifts are pushed onto `out`.
 */
export const stepFeet = (
  walker: Walker,
  goals: readonly [Goal, Goal],
  settings: Settings,
  out: FootEvent[],
): void => {
  const step = walker.mode === "Gait" ? stepGait : stepFree;
  step(walker, 0, goals[0], settings, out);
  step(walker, 1, goals[1], settings, out);
};

/**
 * A foot swinging through a stride, over `swing` 0..1 of `time` seconds. Its
 * path is drawn relative to the moving body: from where it lifted (behind)
 * to where it lands (ahead), leaving the ground and meeting it again at
 * rest over the grass (slowing over the grass as it comes down; a cubic Hermite curve between). The height is the
 * animation's (a runner's heel kicks up behind) and a little clearance.
 */
const swingStride = (
  foot: Foot,
  goal: Goal,
  walker: Walker,
  index: 0 | 1,
  swing: number,
  time: number,
  settings: Settings,
) => {
  const land = landingOf(walker, index, settings, landing);
  const currentSwing = swing;
  const h00 = 2 * currentSwing ** 3 - 3 * currentSwing * currentSwing + 1;
  const h10 = currentSwing ** 3 - 2 * currentSwing * currentSwing + currentSwing;
  const h01 = -2 * currentSwing ** 3 + 3 * currentSwing * currentSwing;
  const h11 = currentSwing ** 3 - currentSwing * currentSwing;
  // Leaving the ground the foot is already on its way up and forward (the knee folding), so it
  // starts at a third of the body's speed back; it comes down to meet the ground nearly at rest.
  const mx = -walker.vx * time;
  const mz = -walker.vz * time;
  foot.target.x = walker.x + h00 * foot.liftRel.x + h10 * mx * 0.35 + h01 * land.x + h11 * mx * 0.6;
  foot.target.z = walker.z + h00 * foot.liftRel.z + h10 * mz * 0.35 + h01 * land.z + h11 * mz * 0.6;
  foot.target.y =
    Math.max(
      0,
      (goal.at.y + foot.lift.y * (1 - smooth(currentSwing / 0.25))) *
        (1 - smooth((currentSwing - 0.75) / 0.25)),
      heelKickAt(walker.speed) * Math.sin(Math.PI * Math.min(1, currentSwing / 0.9)) ** 0.7,
    ) *
      (1 - smooth((currentSwing - 0.88) / 0.12)) +
    // Carried clear of the grass through the swing, reaching down for it at the end.
    clearanceAt(walker.speed) *
      smooth(currentSwing / 0.12) *
      (1 - smooth((currentSwing - 0.86) / 0.14));
  foot.targetHeading = lerpAngle(
    goal.heading + foot.lift.heading * (1 - smooth(currentSwing)),
    land.heading,
    smooth(currentSwing),
  );
};

/** A foot stepping (Free mode): from where it lifted to where the animation has it, over `swing` 0..1. */
const swingTo = (foot: Foot, goal: Goal, swing: number, clearance: number) => {
  const position = smooth(swing);
  const carried = 1 - position;
  foot.target.x = goal.at.x + foot.lift.x * carried;
  // As high as the animation lifts it, less the gap it lifted from at first.
  foot.target.y = Math.max(
    0,
    goal.at.y + foot.lift.y * (1 - smooth(swing / 0.25)) + clearance * Math.sin(Math.PI * swing),
  );
  foot.target.z = goal.at.z + foot.lift.z * carried;
  foot.targetHeading = goal.heading + foot.lift.heading * carried;
};

/** A planted foot stays put; it pivots on its ball if the body turns too far from it. */
const holdPlanted = (foot: Foot, walker: Walker, index: 0 | 1, settings: Settings) => {
  const wants = walker.heading + (index === 0 ? settings.toeOut : -settings.toeOut);
  const angleDiffValue = angleDiff(wants, foot.heading);
  if (Math.abs(angleDiffValue) > settings.maxTwist) {
    const turn = angleDiffValue - Math.sign(angleDiffValue) * settings.maxTwist;
    foot.heading += turn;
    foot.twist += Math.abs(turn);
  }
  foot.target.x = foot.at.x;
  foot.target.y = 0;
  foot.target.z = foot.at.z;
  foot.targetHeading = foot.heading;
};
