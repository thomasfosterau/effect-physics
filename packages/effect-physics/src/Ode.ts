/**
 * Ordinary differential equation integrators over state stored in typed
 * arrays. A `System` owns its scratch arrays, so every step writes into
 * caller-owned storage and allocates nothing.
 */
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import type { Floats, ReadonlyFloats } from "./Floats.ts";

/** Writes `dy/dt` at time `t` and state `y` into `out`. */
export type Derivative = (out: Floats, y: ReadonlyFloats, t: number) => void;

/** Writes the acceleration at time `t`, position `x` and velocity `v` into `out`. */
export type Acceleration = (out: Floats, x: ReadonlyFloats, v: ReadonlyFloats, t: number) => void;

/** A first-order system `dy/dt = f(t, y)` of `dimension` equations, with the scratch its steps use. */
export interface System {
  readonly f: Derivative;
  readonly dimension: number;
  /** Stage derivatives and stage state, reused by every step. */
  readonly k: ReadonlyArray<Float64Array>;
  readonly stage: Float64Array;
  /**
   * The Dormand–Prince step's time, step, tolerances and error estimate,
   * passed through here rather than as arguments, which V8 would box.
   */
  readonly scalars: Float64Array;
}

/** A second-order system `d²x/dt² = a(t, x, v)` of `dimension` coordinates. */
export interface SecondOrderSystem {
  readonly acceleration: Acceleration;
  readonly dimension: number;
  readonly a: Float64Array;
}

/** A first-order system with preallocated scratch. */
export const make = (f: Derivative, dimension: number): System => ({
  f,
  dimension,
  k: Array.from({ length: 7 }, () => new Float64Array(dimension)),
  stage: new Float64Array(dimension),
  scalars: new Float64Array(5),
});

/** A second-order system with preallocated scratch, for `semiImplicitEuler`. */
export const makeSecondOrder = (
  acceleration: Acceleration,
  dimension: number,
): SecondOrderSystem => ({
  acceleration,
  dimension,
  a: new Float64Array(dimension),
});

/**
 * The first-order form of a second-order system, over the state
 * `[x₀ … xₙ₋₁, v₀ … vₙ₋₁]`, so `rk4` and `rk45` can integrate positions and
 * velocities together.
 */
export const fromSecondOrder = (acceleration: Acceleration, dimension: number): System => {
  const state = new Float64Array(2 * dimension);
  const x = state.subarray(0, dimension);
  const v = state.subarray(dimension);
  const a = new Float64Array(dimension);
  return make((out, y, t) => {
    for (let i = 0; i < 2 * dimension; i++) state[i] = y[i];
    acceleration(a, x, v, t);
    for (let i = 0; i < dimension; i++) {
      out[i] = v[i];
      out[dimension + i] = a[i];
    }
  }, 2 * dimension);
};

/** One explicit (forward) Euler step: `out = y + dt·f(t, y)`. First order; for reference and tests. */
export const euler = (
  out: Floats,
  system: System,
  y: ReadonlyFloats,
  t: number,
  dt: number,
): Floats => {
  const n = system.dimension;
  const k1 = system.k[0];
  system.f(k1, y, t);
  for (let i = 0; i < n; i++) out[i] = y[i] + dt * k1[i];
  return out;
};

/**
 * One semi-implicit (symplectic) Euler step, in place: `v += a(t, x, v)·dt`,
 * then `x += v·dt` with the new velocity. First order, but it keeps the
 * energy of an oscillating system bounded, which is why game physics uses it.
 */
export const semiImplicitEuler = (
  x: Floats,
  v: Floats,
  system: SecondOrderSystem,
  t: number,
  dt: number,
): void => {
  const n = system.dimension;
  const a = system.a;
  system.acceleration(a, x, v, t);
  for (let i = 0; i < n; i++) {
    v[i] += a[i] * dt;
    x[i] += v[i] * dt;
  }
};

/** One classical fourth-order Runge–Kutta step. `out` may be `y`. */
export const rk4 = (
  out: Floats,
  system: System,
  y: ReadonlyFloats,
  t: number,
  dt: number,
): Floats => {
  const { dimension: n, f, k, stage } = system;
  const k1 = k[0];
  const k2 = k[1];
  const k3 = k[2];
  const k4 = k[3];
  const h2 = dt / 2;
  f(k1, y, t);
  for (let i = 0; i < n; i++) stage[i] = y[i] + h2 * k1[i];
  f(k2, stage, t + h2);
  for (let i = 0; i < n; i++) stage[i] = y[i] + h2 * k2[i];
  f(k3, stage, t + h2);
  for (let i = 0; i < n; i++) stage[i] = y[i] + dt * k3[i];
  f(k4, stage, t + dt);
  const h6 = dt / 6;
  for (let i = 0; i < n; i++) out[i] = y[i] + h6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
  return out;
};

// Dormand–Prince 5(4) tableau.
const A21 = 1 / 5;
const A31 = 3 / 40;
const A32 = 9 / 40;
const A41 = 44 / 45;
const A42 = -56 / 15;
const A43 = 32 / 9;
const A51 = 19372 / 6561;
const A52 = -25360 / 2187;
const A53 = 64448 / 6561;
const A54 = -212 / 729;
const A61 = 9017 / 3168;
const A62 = -355 / 33;
const A63 = 46732 / 5247;
const A64 = 49 / 176;
const A65 = -5103 / 18656;
const B1 = 35 / 384;
const B3 = 500 / 1113;
const B4 = 125 / 192;
const B5 = -2187 / 6784;
const B6 = 11 / 84;
// Fifth- minus fourth-order weights: the local error estimate.
const E1 = 71 / 57600;
const E3 = -71 / 16695;
const E4 = 71 / 1920;
const E5 = -17253 / 339200;
const E6 = 22 / 525;
const E7 = -1 / 40;

// With only a relative tolerance, an exact zero component has zero scale.
const normalizedError = (error: number, scale: number): number =>
  error === 0 && scale === 0 ? 0 : error / scale;

/**
 * One Dormand–Prince step from `y` (with `k[0]` already holding `f(t, y)`),
 * leaving the fifth-order solution in `system.stage` and `f(t + dt, stage)`
 * in `k[6]`, and the RMS of the local error over `atol + rtol·|y|` in
 * `system.error`.
 */
const dormandPrince = (system: System, y: ReadonlyFloats): void => {
  const { dimension: n, f, k, stage, scalars } = system;
  const t = scalars[0];
  const dt = scalars[1];
  const rtol = scalars[2];
  const atol = scalars[3];
  const k1 = k[0];
  const k2 = k[1];
  const k3 = k[2];
  const k4 = k[3];
  const k5 = k[4];
  const k6 = k[5];
  const k7 = k[6];
  for (let i = 0; i < n; i++) stage[i] = y[i] + dt * A21 * k1[i];
  f(k2, stage, t + dt / 5);
  for (let i = 0; i < n; i++) stage[i] = y[i] + dt * (A31 * k1[i] + A32 * k2[i]);
  f(k3, stage, t + (3 * dt) / 10);
  for (let i = 0; i < n; i++) stage[i] = y[i] + dt * (A41 * k1[i] + A42 * k2[i] + A43 * k3[i]);
  f(k4, stage, t + (4 * dt) / 5);
  for (let i = 0; i < n; i++)
    stage[i] = y[i] + dt * (A51 * k1[i] + A52 * k2[i] + A53 * k3[i] + A54 * k4[i]);
  f(k5, stage, t + (8 * dt) / 9);
  for (let i = 0; i < n; i++)
    stage[i] = y[i] + dt * (A61 * k1[i] + A62 * k2[i] + A63 * k3[i] + A64 * k4[i] + A65 * k5[i]);
  f(k6, stage, t + dt);
  for (let i = 0; i < n; i++)
    stage[i] = y[i] + dt * (B1 * k1[i] + B3 * k3[i] + B4 * k4[i] + B5 * k5[i] + B6 * k6[i]);
  f(k7, stage, t + dt);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const error =
      dt * (E1 * k1[i] + E3 * k3[i] + E4 * k4[i] + E5 * k5[i] + E6 * k6[i] + E7 * k7[i]);
    const scale = atol + rtol * Math.max(Math.abs(y[i]), Math.abs(stage[i]));
    sum += normalizedError(error, scale) ** 2;
  }
  scalars[4] = n === 0 ? 0 : Math.sqrt(sum / n);
};

/**
 * One Dormand–Prince 5(4) step of fixed size: writes the fifth-order solution
 * into `out` (which may be `y`) and returns the local error estimate, scaled
 * so that 1 means "at the tolerance".
 */
export const rk45Step = (
  out: Floats,
  system: System,
  y: ReadonlyFloats,
  t: number,
  dt: number,
  tolerance: Tolerance = {},
): number => {
  system.f(system.k[0], y, t);
  const scalars = system.scalars;
  scalars[0] = t;
  scalars[1] = dt;
  scalars[2] = tolerance.rtol ?? 1e-6;
  scalars[3] = tolerance.atol ?? 1e-9;
  dormandPrince(system, y);
  for (let i = 0; i < system.dimension; i++) out[i] = system.stage[i];
  return scalars[4];
};

/** Relative and absolute error tolerances, per component: `atol + rtol·|y|`. */
export interface Tolerance {
  /** Relative tolerance (`1e-6` unless stated). */
  readonly rtol?: number;
  /** Absolute tolerance (`1e-9` unless stated). */
  readonly atol?: number;
}

/** Options for `rk45`. */
export interface Rk45Options extends Tolerance {
  /** The first step to try (a hundredth of the interval unless stated). */
  readonly initialStep?: number;
  /** The largest step allowed (the whole interval unless stated). */
  readonly maxStep?: number;
  /** Fails rather than take a step smaller than this (`1e-12` of the interval unless stated). */
  readonly minStep?: number;
  /** Fails after this many attempted steps (`100000` unless stated). */
  readonly maxSteps?: number;
  /**
   * Called after each accepted step with the time and state reached. Return
   * `false` to stop there, as at an event such as a ball reaching the ground.
   */
  readonly onStep?: (t: number, y: ReadonlyFloats) => boolean | void;
}

/** What an `rk45` run did. */
export interface Rk45Stats {
  /** The time reached: `t1`, or earlier if `onStep` stopped the run. */
  readonly t: number;
  readonly accepted: number;
  readonly rejected: number;
  /** The step size the controller would take next. */
  readonly step: number;
}

/** An `rk45` run could not meet its tolerance within the step limits. */
export class Rk45Error extends Schema.TaggedError<Rk45Error, { readonly brand: unique symbol }>()(
  "Rk45Error",
  {
    /** `"StepTooSmall"` when the step needed shrank below `minStep`; `"TooManySteps"` past `maxSteps`. */
    reason: Schema.Literals(["StepTooSmall", "TooManySteps"]),
    /** The time reached; the state passed in holds the solution there. */
    t: Schema.Finite,
  },
) {}

/** How much to scale the step after one with this scaled error: Hairer's controller, safety 0.9, within [0.2, 5]. */
const stepFactor = (error: number): number => {
  if (!Number.isFinite(error)) return 0.2;
  return error === 0 ? 5 : Math.min(5, Math.max(0.2, 0.9 * error ** -0.2));
};

const trialError = (system: System, float32: boolean): number => {
  const { dimension, stage, scalars } = system;
  const error = scalars[4];
  if (!(error <= 1)) return error;
  // A finite error can hide an infinite stage (infinite scale) or overflow on a float32 write.
  for (let i = 0; i < dimension; i++) {
    if (!Number.isFinite(float32 ? Math.fround(stage[i]) : stage[i])) return Infinity;
  }
  return error;
};

/** Makes `stage` the new state and `k[6]` the next step's `k[0]` (first same as last). */
const accept = (y: Floats, system: System): void => {
  const { k, stage } = system;
  const k1 = k[0];
  const k7 = k[6];
  for (let i = 0; i < system.dimension; i++) {
    y[i] = stage[i];
    k1[i] = k7[i];
  }
};

const stepSize = (fallback: number, step?: number): number => {
  if (step === undefined) return fallback;
  if (!Number.isFinite(step) || step <= 0)
    throw new RangeError("Step sizes must be positive and finite");
  return step;
};

const validTolerances = (rtol: number, atol: number): boolean =>
  Number.isFinite(rtol) &&
  Number.isFinite(atol) &&
  rtol >= 0 &&
  atol >= 0 &&
  (rtol > 0 || atol > 0);

const settings = (options: Rk45Options, span: number) => {
  const { rtol = 1e-6, atol = 1e-9, maxSteps = 100_000 } = options;
  if (!Number.isFinite(span)) throw new RangeError("The integration interval must be finite");
  if (!validTolerances(rtol, atol))
    throw new RangeError("rtol and atol must be finite, non-negative and not both zero");
  if (!Number.isInteger(maxSteps) || maxSteps < 1)
    throw new RangeError("maxSteps must be a positive integer");

  const maxStep = stepSize(span, options.maxStep);
  return {
    rtol,
    atol,
    maxStep,
    minStep: stepSize(span * 1e-12, options.minStep),
    maxSteps,
    initialStep: Math.min(stepSize(span / 100, options.initialStep), maxStep),
  };
};

/**
 * Integrates `y` in place from `t0` to `t1` (either direction) with adaptive
 * Dormand–Prince 5(4) steps, the method of MATLAB's `ode45` and SciPy's
 * `RK45`: first-same-as-last, with a step controller that keeps each step's
 * local error within `atol + rtol·|y|`. A non-finite error or a solution that
 * would overflow `y` rejects the step, leaving `y` at the last accepted time.
 *
 * @throws RangeError for invalid inputs. The interval must be finite.
 * Tolerances must be finite, non-negative and not both zero. Supplied step
 * sizes must be positive and finite, and `maxSteps` a positive integer.
 */
export const rk45 = (
  y: Floats,
  system: System,
  t0: number,
  t1: number,
  options: Rk45Options = {},
): Result.Result<Rk45Stats, Rk45Error> => {
  const interval = t1 - t0;
  const span = Math.abs(interval);
  const direction = Math.sign(interval);
  const { rtol, atol, maxStep, minStep, maxSteps, initialStep } = settings(options, span);
  if (span === 0) return Result.succeed({ t: t0, accepted: 0, rejected: 0, step: initialStep });
  const scalars = system.scalars;
  const float32 = y instanceof Float32Array;
  let h = initialStep;
  let t = t0;
  let accepted = 0;
  let rejected = 0;
  system.f(system.k[0], y, t);
  scalars[2] = rtol;
  scalars[3] = atol;
  while (direction * (t1 - t) > 0) {
    if (accepted + rejected >= maxSteps)
      return Result.fail(new Rk45Error({ reason: "TooManySteps", t }));
    const remaining = Math.abs(t1 - t);
    const size = Math.min(h, remaining);
    const dt = direction * size;
    scalars[0] = t;
    scalars[1] = dt;
    dormandPrince(system, y);
    const error = trialError(system, float32);
    h = Math.min(maxStep, size * stepFactor(error));
    if (!(error <= 1)) {
      rejected++;
      if (h < minStep) return Result.fail(new Rk45Error({ reason: "StepTooSmall", t }));
      continue;
    }
    t = size === remaining ? t1 : t + dt;
    accepted++;
    accept(y, system);
    if (options.onStep?.(t, y) === false) break;
  }
  return Result.succeed({ t, accepted, rejected, step: h });
};
