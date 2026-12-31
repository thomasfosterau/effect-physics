import { assert, describe, it } from "@effect/vitest";
import * as Narrowphase from "../src/Narrowphase.ts";

// A small deterministic stream of doubles for the tests.
const lcg = (seed: number) => {
  let shifted = seed >>> 0;
  return () => {
    shifted = (Math.imul(shifted, 1664525) + 1013904223) >>> 0;
    return shifted / 4294967296;
  };
};

const point = (next: () => number, scale = 2) => [
  (next() - 0.5) * scale,
  (next() - 0.5) * scale,
  (next() - 0.5) * scale,
];

const distance = (left: ArrayLike<number>, right: ArrayLike<number>) =>
  Math.hypot(left[0] - right[0], left[1] - right[1], left[2] - right[2]);

/** The capsule's core, sampled. */
const core = (current: ArrayLike<number>, count = 200) =>
  Array.from({ length: count + 1 }, (_, index) => [
    current[0] + (current[3] - current[0]) * (index / count),
    current[1] + (current[4] - current[1]) * (index / count),
    current[2] + (current[5] - current[2]) * (index / count),
  ]);

/** Least distance between two capsules' cores, by sampling. */
const sampledDistance = (left: ArrayLike<number>, right: ArrayLike<number>) => {
  let best = Infinity;
  for (const value of core(left, 100))
    for (const quotient of core(right, 100)) best = Math.min(best, distance(value, quotient));
  return best;
};

/** Least distance between two capsules' cores, exactly (checked against sampling below). */
const coreDistance = (left: ArrayLike<number>, right: ArrayLike<number>) => {
  const position = new Float64Array(3);
  const quaternion = new Float64Array(3);
  Narrowphase.closestPointsSegmentSegment(
    position,
    quaternion,
    [left[0], left[1], left[2]],
    [left[3], left[4], left[5]],
    [right[0], right[1], right[2]],
    [right[3], right[4], right[5]],
  );
  return distance(position, quaternion);
};

const moved = (
  body: ArrayLike<number>,
  normal: ArrayLike<number>,
  value: number,
  points: number,
) => {
  const out = Array.from(body);
  for (let position = 0; position < points; position++)
    for (let code = 0; code < 3; code++) out[3 * position + code] += normal[code] * value;
  return out;
};

describe("closest points", () => {
  it("segment–segment is no farther than any sampled pair, and lies on both", () => {
    const next = lcg(1);
    const position = new Float64Array(3);
    const quaternion = new Float64Array(3);
    for (let trial = 0; trial < 200; trial++) {
      const first = [...point(next), ...point(next), 0];
      const second = [...point(next), ...point(next), 0];
      // Parallel and degenerate segments too.
      if (trial % 10 === 0)
        second.splice(
          3,
          3,
          second[0] + first[3] - first[0],
          second[1] + first[4] - first[1],
          second[2] + first[5] - first[2],
        );
      if (trial % 17 === 0) first.splice(3, 3, first[0], first[1], first[2]);
      Narrowphase.closestPointsSegmentSegment(
        position,
        quaternion,
        first.slice(0, 3),
        first.slice(3, 6),
        second.slice(0, 3),
        second.slice(3, 6),
      );
      assert.isBelow(distance(position, quaternion), sampledDistance(first, second) + 1e-9);
      assert.isBelow(Narrowphase.capsuleDistance([...first.slice(0, 6), 0], position), 1e-9);
      assert.isBelow(Narrowphase.capsuleDistance([...second.slice(0, 6), 0], quaternion), 1e-9);
    }
  });

  it("point on segment clamps to the ends", () => {
    const out = new Float64Array(3);
    assert.deepStrictEqual(
      Array.from(Narrowphase.closestPointOnSegment(out, [0, 0, 0], [1, 0, 0], [2, 1, 0])),
      [1, 0, 0],
    );
    assert.deepStrictEqual(
      Array.from(Narrowphase.closestPointOnSegment(out, [0, 0, 0], [1, 0, 0], [0.5, 1, 0])),
      [0.5, 0, 0],
    );
    assert.deepStrictEqual(
      Array.from(Narrowphase.closestPointOnSegment(out, [1, 1, 1], [1, 1, 1], [0, 0, 0])),
      [1, 1, 1],
    );
  });
});

describe("contacts", () => {
  const contact = Narrowphase.makeContact();

  it("capsule–capsule: depth is the overlap, and pushing the first out by it separates them", () => {
    const next = lcg(2);
    let hits = 0;
    for (let trial = 0; trial < 300; trial++) {
      const first = [...point(next), ...point(next), 0.1 + next() * 0.3];
      const second = [...point(next), ...point(next), 0.1 + next() * 0.3];
      const overlap = first[6] + second[6] - coreDistance(first, second);
      const hit = Narrowphase.capsuleCapsule(contact, first, second);
      assert.strictEqual(hit, overlap > 0);
      if (!hit) continue;
      hits++;
      assert.isBelow(Math.abs(contact[3] - overlap), 1e-9);
      assert.isBelow(Math.abs(Math.hypot(contact[0], contact[1], contact[2]) - 1), 1e-12);
      const out = moved(first, contact, contact[3] + 1e-6, 2);
      assert.isAbove(coreDistance(out, second), first[6] + second[6] - 1e-9);
    }
    assert.isAbove(hits, 50);
  });

  it("sphere–sphere and sphere–capsule agree with capsules whose ends meet", () => {
    const next = lcg(3);
    const viaCapsule = Narrowphase.makeContact();
    for (let trial = 0; trial < 200; trial++) {
      const scale = [...point(next), 0.2 + next() * 0.5];
      const time = [...point(next), 0.2 + next() * 0.5];
      const code = [...point(next), ...point(next), 0.1 + next() * 0.3];
      const asCapsule = (xCoord: ReadonlyArray<number>) => [
        xCoord[0],
        xCoord[1],
        xCoord[2],
        xCoord[0],
        xCoord[1],
        xCoord[2],
        xCoord[3],
      ];
      assert.strictEqual(
        Narrowphase.sphereSphere(contact, scale, time),
        Narrowphase.capsuleCapsule(viaCapsule, asCapsule(scale), asCapsule(time)),
      );
      assert.strictEqual(
        Narrowphase.sphereCapsule(contact, scale, code),
        Narrowphase.capsuleCapsule(viaCapsule, asCapsule(scale), code),
      );
      if (Narrowphase.sphereCapsule(contact, scale, code)) {
        Narrowphase.capsuleCapsule(viaCapsule, asCapsule(scale), code);
        for (let position = 0; position < 7; position++)
          assert.isBelow(Math.abs(contact[position] - viaCapsule[position]), 1e-9);
      }
    }
  });

  it("sphere–sphere: the contact point is midway between the surfaces", () => {
    assert.isTrue(Narrowphase.sphereSphere(contact, [0, 0, 0, 1], [1.5, 0, 0, 1]));
    assert.deepStrictEqual(Array.from(contact), [-1, 0, 0, 0.5, 0.75, 0, 0]);
    // Concentric: pushed apart along +y.
    assert.isTrue(Narrowphase.sphereSphere(contact, [0, 0, 0, 1], [0, 0, 0, 0.5]));
    assert.deepStrictEqual(Array.from(contact).slice(0, 4), [0, 1, 0, 1.5]);
  });

  it("against a plane: the normal is the plane's, at the deeper end", () => {
    const ground = [0, 1, 0, 0];
    assert.isFalse(Narrowphase.spherePlane(contact, [0, 2, 0, 1], ground));
    assert.isTrue(Narrowphase.spherePlane(contact, [0, 0.5, 0, 1], ground));
    assert.deepStrictEqual(Array.from(contact), [0, 1, 0, 0.5, 0, -0.25, 0]);
    assert.isTrue(Narrowphase.capsulePlane(contact, [0, 1, 0, 2, 0.2, 0, 0.5], ground));
    assert.deepStrictEqual(Array.from(contact).slice(0, 4), [0, 1, 0, 0.3]);
    assert.strictEqual(contact[4], 2);
    assert.isTrue(Narrowphase.boxPlane(contact, [0, -0.1, 0, 1, 1, 1], ground));
    assert.isBelow(Math.abs(contact[3] - 0.1), 1e-12);
  });

  it("sphere–box and capsule–box: pushing out by the depth just clears the box", () => {
    const next = lcg(4);
    const box = [-0.5, -0.3, -0.4, 0.5, 0.3, 0.4];
    let inside = 0;
    for (let trial = 0; trial < 300; trial++) {
      const scale = [...point(next, 2.4), 0.05 + next() * 0.3];
      const sdf = Narrowphase.boxSignedDistance(box, scale) - scale[3];
      const hit = Narrowphase.sphereBox(contact, scale, box);
      assert.strictEqual(hit, sdf <= 0);
      if (hit) {
        if (Narrowphase.boxSignedDistance(box, scale) < 0) inside++;
        assert.isBelow(Math.abs(contact[3] + sdf), 1e-9);
        const out = moved(scale, contact, contact[3], 1);
        assert.isBelow(Math.abs(Narrowphase.boxSignedDistance(box, out) - scale[3]), 1e-9);
      }
      const code = [...point(next, 2.4), ...point(next, 2.4), 0.05 + next() * 0.2];
      let least = Infinity;
      for (const value of core(code, 400))
        least = Math.min(least, Narrowphase.boxSignedDistance(box, value));
      if (Narrowphase.capsuleBox(contact, code, box)) {
        // Sampling overestimates the least distance, so the true depth is a little deeper.
        assert.isAbove(contact[3], code[6] - least - 1e-12);
        // The signed distance changes at most 1 per unit along the core, so by half a sample step.
        assert.isBelow(contact[3], code[6] - least + distance(code, code.slice(3)) / 800 + 1e-9);
      } else assert.isAbove(least, code[6] - 1e-6);
    }
    assert.isAbove(inside, 5);
  });

  it("capsule–box: the least distance exactly, at the edges of the search", () => {
    const box = [-1, -1, -1, 1, 1, 1];
    // A point: just a sphere.
    assert.isTrue(Narrowphase.capsuleBox(contact, [0, 1.2, 0, 0, 1.2, 0, 0.3], box));
    assert.isBelow(Math.abs(contact[3] - 0.1), 1e-12);
    // Along a face, outside: every point is as close; depth is exact.
    assert.isTrue(Narrowphase.capsuleBox(contact, [-3, 1.1, 0, 3, 1.1, 0, 0.2], box));
    assert.isBelow(Math.abs(contact[3] - 0.1), 1e-12);
    // Through the middle: deepest at the centre, a whole half-size in.
    assert.isTrue(Narrowphase.capsuleBox(contact, [-3, 0, 0, 3, 0, 0, 0.1], box));
    assert.isBelow(Math.abs(contact[3] - 1.1), 1e-12);
    // Past a corner, the least distance is to the edge, between breakpoints.
    assert.isTrue(Narrowphase.capsuleBox(contact, [2, 1.05, -3, -2, 1.05, 3, 0.1], box));
    assert.isBelow(Math.abs(contact[3] - 0.05), 1e-12);
  });

  it("box–box: least overlap, pushing the first out", () => {
    assert.isFalse(Narrowphase.boxBox(contact, [0, 0, 0, 1, 1, 1], [2, 0, 0, 3, 1, 1]));
    assert.isTrue(Narrowphase.boxBox(contact, [0, 0, 0, 1, 1, 1], [0.9, 0.2, 0.1, 3, 3, 3]));
    assert.deepStrictEqual(Array.from(contact).slice(0, 3), [-1, 0, 0]);
    assert.isBelow(Math.abs(contact[3] - 0.1), 1e-12);
  });

  it("box–box: a box spanning the other is pushed clear, not by the overlap's width", () => {
    // A thin wall through the unit cube: the cube must move 0.5 along +x to clear it.
    assert.isTrue(Narrowphase.boxBox(contact, [0, 0, 0, 1, 1, 1], [0.4, -5, -5, 0.5, 5, 5]));
    assert.deepStrictEqual(Array.from(contact).slice(0, 3), [1, 0, 0]);
    assert.isBelow(Math.abs(contact[3] - 0.5), 1e-12);
    // And the other way round: the wall moves 0.5 along −x.
    assert.isTrue(Narrowphase.boxBox(contact, [0.4, -5, -5, 0.5, 5, 5], [0, 0, 0, 1, 1, 1]));
    assert.deepStrictEqual(Array.from(contact).slice(0, 3), [-1, 0, 0]);
    assert.isBelow(Math.abs(contact[3] - 0.5), 1e-12);
  });

  it("capsule manifold: two contacts for capsules side by side, one otherwise", () => {
    const first = Narrowphase.makeContact();
    const second = Narrowphase.makeContact();
    // A log lying along another, overlapping it from x = 0 to 1.
    assert.strictEqual(
      Narrowphase.capsuleCapsuleManifold(
        first,
        second,
        [-1, 0.19, 0, 1, 0.19, 0, 0.1],
        [0, 0, 0, 2, 0, 0, 0.1],
      ),
      2,
    );
    assert.deepStrictEqual([first[4], second[4]], [0, 1]);
    for (const current of [first, second]) {
      assert.deepStrictEqual(Array.from(current).slice(0, 3), [0, 1, 0]);
      assert.isBelow(Math.abs(current[3] - 0.01), 1e-12);
    }
    // Crossed: one.
    assert.strictEqual(
      Narrowphase.capsuleCapsuleManifold(
        first,
        second,
        [0, 0.19, -1, 0, 0.19, 1, 0.1],
        [-1, 0, 0, 1, 0, 0, 0.1],
      ),
      1,
    );
    // Parallel but apart: none.
    assert.strictEqual(
      Narrowphase.capsuleCapsuleManifold(
        first,
        second,
        [0, 1, 0, 1, 1, 0, 0.1],
        [0, 0, 0, 1, 0, 0, 0.1],
      ),
      0,
    );
  });

  it("capsule bounds", () => {
    assert.deepStrictEqual(
      Array.from(Narrowphase.capsuleBounds(new Float64Array(6), [0, 1, 2, -1, 3, 2, 0.5])),
      [-1.5, 0.5, 1.5, 0.5, 3.5, 2.5],
    );
  });
});
