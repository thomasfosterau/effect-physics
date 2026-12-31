import { it } from "@effect/vitest";
import * as Ode from "../../src/Ode.ts";

// A projectile with quadratic drag, the shape of a ball-flight model.
const drag = 0.02;
const acceleration: Ode.Acceleration = (value, _x, vector) => {
  const speed = Math.hypot(vector[0], vector[1], vector[2]);
  value[0] = -drag * speed * vector[0];
  value[1] = -drag * speed * vector[1] - 9.81;
  value[2] = -drag * speed * vector[2];
};
const ball = Ode.fromSecondOrder(acceleration, 3);
const ballSecondOrder = Ode.makeSecondOrder(acceleration, 3);
const outputs = new Float64Array(6);
const firstSubarrayResult = outputs.subarray(0, 3);
const secondSubarrayResult = outputs.subarray(3);
let sink = 0;

it("Ode: one second of ball flight", async ({ bench }) => {
  await bench.compare(
    bench("rk4, 1000 steps", () => {
      outputs.set([0, 1, 0, 30, 8, 2]);
      for (let index = 0; index < 1000; index++)
        Ode.rk4(outputs, ball, outputs, index * 1e-3, 1e-3);
      sink += outputs[0];
    }),
    bench("rk45, rtol 1e-6", () => {
      outputs.set([0, 1, 0, 30, 8, 2]);
      Ode.rk45(outputs, ball, 0, 1);
      sink += outputs[0];
    }),
    bench("semiImplicitEuler, 1000 steps", () => {
      outputs.set([0, 1, 0, 30, 8, 2]);
      for (let index = 0; index < 1000; index++)
        Ode.semiImplicitEuler(
          firstSubarrayResult,
          secondSubarrayResult,
          ballSecondOrder,
          index * 1e-3,
          1e-3,
        );
      sink += outputs[0];
    }),
  );
  return sink;
});
