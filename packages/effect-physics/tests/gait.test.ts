import { assert, describe, it } from "@effect/vitest";
import * as Gait from "../src/Gait.ts";

const DT = 1 / 60;

/** Goals as a simple animation would give them: each foot under its hip, down. */
const standing = (x: number, z: number, heading: number): [Gait.Goal, Gait.Goal] => {
  const side = (s: number): Gait.Goal => ({
    at: { x: x - Math.cos(heading) * 0.1 * s, y: 0, z: z + Math.sin(heading) * 0.1 * s },
    heading,
    down: true,
  });
  return [side(-1), side(1)];
};

/** A body following `path`, its feet walked by `mode`: the worst distance a planted foot moved, and the events. */
const walk = (
  path: (t: number) => { x: number; z: number; heading: number },
  seconds: number,
  mode: Gait.Mode,
) => {
  const w = Gait.newWalker({ t: 0, ...path(0) }, standing(path(0).x, path(0).z, path(0).heading));
  const events: Array<Gait.FootEvent> = [];
  // Where each planted foot first touched down; NaN while it is in the air.
  const landed = [
    { x: Number.NaN, z: Number.NaN },
    { x: Number.NaN, z: Number.NaN },
  ];
  let slip = 0;
  for (let t = DT; t < seconds; t += DT) {
    const p = path(t);
    assert.isTrue(Gait.moveBody(w, { t, ...p }, mode));
    Gait.stepFeet(w, standing(p.x, p.z, p.heading), Gait.DEFAULT_SETTINGS, events);
    w.feet.forEach((f, i) => {
      if (!f.planted) {
        landed[i] = { x: Number.NaN, z: Number.NaN };
        return;
      }
      const at = Number.isNaN(landed[i].x) ? { x: f.target.x, z: f.target.z } : landed[i];
      landed[i] = at;
      slip = Math.max(slip, Math.hypot(f.target.x - at.x, f.target.z - at.z));
      assert.strictEqual(f.target.y, 0);
    });
  }
  return { w, events, slip };
};

describe("Gait", () => {
  it("cadence, duty factor and stride follow the human gait", () => {
    // Walking: about 108 steps a minute, stance about 60% of the cycle.
    assert.closeTo(Gait.cadenceAt(1.25) * 120, 108, 2);
    assert.closeTo(Gait.dutyAt(1.25), 0.6, 0.01);
    // Running at 3.6 m/s: a third of the cycle on the ground, about 0.23 s contact.
    assert.closeTo(Gait.dutyAt(3.6), 0.326, 0.01);
    assert.closeTo(Gait.contactTimeAt(3.6), 0.228, 0.01);
    // Stride lengthens with speed.
    assert.isBelow(Gait.strideLengthAt(2), Gait.strideLengthAt(5));
    assert.isBelow(Gait.strideLengthAt(5), Gait.strideLengthAt(9));
  });

  for (const speed of [1.3, 3, 5, 8])
    it(`planted feet stay put at ${speed} m/s, one footfall a step`, () => {
      const { events, slip } = walk((t) => ({ x: 0, z: speed * t, heading: 0 }), 4, "Gait");
      assert.strictEqual(slip, 0);
      const downs = events.filter((e) => e.contact === "Down").slice(2);
      for (const [a, b] of downs.slice(1).map((b, i) => [downs[i], b] as const)) {
        assert.notStrictEqual(a.foot, b.foot);
        assert.closeTo(Math.hypot(b.x - a.x, b.z - a.z), Gait.strideLengthAt(speed) / 2, 0.05);
        assert.closeTo(b.t - a.t, 0.5 / Gait.cadenceAt(speed), 0.03);
      }
    });

  it("landing forces grow with speed and push the ground along the run", () => {
    const easy = walk((t) => ({ x: 0, z: 3 * t, heading: 0 }), 3, "Gait").events;
    const fast = walk((t) => ({ x: 0, z: 8 * t, heading: 0 }), 3, "Gait").events;
    const peak = (es: ReadonlyArray<Gait.FootEvent>) =>
      Math.max(...es.filter((e) => e.contact === "Down").map((e) => e.vertical));
    assert.isAbove(peak(fast), peak(easy));
    for (const e of fast) if (e.contact === "Down" && e.t > 0.5) assert.isAbove(e.fz, 0);
  });

  it("turns on the spot by pivoting and stepping", () => {
    const { w, events, slip } = walk(
      (t) => ({ x: 0, z: 0, heading: Math.PI * Math.min(1, t) }),
      2,
      "Free",
    );
    assert.strictEqual(slip, 0);
    const downs = events.filter((e) => e.contact === "Down");
    assert.isAtLeast(downs.length, 2);
    for (const e of downs) assert.strictEqual(e.kind, "Step");
    for (const f of w.feet) assert.isTrue(f.planted);
  });

  it("takes off and lands again with a footfall", () => {
    const w = Gait.newWalker({ t: 0, x: 0, z: 0, heading: 0 }, standing(0, 0, 0));
    const events: Array<Gait.FootEvent> = [];
    Gait.takeOff(w, standing(0, 0, 0), events);
    assert.deepStrictEqual(
      events.map((e) => e.contact),
      ["Up", "Up"],
    );
    Gait.moveBody(w, { t: 0.4, x: 0, z: 0.5, heading: 0 }, "Free");
    Gait.stepFeet(w, standing(0, 0.5, 0), Gait.DEFAULT_SETTINGS, events);
    assert.deepStrictEqual(
      events.slice(2).map((e) => e.contact),
      ["Down", "Down"],
    );
  });

  it("reports a jump in the body's place so the caller can start again", () => {
    const w = Gait.newWalker({ t: 0, x: 0, z: 0, heading: 0 }, standing(0, 0, 0));
    assert.isFalse(Gait.moveBody(w, { t: DT, x: 30, z: 0, heading: 0 }, "Gait"));
  });
});
