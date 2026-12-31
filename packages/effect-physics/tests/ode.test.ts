import { assert, describe, it } from "@effect/vitest";
import * as Result from "effect/Result";
import * as Ode from "../src/Ode.ts";

const succeed = <A, E>(result: Result.Result<A, E>): A =>
  Result.getOrElse(result, (error) => assert.fail(String(error)));

// x'' = −x, with x(0) = 1, v(0) = 0: x(t) = cos t, v(t) = −sin t.
const oscillator = Ode.make((out, outputs) => {
  out[0] = outputs[1];
  out[1] = -outputs[0];
}, 2);

// A projectile with linear drag k: v' = −k·v − g ĵ, solved in closed form.
const position = 0.4;
const gain = 9.81;
const projectile = Ode.fromSecondOrder((value, _x, vector) => {
  value[0] = -position * vector[0];
  value[1] = -position * vector[1] - gain;
}, 2);
const exactProjectile = (time: number, vx: number, vy: number) => {
  const decay = Math.exp(-position * time);
  return [
    (vx / position) * (1 - decay),
    ((vy + gain / position) / position) * (1 - decay) - (gain / position) * time,
    vx * decay,
    (vy + gain / position) * decay - gain / position,
  ];
};

const maxError = (left: ArrayLike<number>, right: ArrayLike<number>) => {
  let max = 0;
  for (let index = 0; index < right.length; index++)
    max = Math.max(max, Math.abs(left[index] - right[index]));
  return max;
};

describe("rk4", () => {
  it("is fourth order: halving the step cuts the error about sixteenfold", () => {
    const error = (steps: number) => {
      const outputs = new Float64Array([1, 0]);
      const dt = 2 / steps;
      for (let index = 0; index < steps; index++)
        Ode.rk4(outputs, oscillator, outputs, index * dt, dt);
      return maxError(outputs, [Math.cos(2), -Math.sin(2)]);
    };
    const ratio = error(50) / error(100);
    assert.isTrue(ratio > 14 && ratio < 18, `ratio ${ratio}`);
  });

  it("writes into a separate out without touching the state", () => {
    const yCoord = [1, 0];
    const out = new Float32Array(2);
    Ode.rk4(out, oscillator, yCoord, 0, 0.1);
    assert.deepStrictEqual(yCoord, [1, 0]);
    assert.isTrue(Math.abs(out[0] - Math.cos(0.1)) < 1e-6);
  });
});

describe("euler", () => {
  it("is first order", () => {
    const error = (steps: number) => {
      const outputs = new Float64Array([1, 0]);
      const dt = 1 / steps;
      for (let index = 0; index < steps; index++)
        Ode.euler(outputs, oscillator, outputs, index * dt, dt);
      return maxError(outputs, [Math.cos(1), -Math.sin(1)]);
    };
    const ratio = error(1000) / error(2000);
    assert.isTrue(ratio > 1.9 && ratio < 2.1, `ratio ${ratio}`);
  });
});

describe("semiImplicitEuler", () => {
  it("keeps an oscillator's energy bounded where explicit Euler gains it", () => {
    const spring = Ode.makeSecondOrder((value, inputs) => {
      value[0] = -inputs[0];
    }, 1);
    const xCoord = [1];
    const vCoord = [0];
    const outputs = new Float64Array([1, 0]);
    const dt = 0.05;
    for (let index = 0; index < 20_000; index++) {
      Ode.semiImplicitEuler(xCoord, vCoord, spring, index * dt, dt);
      Ode.euler(outputs, oscillator, outputs, index * dt, dt);
    }
    const energy = (left: number, right: number) => (left * left + right * right) / 2;
    assert.isTrue(Math.abs(energy(xCoord[0], vCoord[0]) - 0.5) < 0.02);
    assert.isTrue(energy(outputs[0], outputs[1]) > 10);
  });
});

describe("rk45", () => {
  it("meets its tolerance on the harmonic oscillator over many periods", () => {
    const outputs = new Float64Array([1, 0]);
    const stats = succeed(
      Ode.rk45(outputs, oscillator, 0, 20 * Math.PI, { rtol: 1e-9, atol: 1e-12 }),
    );
    assert.strictEqual(stats.t, 20 * Math.PI);
    assert.isTrue(maxError(outputs, [1, 0]) < 1e-7, `error ${maxError(outputs, [1, 0])}`);
  });

  it("meets its tolerance on a projectile with drag", () => {
    for (const rtol of [1e-4, 1e-7, 1e-10]) {
      const outputs = new Float64Array([0, 0, 30, 20]);
      succeed(Ode.rk45(outputs, projectile, 0, 4, { rtol, atol: rtol * 1e-3 }));
      const error = maxError(outputs, exactProjectile(4, 30, 20));
      // Global error accumulates over steps; it stays within a small multiple of the tolerance.
      assert.isTrue(error < 100 * rtol, `rtol ${rtol}: error ${error}`);
    }
  });

  it("takes fewer steps for a looser tolerance", () => {
    const steps = (rtol: number) => {
      const outputs = new Float64Array([1, 0]);
      return succeed(Ode.rk45(outputs, oscillator, 0, 10, { rtol, atol: rtol })).accepted;
    };
    assert.isTrue(steps(1e-3) < steps(1e-9));
  });

  it("integrates backwards in time", () => {
    const outputs = new Float64Array([Math.cos(3), -Math.sin(3)]);
    succeed(Ode.rk45(outputs, oscillator, 3, 0, { rtol: 1e-10, atol: 1e-12 }));
    assert.isTrue(maxError(outputs, [1, 0]) < 1e-8);
  });

  it("stops where onStep says, as at a ball reaching the ground", () => {
    const outputs = new Float64Array([0, 0, 30, 20]);
    const stats = succeed(
      Ode.rk45(outputs, projectile, 0, 100, {
        maxStep: 0.01,
        onStep: (_t, scale) => scale[1] >= 0,
      }),
    );
    assert.isTrue(stats.t < 100 && outputs[1] < 0 && outputs[1] > -0.5);
  });

  it("fails when the step it needs shrinks below the minimum", () => {
    // y' = y², y(0) = 1 blows up at t = 1.
    const blowUp = Ode.make((out, outputs) => {
      out[0] = outputs[0] * outputs[0];
    }, 1);
    const result = Ode.rk45([1], blowUp, 0, 2, { minStep: 1e-6 });
    assert.isTrue(Result.isFailure(result));
    if (Result.isFailure(result)) {
      assert.strictEqual(result.failure.reason, "StepTooSmall");
      assert.isTrue(Math.abs(result.failure.t - 1) < 1e-2);
    }
  });

  it("fails after maxSteps", () => {
    const result = Ode.rk45([1, 0], oscillator, 0, 100, { maxSteps: 5, maxStep: 0.1 });
    assert.isTrue(Result.isFailure(result) && result.failure.reason === "TooManySteps");
  });

  it("rk45Step's error estimate shrinks as the fifth power of the step", () => {
    const out = new Float64Array(2);
    // An absolute scale, so the estimate is the raw local error.
    const tolerance = { rtol: 0, atol: 1 };
    const e1 = Ode.rk45Step(out, oscillator, [1, 0], 0, 0.1, tolerance);
    const e2 = Ode.rk45Step(out, oscillator, [1, 0], 0, 0.05, tolerance);
    const ratio = e1 / e2;
    assert.isTrue(ratio > 30 && ratio < 34, `ratio ${ratio}`);
  });
});
