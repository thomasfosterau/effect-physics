// A step is meant to allocate no arrays or objects once warm, which V8's GC
// profiler can check: a million steps that each allocated even one small
// object would need young-generation collections. The one exception is the
// time argument: V8 boxes a fractional number passed to a call it doesn't
// inline, so an adaptive step whose derivative isn't inlined may allocate up
// to one number per evaluation: far less than a scratch vector per step would.
import { assert, describe, it } from "@effect/vitest";
import * as Result from "effect/Result";
import { GCProfiler } from "node:v8";
import * as Ode from "../src/Ode.ts";

const succeed = <A, E>(result: Result.Result<A, E>): A =>
  Result.getOrElse(result, (error) => assert.fail(String(error)));

const collections = (run: () => void): number => {
  // Warm up twice, so the loop is optimised and its numbers unboxed.
  run();
  run();
  const profiler = new GCProfiler();
  profiler.start();
  run();
  return profiler.stop()?.statistics.length ?? 0;
};

// A million steps that each allocated even 16 bytes would fill V8's young
// generation and force a scavenge.
const steps = 1_000_000;
const dt = 1e-6;

const system = Ode.make((out, values) => {
  out[0] = values[1];
  out[1] = -values[0];
}, 2);
const outputs = new Float64Array([1, 0]);

const sink: Array<unknown> = [0];

// What a step that allocated a single scratch vector would cost.
const oneVectorPerStep = () => {
  for (let index = 0; index < steps; index++) sink[0] = new Float64Array(2);
};

describe("a step allocates nothing of its own", () => {
  it("rk4", () => {
    const used = collections(() => {
      for (let index = 0; index < steps; index++) Ode.rk4(outputs, system, outputs, index * dt, dt);
    });
    assert.strictEqual(used, 0);
  });

  it("euler and semiImplicitEuler", () => {
    const spring = Ode.makeSecondOrder((value, values) => {
      value[0] = -values[0];
    }, 1);
    const inputs = new Float64Array([1]);
    const vector = new Float64Array([0]);
    const used = collections(() => {
      for (let index = 0; index < steps; index++) {
        Ode.euler(outputs, system, outputs, index * dt, dt);
        Ode.semiImplicitEuler(inputs, vector, spring, index * dt, dt);
      }
    });
    assert.strictEqual(used, 0);
  });

  it("rk45, across a run of many adaptive steps", () => {
    // Six new derivative evaluations per accepted step (first same as last).
    const reference = collections(oneVectorPerStep);
    let accepted = 0;
    const used = collections(() => {
      outputs[0] = 1;
      outputs[1] = 0;
      accepted = succeed(
        Ode.rk45(outputs, system, 0, steps * 0.002, { maxStep: 0.002, maxSteps: Infinity }),
      ).accepted;
    });
    assert.isTrue(accepted >= steps);
    assert.isTrue(used * 4 <= reference, `${used} collections vs ${reference}`);
  });
});
