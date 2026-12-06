import { assert, describe, it } from "@effect/vitest";
import * as Rolling from "../src/Rolling.ts";

const UP = [0, 1, 0];
const G = [0, -9.81, 0];
const BALL: Rolling.Ball = { radius: 0.036, inertia: 0.4 };
const DT = 1 / 500;

const surface = (s: Partial<Rolling.Surface>): Rolling.Surface => ({ ...Rolling.FIRM, ...s });

const motion = (v: ReadonlyArray<number>, w: ReadonlyArray<number> = [0, 0, 0]) => {
  const m = Rolling.makeMotion();
  m.set(v, 0);
  m.set(w, 3);
  return m;
};

/** Contact point slip speed. */
const slip = (m: Rolling.Motion) => {
  const r = BALL.radius;
  return Math.hypot(m[0] + r * m[5], m[2] - r * m[3]);
};

/** Rolls along x until the ball stops; returns distance and time. */
const roll = (s: Rolling.Surface, m: Rolling.Motion, maxT = 60) => {
  let x = 0;
  let t = 0;
  while (t < maxT) {
    const phase = Rolling.step(m, UP, s, BALL, G, DT);
    x += m[0] * DT;
    t += DT;
    if (phase === Rolling.Phase.Resting) break;
  }
  return { x, t };
};

describe("bounce", () => {
  it("returns the normal speed times the restitution, with no spin or slip", () => {
    const m = motion([0, -4, 0]);
    const jn = Rolling.bounce(m, UP, surface({ restitution: 0.5 }), BALL);
    assert.closeTo(m[1], 2, 1e-12);
    assert.closeTo(jn, 6, 1e-12);
  });

  it("gives back less from a harder impact when the restitution falls off", () => {
    const s = surface({ restitution: 0.6, restitutionSpeed: 2, restitutionFalloff: 0.3 });
    const slow = motion([0, -2, 0]);
    const fast = motion([0, -8, 0]);
    Rolling.bounce(slow, UP, s, BALL);
    Rolling.bounce(fast, UP, s, BALL);
    assert.closeTo(slow[1] / 2, 0.6, 1e-12);
    assert.isBelow(fast[1] / 8, 0.6);
  });

  it("leaves a glancing ball rolling when friction is enough (5/7 of the speed for a solid sphere)", () => {
    const m = motion([10, -3, 0]);
    const flag = new Float64Array(1);
    Rolling.bounce(m, UP, surface({ friction: 0.9 }), BALL, flag);
    assert.strictEqual(flag[0], 1);
    assert.closeTo(m[0], 10 / 1.4, 1e-9);
    assert.closeTo(slip(m), 0, 1e-9);
  });

  it("checks a backspinning ball and runs a top-spinning one on", () => {
    const s = surface({ friction: 0.4 });
    const back = motion([10, -3, 0], [0, 0, 150]);
    // Rolling at 10 m/s is ω = −278 rad/s; more than that is over-spin.
    const top = motion([10, -3, 0], [0, 0, -600]);
    Rolling.bounce(back, UP, s, BALL);
    Rolling.bounce(top, UP, s, BALL);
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
    const m = motion([3, 1, 0]);
    assert.strictEqual(Rolling.bounce(m, UP, Rolling.FIRM, BALL), 0);
    assert.deepStrictEqual(Array.from(m), [3, 1, 0, 0, 0, 0]);
  });

  it("works for any normal, not only +y", () => {
    const n = [Math.SQRT1_2, Math.SQRT1_2, 0];
    const m = motion([-2, -2, 0]);
    Rolling.bounce(m, n, surface({ restitution: 0.5 }), BALL);
    assert.closeTo(m[0], 1, 1e-12);
    assert.closeTo(m[1], 1, 1e-12);
  });
});

describe("step", () => {
  it("slides, then rolls at 5/7 of the speed once friction catches the spin up", () => {
    const m = motion([10, 0, 0]);
    const s = surface({ friction: 0.3, rolling: 0 });
    let slides = 0;
    while (Rolling.step(m, UP, s, BALL, G, DT) === Rolling.Phase.Sliding) slides++;
    // Slip falls at μg(1 + 1/k): 10 / (0.3 · 9.81 · 3.5) ≈ 0.97 s.
    assert.closeTo(slides * DT, 10 / (0.3 * 9.81 * 3.5), 0.01);
    assert.closeTo(m[0], 10 / 1.4, 0.05);
    assert.closeTo(slip(m), 0, 1e-9);
  });

  it("stops a rolling ball where the closed form says", () => {
    const s = surface({ rolling: 0.08, drag: 0.15 });
    const v = 12;
    const m = motion([v, 0, 0], [0, 0, -v / BALL.radius]);
    const { x, t } = roll(s, m);
    assert.closeTo(x, Rolling.rollingDistance(s, v), 0.05);
    assert.closeTo(t, Rolling.rollingTime(s, v), 0.01);
    assert.deepStrictEqual(Array.from(m), [0, 0, 0, 0, 0, 0]);
  });

  it("keeps rolling down a slope steeper than the resistance", () => {
    const tilt = 0.1;
    const n = [Math.sin(tilt), Math.cos(tilt), 0];
    const s = surface({ rolling: 0.02 });
    const m = Rolling.makeMotion();
    for (let i = 0; i < 500; i++) Rolling.step(m, n, s, BALL, G, DT);
    // Rolls downhill (+x) at g sinθ / (1 + k) − μ_r g cosθ, for 1 s.
    const a = (9.81 * Math.sin(tilt)) / 1.4 - 0.02 * 9.81 * Math.cos(tilt);
    assert.closeTo(Math.hypot(m[0], m[1]), a, 0.01);
  });

  it("stays put on a slope gentler than the resistance", () => {
    const n = [Math.sin(0.01), Math.cos(0.01), 0];
    const m = Rolling.makeMotion();
    assert.strictEqual(
      Rolling.step(m, n, surface({ rolling: 0.05 }), BALL, G, DT),
      Rolling.Phase.Resting,
    );
  });

  it("winds spin about the normal down with the patch's friction", () => {
    const m = motion([0, 0, 0], [0, 30, 0]);
    const s = surface({ patch: 0.004 });
    let t = 0;
    while (Math.abs(m[4]) > 0 && t < 10) {
      Rolling.step(m, UP, s, BALL, G, DT);
      t += DT;
    }
    // ω̇ = μ g a / (k r²).
    assert.closeTo(t, 30 / ((0.3 * 9.81 * 0.004) / (0.4 * BALL.radius ** 2)), 0.01);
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
