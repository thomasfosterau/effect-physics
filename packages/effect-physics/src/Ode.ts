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
export const make = (derivative: Derivative, dimension: number): System => ({
  f: derivative,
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
  const firstSubarrayResult = state.subarray(0, dimension);
  const secondSubarrayResult = state.subarray(dimension);
  const value = new Float64Array(dimension);
  return make((out, outputs, time) => {
    for (let index = 0; index < 2 * dimension; index++) state[index] = outputs[index];
    acceleration(value, firstSubarrayResult, secondSubarrayResult, time);
    for (let index = 0; index < dimension; index++) {
      out[index] = secondSubarrayResult[index];
      out[dimension + index] = value[index];
    }
  }, 2 * dimension);
};

/** One explicit (forward) Euler step: `out = y + dt·f(t, y)`. First order; for reference and tests. */
export const euler = (
  out: Floats,
  system: System,
  outputs: ReadonlyFloats,
  time: number,
  dt: number,
): Floats => {
  const dimension = system.dimension;
  const k1 = system.k[0];
  system.f(k1, outputs, time);
  for (let index = 0; index < dimension; index++) out[index] = outputs[index] + dt * k1[index];
  return out;
};

/**
 * One semi-implicit (symplectic) Euler step, in place: `v += a(t, x, v)·dt`,
 * then `x += v·dt` with the new velocity. First order, but it keeps the
 * energy of an oscillating system bounded, which is why game physics uses it.
 */
export const semiImplicitEuler = (
  inputs: Floats,
  vector: Floats,
  system: SecondOrderSystem,
  time: number,
  dt: number,
): void => {
  const dimension = system.dimension;
  const systemA = system.a;
  system.acceleration(systemA, inputs, vector, time);
  for (let index = 0; index < dimension; index++) {
    vector[index] += systemA[index] * dt;
    inputs[index] += vector[index] * dt;
  }
};

/** One classical fourth-order Runge–Kutta step. `out` may be `outputs`. */
export const rk4 = (
  out: Floats,
  system: System,
  outputs: ReadonlyFloats,
  time: number,
  dt: number,
): Floats => {
  const { dimension, f: derivative, k: keys, stage } = system;
  const k1 = keys[0];
  const k2 = keys[1];
  const k3 = keys[2];
  const k4 = keys[3];
  const h2 = dt / 2;
  derivative(k1, outputs, time);
  for (let index = 0; index < dimension; index++) stage[index] = outputs[index] + h2 * k1[index];
  derivative(k2, stage, time + h2);
  for (let index = 0; index < dimension; index++) stage[index] = outputs[index] + h2 * k2[index];
  derivative(k3, stage, time + h2);
  for (let index = 0; index < dimension; index++) stage[index] = outputs[index] + dt * k3[index];
  derivative(k4, stage, time + dt);
  const h6 = dt / 6;
  for (let index = 0; index < dimension; index++)
    out[index] = outputs[index] + h6 * (k1[index] + 2 * k2[index] + 2 * k3[index] + k4[index]);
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

/**
 * One Dormand–Prince step from `outputs` (with `k[0]` already holding `f(t, y)`),
 * leaving the fifth-order solution in `system.stage` and `f(t + dt, stage)`
 * in `k[6]`, and the RMS of the local error over `atol + rtol·|y|` in
 * `system.error`.
 */
const dormandPrince = (system: System, outputs: ReadonlyFloats): void => {
  const { dimension, f: derivative, k: keys, stage, scalars } = system;
  const scalar = scalars[0];
  const dt = scalars[1];
  const rtol = scalars[2];
  const atol = scalars[3];
  const k1 = keys[0];
  const k2 = keys[1];
  const k3 = keys[2];
  const k4 = keys[3];
  const k5 = keys[4];
  const k6 = keys[5];
  const k7 = keys[6];
  for (let index = 0; index < dimension; index++)
    stage[index] = outputs[index] + dt * A21 * k1[index];
  derivative(k2, stage, scalar + dt / 5);
  for (let index = 0; index < dimension; index++)
    stage[index] = outputs[index] + dt * (A31 * k1[index] + A32 * k2[index]);
  derivative(k3, stage, scalar + (3 * dt) / 10);
  for (let index = 0; index < dimension; index++)
    stage[index] = outputs[index] + dt * (A41 * k1[index] + A42 * k2[index] + A43 * k3[index]);
  derivative(k4, stage, scalar + (4 * dt) / 5);
  for (let index = 0; index < dimension; index++)
    stage[index] =
      outputs[index] + dt * (A51 * k1[index] + A52 * k2[index] + A53 * k3[index] + A54 * k4[index]);
  derivative(k5, stage, scalar + (8 * dt) / 9);
  for (let index = 0; index < dimension; index++)
    stage[index] =
      outputs[index] +
      dt *
        (A61 * k1[index] + A62 * k2[index] + A63 * k3[index] + A64 * k4[index] + A65 * k5[index]);
  derivative(k6, stage, scalar + dt);
  for (let index = 0; index < dimension; index++)
    stage[index] =
      outputs[index] +
      dt * (B1 * k1[index] + B3 * k3[index] + B4 * k4[index] + B5 * k5[index] + B6 * k6[index]);
  derivative(k7, stage, scalar + dt);
  let sum = 0;
  for (let index = 0; index < dimension; index++) {
    const error =
      dt *
      (E1 * k1[index] +
        E3 * k3[index] +
        E4 * k4[index] +
        E5 * k5[index] +
        E6 * k6[index] +
        E7 * k7[index]);
    const scale = atol + rtol * Math.max(Math.abs(outputs[index]), Math.abs(stage[index]));
    sum += (error / scale) ** 2;
  }
  scalars[4] = dimension === 0 ? 0 : Math.sqrt(sum / dimension);
};

/**
 * One Dormand–Prince 5(4) step of fixed size: writes the fifth-order solution
 * into `out` (which may be `outputs`) and returns the local error estimate, scaled
 * so that 1 means "at the tolerance".
 */
export const rk45Step = (
  out: Floats,
  system: System,
  outputs: ReadonlyFloats,
  time: number,
  dt: number,
  tolerance: Tolerance = {},
): number => {
  system.f(system.k[0], outputs, time);
  const scalars = system.scalars;
  scalars[0] = time;
  scalars[1] = dt;
  scalars[2] = tolerance.rtol ?? 1e-6;
  scalars[3] = tolerance.atol ?? 1e-9;
  dormandPrince(system, outputs);
  for (let index = 0; index < system.dimension; index++) out[index] = system.stage[index];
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
const stepFactor = (error: number): number =>
  error === 0 ? 5 : Math.min(5, Math.max(0.2, 0.9 * error ** -0.2));

/** Makes `stage` the new state and `k[6]` the next step's `k[0]` (first same as last). */
const accept = (outputs: Floats, system: System): void => {
  const { k: keys, stage } = system;
  const k1 = keys[0];
  const k7 = keys[6];
  for (let index = 0; index < system.dimension; index++) {
    outputs[index] = stage[index];
    k1[index] = k7[index];
  }
};

const settings = (options: Rk45Options, span: number) => {
  const maxStep = options.maxStep ?? span;
  return {
    rtol: options.rtol ?? 1e-6,
    atol: options.atol ?? 1e-9,
    maxStep,
    minStep: options.minStep ?? span * 1e-12,
    maxSteps: options.maxSteps ?? 100_000,
    initialStep: Math.min(options.initialStep ?? span / 100, maxStep),
  };
};

/**
 * Integrates `outputs` in place from `t0` to `t1` (either direction) with adaptive
 * Dormand–Prince 5(4) steps, the method of MATLAB's `ode45` and SciPy's
 * `RK45`: first-same-as-last, with a step controller that keeps each step's
 * local error within `atol + rtol·|y|`.
 */
export const rk45 = (
  outputs: Floats,
  system: System,
  t0: number,
  t1: number,
  options: Rk45Options = {},
): Result.Result<Rk45Stats, Rk45Error> => {
  const span = Math.abs(t1 - t0);
  const direction = t1 >= t0 ? 1 : -1;
  const { rtol, atol, maxStep, minStep, maxSteps, initialStep } = settings(options, span);
  const scalars = system.scalars;
  let currentInitialStep = initialStep;
  let currentT0 = t0;
  let accepted = 0;
  let rejected = 0;
  system.f(system.k[0], outputs, currentT0);
  scalars[2] = rtol;
  scalars[3] = atol;
  while (direction * (t1 - currentT0) > 0) {
    if (accepted + rejected >= maxSteps)
      return Result.fail(new Rk45Error({ reason: "TooManySteps", t: currentT0 }));
    const remaining = Math.abs(t1 - currentT0);
    const last = currentInitialStep >= remaining;
    const dt = direction * (last ? remaining : currentInitialStep);
    scalars[0] = currentT0;
    scalars[1] = dt;
    dormandPrince(system, outputs);
    const error = scalars[4];
    currentInitialStep = Math.min(maxStep, Math.abs(dt) * stepFactor(error));
    if (error > 1) {
      rejected++;
      if (currentInitialStep < minStep)
        return Result.fail(new Rk45Error({ reason: "StepTooSmall", t: currentT0 }));
      continue;
    }
    currentT0 = last ? t1 : currentT0 + dt;
    accepted++;
    accept(outputs, system);
    if (options.onStep?.(currentT0, outputs) === false) break;
  }
  return Result.succeed({ t: currentT0, accepted, rejected, step: currentInitialStep });
};
