import { assert, describe, it } from "@effect/vitest";
import * as Rolling from "../src/Rolling.ts";

const UP = [0, 1, 0];
const gradient = [0, -9.81, 0];
const BALL: Rolling.Ball = { radius: 0.036, inertia: 0.4 };
const DT = 1 / 500;

const surface = (state: Partial<Rolling.Surface>): Rolling.Surface => ({
  ...Rolling.FIRM,
  ...state,
});

const motion = (vCoord: ReadonlyArray<number>, wCoord: ReadonlyArray<number> = [0, 0, 0]) => {
  const matrix = Rolling.makeMotion();
  matrix.set(vCoord, 0);
  matrix.set(wCoord, 3);
  return matrix;
};

/** Contact point slip speed. */
const slip = (matrix: Rolling.Motion) => {
  const radius = BALL.radius;
  return Math.hypot(matrix[0] + radius * matrix[5], matrix[2] - radius * matrix[3]);
};

/** Rolls along x until the ball stops; returns distance and time. */
const roll = (state: Rolling.Surface, matrix: Rolling.Motion, maxT = 60) => {
  let xCoord = 0;
  let time = 0;
  while (time < maxT) {
    const phase = Rolling.step(matrix, UP, state, BALL, gradient, DT);
    xCoord += matrix[0] * DT;
    time += DT;
    if (phase === Rolling.Phase.Resting) break;
  }
  return { x: xCoord, t: time };
};

describe("bounce", () => {
  it("returns the normal speed times the restitution, with no spin or slip", () => {
    const motionResult = motion([0, -4, 0]);
    const jn = Rolling.bounce(motionResult, UP, surface({ restitution: 0.5 }), BALL);
    assert.closeTo(motionResult[1], 2, 1e-12);
    assert.closeTo(jn, 6, 1e-12);
  });

  it("gives back less from a harder impact when the restitution falls off", () => {
    const surfaceResult = surface({
      restitution: 0.6,
      restitutionSpeed: 2,
      restitutionFalloff: 0.3,
    });
    const slow = motion([0, -2, 0]);
    const fast = motion([0, -8, 0]);
    Rolling.bounce(slow, UP, surfaceResult, BALL);
    Rolling.bounce(fast, UP, surfaceResult, BALL);
    assert.closeTo(slow[1] / 2, 0.6, 1e-12);
    assert.isBelow(fast[1] / 8, 0.6);
  });

  it("leaves a glancing ball rolling when friction is enough (5/7 of the speed for a solid sphere)", () => {
    const motionResult = motion([10, -3, 0]);
    const flag = new Float64Array(1);
    Rolling.bounce(motionResult, UP, surface({ friction: 0.9 }), BALL, flag);
    assert.strictEqual(flag[0], 1);
    assert.closeTo(motionResult[0], 10 / 1.4, 1e-9);
    assert.closeTo(slip(motionResult), 0, 1e-9);
  });

  it("checks a backspinning ball and runs a top-spinning one on", () => {
    const surfaceResult = surface({ friction: 0.4 });
    const back = motion([10, -3, 0], [0, 0, 150]);
    // Rolling at 10 m/s is ω = −278 rad/s; more than that is over-spin.
    const top = motion([10, -3, 0], [0, 0, -600]);
    Rolling.bounce(back, UP, surfaceResult, BALL);
    Rolling.bounce(top, UP, surfaceResult, BALL);
    assert.isBelow(back[0], 10);
    assert.isAbove(top[0], 10);
  });

  it("ploughs speed off on soft ground", () => {
    const firm = motion([10, -3, 0]);
    const soft = motion([10, -3, 0]);
    Rolling.bounce(firm, UP, surface({ friction: 0.1 }), BALL);
    Rolling.bounce(soft, UP, surface({ friction: 0.1, ploughing: 0.1 }), BALL);
    assert.isBelow(soft[0], firm[0]);
  });

  it("ignores a ball moving away from the ground", () => {
    const motionResult = motion([3, 1, 0]);
    assert.strictEqual(Rolling.bounce(motionResult, UP, Rolling.FIRM, BALL), 0);
    assert.deepStrictEqual(Array.from(motionResult), [3, 1, 0, 0, 0, 0]);
  });

  it("works for any normal, not only +y", () => {
    const count = [Math.SQRT1_2, Math.SQRT1_2, 0];
    const motionResult = motion([-2, -2, 0]);
    Rolling.bounce(motionResult, count, surface({ restitution: 0.5 }), BALL);
    assert.closeTo(motionResult[0], 1, 1e-12);
    assert.closeTo(motionResult[1], 1, 1e-12);
  });
});

describe("step", () => {
  it("slides, then rolls at 5/7 of the speed once friction catches the spin up", () => {
    const motionResult = motion([10, 0, 0]);
    const surfaceResult = surface({ friction: 0.3, rolling: 0 });
    let slides = 0;
    while (
      Rolling.step(motionResult, UP, surfaceResult, BALL, gradient, DT) === Rolling.Phase.Sliding
    )
      slides++;
    // Slip falls at μg(1 + 1/k): 10 / (0.3 · 9.81 · 3.5) ≈ 0.97 s.
    assert.closeTo(slides * DT, 10 / (0.3 * 9.81 * 3.5), 0.01);
    assert.closeTo(motionResult[0], 10 / 1.4, 0.05);
    assert.closeTo(slip(motionResult), 0, 1e-9);
  });

  it("stops a rolling ball where the closed form says", () => {
    const surfaceResult = surface({ rolling: 0.08, drag: 0.15 });
    const vCoord = 12;
    const motionResult = motion([vCoord, 0, 0], [0, 0, -vCoord / BALL.radius]);
    const { x: xCoord, t: time } = roll(surfaceResult, motionResult);
    assert.closeTo(xCoord, Rolling.rollingDistance(surfaceResult, vCoord), 0.05);
    assert.closeTo(time, Rolling.rollingTime(surfaceResult, vCoord), 0.01);
    assert.deepStrictEqual(Array.from(motionResult), [0, 0, 0, 0, 0, 0]);
  });

  it("keeps rolling down a slope steeper than the resistance", () => {
    const tilt = 0.1;
    const count = [Math.sin(tilt), Math.cos(tilt), 0];
    const surfaceResult = surface({ rolling: 0.02 });
    const matrix = Rolling.makeMotion();
    for (let index = 0; index < 500; index++)
      Rolling.step(matrix, count, surfaceResult, BALL, gradient, DT);
    // Rolls downhill (+x) at g sinθ / (1 + k) − μ_r g cosθ, for 1 s.
    const difference = (9.81 * Math.sin(tilt)) / 1.4 - 0.02 * 9.81 * Math.cos(tilt);
    assert.closeTo(Math.hypot(matrix[0], matrix[1]), difference, 0.01);
  });

  it("stays put on a slope gentler than the resistance", () => {
    const count = [Math.sin(0.01), Math.cos(0.01), 0];
    const matrix = Rolling.makeMotion();
    assert.strictEqual(
      Rolling.step(matrix, count, surface({ rolling: 0.05 }), BALL, gradient, DT),
      Rolling.Phase.Resting,
    );
  });

  it("winds spin about the normal down with the patch's friction", () => {
    const motionResult = motion([0, 0, 0], [0, 30, 0]);
    const surfaceResult = surface({ patch: 0.004 });
    let time = 0;
    while (Math.abs(motionResult[4]) > 0 && time < 10) {
      Rolling.step(motionResult, UP, surfaceResult, BALL, gradient, DT);
      time += DT;
    }
    // ω̇ = μ g a / (k r²).
    assert.closeTo(time, 30 / ((0.3 * 9.81 * 0.004) / (0.4 * BALL.radius ** 2)), 0.01);
  });
});

describe("rollingDistance", () => {
  it("is v²/2a without drag and v/b without resistance", () => {
    assert.closeTo(
      Rolling.rollingDistance(surface({ rolling: 0.1, drag: 0 }), 5),
      25 / (2 * 0.981),
      1e-9,
    );
    assert.closeTo(Rolling.rollingDistance(surface({ rolling: 0, drag: 0.5 }), 5), 10, 1e-9);
  });
});
