import { assert, describe, it } from "@effect/vitest";
import * as Result from "effect/Result";
import * as Ode from "../src/Ode.ts";

const succeed = <A, E>(result: Result.Result<A, E>): A =>
  Result.getOrElse(result, (error) => assert.fail(String(error)));

// x'' = −x, with x(0) = 1, v(0) = 0: x(t) = cos t, v(t) = −sin t.
const oscillator = Ode.make((out, y) => {
  out[0] = y[1];
  out[1] = -y[0];
}, 2);

// A projectile with linear drag k: v' = −k·v − g ĵ, solved in closed form.
const k = 0.4;
const g = 9.81;
const projectile = Ode.fromSecondOrder((a, _x, v) => {
  a[0] = -k * v[0];
  a[1] = -k * v[1] - g;
}, 2);
const exactProjectile = (t: number, vx: number, vy: number) => {
  const decay = Math.exp(-k * t);
  return [
    (vx / k) * (1 - decay),
    ((vy + g / k) / k) * (1 - decay) - (g / k) * t,
    vx * decay,
    (vy + g / k) * decay - g / k,
  ];
};

const maxError = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  let max = 0;
  for (let i = 0; i < b.length; i++) max = Math.max(max, Math.abs(a[i] - b[i]));
  return max;
};

describe("rk4", () => {
  it("is fourth order: halving the step cuts the error about sixteenfold", () => {
    const error = (steps: number) => {
      const y = new Float64Array([1, 0]);
      const dt = 2 / steps;
      for (let i = 0; i < steps; i++) Ode.rk4(y, oscillator, y, i * dt, dt);
      return maxError(y, [Math.cos(2), -Math.sin(2)]);
    };
    const ratio = error(50) / error(100);
    assert.isTrue(ratio > 14 && ratio < 18, `ratio ${ratio}`);
  });

  it("writes into a separate out without touching the state", () => {
    const y = [1, 0];
    const out = new Float32Array(2);
    Ode.rk4(out, oscillator, y, 0, 0.1);
    assert.deepStrictEqual(y, [1, 0]);
    assert.isTrue(Math.abs(out[0] - Math.cos(0.1)) < 1e-6);
  });
});

describe("euler", () => {
  it("is first order", () => {
    const error = (steps: number) => {
      const y = new Float64Array([1, 0]);
      const dt = 1 / steps;
      for (let i = 0; i < steps; i++) Ode.euler(y, oscillator, y, i * dt, dt);
      return maxError(y, [Math.cos(1), -Math.sin(1)]);
    };
    const ratio = error(1000) / error(2000);
    assert.isTrue(ratio > 1.9 && ratio < 2.1, `ratio ${ratio}`);
  });
});

describe("semiImplicitEuler", () => {
  it("keeps an oscillator's energy bounded where explicit Euler gains it", () => {
    const spring = Ode.makeSecondOrder((a, x) => {
      a[0] = -x[0];
    }, 1);
    const x = [1];
    const v = [0];
    const y = new Float64Array([1, 0]);
    const dt = 0.05;
    for (let i = 0; i < 20_000; i++) {
      Ode.semiImplicitEuler(x, v, spring, i * dt, dt);
      Ode.euler(y, oscillator, y, i * dt, dt);
    }
    const energy = (p: number, q: number) => (p * p + q * q) / 2;
    assert.isTrue(Math.abs(energy(x[0], v[0]) - 0.5) < 0.02);
    assert.isTrue(energy(y[0], y[1]) > 10);
  });
});

describe("rk45", () => {
  it("meets its tolerance on the harmonic oscillator over many periods", () => {
    const y = new Float64Array([1, 0]);
    const stats = succeed(Ode.rk45(y, oscillator, 0, 20 * Math.PI, { rtol: 1e-9, atol: 1e-12 }));
    assert.strictEqual(stats.t, 20 * Math.PI);
    assert.isTrue(maxError(y, [1, 0]) < 1e-7, `error ${maxError(y, [1, 0])}`);
  });

  it("meets its tolerance on a projectile with drag", () => {
    for (const rtol of [1e-4, 1e-7, 1e-10]) {
      const y = new Float64Array([0, 0, 30, 20]);
      succeed(Ode.rk45(y, projectile, 0, 4, { rtol, atol: rtol * 1e-3 }));
      const error = maxError(y, exactProjectile(4, 30, 20));
      // Global error accumulates over steps; it stays within a small multiple of the tolerance.
      assert.isTrue(error < 100 * rtol, `rtol ${rtol}: error ${error}`);
    }
  });

  it("takes fewer steps for a looser tolerance", () => {
    const steps = (rtol: number) => {
      const y = new Float64Array([1, 0]);
      return succeed(Ode.rk45(y, oscillator, 0, 10, { rtol, atol: rtol })).accepted;
    };
    assert.isTrue(steps(1e-3) < steps(1e-9));
  });

  it("integrates backwards in time", () => {
    const y = new Float64Array([Math.cos(3), -Math.sin(3)]);
    succeed(Ode.rk45(y, oscillator, 3, 0, { rtol: 1e-10, atol: 1e-12 }));
    assert.isTrue(maxError(y, [1, 0]) < 1e-8);
  });

  it("stops where onStep says, as at a ball reaching the ground", () => {
    const y = new Float64Array([0, 0, 30, 20]);
    const stats = succeed(
      Ode.rk45(y, projectile, 0, 100, { maxStep: 0.01, onStep: (_t, s) => s[1] >= 0 }),
    );
    assert.isTrue(stats.t < 100 && y[1] < 0 && y[1] > -0.5);
  });

  // y' = −1/√y, y(0) = 1 reaches the singularity at t = 2/3.
  const singular = Ode.make((out, y) => {
    out[0] = -1 / Math.sqrt(y[0]);
  }, 1);

  it("leaves the state at the last accepted step before a singularity", () => {
    const y = [1];
    let lastTime = 0;
    let lastValue = 1;
    const result = Ode.rk45(y, singular, 0, 2, {
      onStep: (t, state) => {
        lastTime = t;
        lastValue = state[0];
      },
    });
    assert.isTrue(Result.isFailure(result));
    if (Result.isFailure(result)) {
      assert.strictEqual(result.failure.reason, "StepTooSmall");
      assert.strictEqual(result.failure.t, lastTime);
      assert.isTrue(Math.abs(lastTime - 2 / 3) < 1e-4);
      assert.strictEqual(y[0], lastValue);
      assert.isTrue(Number.isFinite(y[0]));
    }
  });

  it("retries a non-finite trial at one fifth of the step before calling onStep", () => {
    const y = [1];
    const stats = succeed(
      Ode.rk45(y, singular, 0, 1, {
        initialStep: 1,
        atol: 1e-4,
        maxSteps: 2,
        onStep: () => false,
      }),
    );
    assert.strictEqual(stats.rejected, 1);
    assert.strictEqual(stats.accepted, 1);
    assert.strictEqual(stats.t, 0.2);
    assert.isTrue(Number.isFinite(stats.step));
    assert.isTrue(Math.abs(y[0] - 0.7 ** (2 / 3)) < 1e-4);
  });

  it.each([
    { name: "Float64", initial: Float64Array.of(0, Number.MAX_VALUE), rate: Number.MAX_VALUE },
    { name: "Float32", initial: new Float32Array(2), rate: 1e39 },
  ])("rejects $name overflow before changing y or calling onStep", ({ initial, rate }) => {
    const y = initial.slice();
    const system = Ode.make((out) => {
      out[0] = 1;
      out[1] = rate;
    }, 2);
    const result = Ode.rk45(y, system, 0, 1, {
      initialStep: 1,
      minStep: 0.5,
      onStep: () => assert.fail("unexpected accepted step"),
    });
    assert.isTrue(Result.isFailure(result));
    if (Result.isFailure(result)) {
      assert.strictEqual(result.failure.reason, "StepTooSmall");
      assert.strictEqual(result.failure.t, 0);
    }
    assert.deepStrictEqual(y, initial);
  });

  it("rejects invalid intervals and options before any callbacks or state changes", () => {
    const y = [1];
    const unexpected = () => assert.fail("unexpected callback");
    const system = Ode.make(unexpected, 1);
    const invalid = (t0: number, t1: number, options: Ode.Rk45Options = {}) =>
      assert.throws(
        () => Ode.rk45(y, system, t0, t1, { ...options, onStep: unexpected }),
        RangeError,
      );

    invalid(0, Number.NaN);
    invalid(-Infinity, 1);
    invalid(0, 1, { rtol: 0, atol: 0 });
    for (const value of [-1, Number.NaN, Infinity]) {
      invalid(0, 1, { rtol: value });
      invalid(0, 1, { atol: value });
    }
    for (const value of [0, -1, Number.NaN, Infinity]) {
      invalid(0, 1, { initialStep: value });
      invalid(0, 1, { maxStep: value });
      invalid(0, 1, { minStep: value });
      invalid(0, 1, { maxSteps: value });
    }
    invalid(0, 1, { maxSteps: 1.5 });
    assert.deepStrictEqual(y, [1]);
  });

  it("allows a zero-length interval with the default step sizes", () => {
    const system = Ode.make(() => assert.fail("unexpected derivative"), 1);
    const stats = succeed(Ode.rk45([1], system, 3, 3));
    assert.deepStrictEqual(stats, { t: 3, accepted: 0, rejected: 0, step: 0 });
  });

  it("allows a purely relative tolerance for an identically zero component", () => {
    const y = [0, 0];
    const stats = succeed(Ode.rk45(y, oscillator, 0, 1, { atol: 0 }));
    assert.strictEqual(stats.t, 1);
    assert.strictEqual(stats.rejected, 0);
    assert.deepStrictEqual(y, [0, 0]);
  });

  it("fails when the step it needs shrinks below the minimum", () => {
    // y' = y², y(0) = 1 blows up at t = 1.
    const blowUp = Ode.make((out, y) => {
      out[0] = y[0] * y[0];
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
