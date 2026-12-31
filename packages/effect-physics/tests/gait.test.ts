import { assert, describe, it } from "@effect/vitest";
import * as Gait from "../src/Gait.ts";

const DT = 1 / 60;

/** Goals as a simple animation would give them: each foot under its hip, down. */
const standing = (xCoord: number, zCoord: number, heading: number): [Gait.Goal, Gait.Goal] => {
  const side = (scale: number): Gait.Goal => ({
    at: {
      x: xCoord - Math.cos(heading) * 0.1 * scale,
      y: 0,
      z: zCoord + Math.sin(heading) * 0.1 * scale,
    },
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
  const walker = Gait.newWalker(
    { t: 0, ...path(0) },
    standing(path(0).x, path(0).z, path(0).heading),
  );
  const events: Array<Gait.FootEvent> = [];
  // Where each planted foot first touched down; NaN while it is in the air.
  const landed = [
    { x: Number.NaN, z: Number.NaN },
    { x: Number.NaN, z: Number.NaN },
  ];
  let slip = 0;
  for (let time = DT; time < seconds; time += DT) {
    const pathResult = path(time);
    assert.isTrue(Gait.moveBody(walker, { t: time, ...pathResult }, mode));
    Gait.stepFeet(
      walker,
      standing(pathResult.x, pathResult.z, pathResult.heading),
      Gait.DEFAULT_SETTINGS,
      events,
    );
    walker.feet.forEach((foot, index) => {
      if (!foot.planted) {
        landed[index] = { x: Number.NaN, z: Number.NaN };
        return;
      }
      const at = Number.isNaN(landed[index].x)
        ? { x: foot.target.x, z: foot.target.z }
        : landed[index];
      landed[index] = at;
      slip = Math.max(slip, Math.hypot(foot.target.x - at.x, foot.target.z - at.z));
      assert.strictEqual(foot.target.y, 0);
    });
  }
  return { w: walker, events, slip };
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
      const { events, slip } = walk((time) => ({ x: 0, z: speed * time, heading: 0 }), 4, "Gait");
      assert.strictEqual(slip, 0);
      const downs = events.filter((event) => event.contact === "Down").slice(2);
      for (const [firstFootEvent, secondFootEvent] of downs
        .slice(1)
        .map((down, index) => [downs[index], down] as const)) {
        assert.notStrictEqual(firstFootEvent.foot, secondFootEvent.foot);
        assert.closeTo(
          Math.hypot(secondFootEvent.x - firstFootEvent.x, secondFootEvent.z - firstFootEvent.z),
          Gait.strideLengthAt(speed) / 2,
          0.05,
        );
        assert.closeTo(secondFootEvent.t - firstFootEvent.t, 0.5 / Gait.cadenceAt(speed), 0.03);
      }
    });

  it("landing forces grow with speed and push the ground along the run", () => {
    const easy = walk((time) => ({ x: 0, z: 3 * time, heading: 0 }), 3, "Gait").events;
    const fast = walk((time) => ({ x: 0, z: 8 * time, heading: 0 }), 3, "Gait").events;
    const peak = (es: ReadonlyArray<Gait.FootEvent>) =>
      Math.max(
        ...es
          .filter((footEvent) => footEvent.contact === "Down")
          .map((footEvent) => footEvent.vertical),
      );
    assert.isAbove(peak(fast), peak(easy));
    for (const footEvent of fast)
      if (footEvent.contact === "Down" && footEvent.t > 0.5) assert.isAbove(footEvent.fz, 0);
  });

  it("turns on the spot by pivoting and stepping", () => {
    const {
      w: walker,
      events,
      slip,
    } = walk((time) => ({ x: 0, z: 0, heading: Math.PI * Math.min(1, time) }), 2, "Free");
    assert.strictEqual(slip, 0);
    const downs = events.filter((event) => event.contact === "Down");
    assert.isAtLeast(downs.length, 2);
    for (const down of downs) assert.strictEqual(down.kind, "Step");
    for (const foot of walker.feet) assert.isTrue(foot.planted);
  });

  it("takes off and lands again with a footfall", () => {
    const walker = Gait.newWalker({ t: 0, x: 0, z: 0, heading: 0 }, standing(0, 0, 0));
    const events: Array<Gait.FootEvent> = [];
    Gait.takeOff(walker, standing(0, 0, 0), events);
    assert.deepStrictEqual(
      events.map((event) => event.contact),
      ["Up", "Up"],
    );
    Gait.moveBody(walker, { t: 0.4, x: 0, z: 0.5, heading: 0 }, "Free");
    Gait.stepFeet(walker, standing(0, 0.5, 0), Gait.DEFAULT_SETTINGS, events);
    assert.deepStrictEqual(
      events.slice(2).map((event) => event.contact),
      ["Down", "Down"],
    );
  });

  it("reports a jump in the body's place so the caller can start again", () => {
    const walker = Gait.newWalker({ t: 0, x: 0, z: 0, heading: 0 }, standing(0, 0, 0));
    assert.isFalse(Gait.moveBody(walker, { t: DT, x: 30, z: 0, heading: 0 }, "Gait"));
  });
});
