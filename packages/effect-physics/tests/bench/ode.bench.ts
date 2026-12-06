import { it } from "@effect/vitest";
import * as Ode from "../../src/Ode.ts";

// A projectile with quadratic drag, the shape of a ball-flight model.
const drag = 0.02;
const acceleration: Ode.Acceleration = (a, _x, v) => {
  const speed = Math.hypot(v[0], v[1], v[2]);
  a[0] = -drag * speed * v[0];
  a[1] = -drag * speed * v[1] - 9.81;
  a[2] = -drag * speed * v[2];
};
const ball = Ode.fromSecondOrder(acceleration, 3);
const ballSecondOrder = Ode.makeSecondOrder(acceleration, 3);
const y = new Float64Array(6);
const x = y.subarray(0, 3);
const v = y.subarray(3);
let sink = 0;

it("Ode: one second of ball flight", async ({ bench }) => {
  await bench.compare(
    bench("rk4, 1000 steps", () => {
      y.set([0, 1, 0, 30, 8, 2]);
      for (let i = 0; i < 1000; i++) Ode.rk4(y, ball, y, i * 1e-3, 1e-3);
      sink += y[0];
    }),
    bench("rk45, rtol 1e-6", () => {
      y.set([0, 1, 0, 30, 8, 2]);
      Ode.rk45(y, ball, 0, 1);
      sink += y[0];
    }),
    bench("semiImplicitEuler, 1000 steps", () => {
      y.set([0, 1, 0, 30, 8, 2]);
      for (let i = 0; i < 1000; i++) Ode.semiImplicitEuler(x, v, ballSecondOrder, i * 1e-3, 1e-3);
      sink += y[0];
    }),
  );
  return sink;
});
