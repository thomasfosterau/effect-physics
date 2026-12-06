import { assert, describe, it } from "@effect/vitest";
import * as Narrowphase from "../src/Narrowphase.ts";

// A small deterministic stream of doubles for the tests.
const lcg = (seed: number) => {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
};

const point = (next: () => number, scale = 2) => [
  (next() - 0.5) * scale,
  (next() - 0.5) * scale,
  (next() - 0.5) * scale,
];

const distance = (a: ArrayLike<number>, b: ArrayLike<number>) =>
  Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** The capsule's core, sampled. */
const core = (c: ArrayLike<number>, n = 200) =>
  Array.from({ length: n + 1 }, (_, i) => [
    c[0] + (c[3] - c[0]) * (i / n),
    c[1] + (c[4] - c[1]) * (i / n),
    c[2] + (c[5] - c[2]) * (i / n),
  ]);

/** Least distance between two capsules' cores, by sampling. */
const sampledDistance = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  let best = Infinity;
  for (const p of core(a, 100)) for (const q of core(b, 100)) best = Math.min(best, distance(p, q));
  return best;
};

/** Least distance between two capsules' cores, exactly (checked against sampling below). */
const coreDistance = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  const p = new Float64Array(3);
  const q = new Float64Array(3);
  Narrowphase.closestPointsSegmentSegment(
    p,
    q,
    [a[0], a[1], a[2]],
    [a[3], a[4], a[5]],
    [b[0], b[1], b[2]],
    [b[3], b[4], b[5]],
  );
  return distance(p, q);
};

const moved = (body: ArrayLike<number>, n: ArrayLike<number>, d: number, points: number) => {
  const out = Array.from(body);
  for (let k = 0; k < points; k++) for (let c = 0; c < 3; c++) out[3 * k + c] += n[c] * d;
  return out;
};

describe("closest points", () => {
  it("segment–segment is no farther than any sampled pair, and lies on both", () => {
    const next = lcg(1);
    const p = new Float64Array(3);
    const q = new Float64Array(3);
    for (let trial = 0; trial < 200; trial++) {
      const a = [...point(next), ...point(next), 0];
      const b = [...point(next), ...point(next), 0];
      // Parallel and degenerate segments too.
      if (trial % 10 === 0)
        b.splice(3, 3, b[0] + a[3] - a[0], b[1] + a[4] - a[1], b[2] + a[5] - a[2]);
      if (trial % 17 === 0) a.splice(3, 3, a[0], a[1], a[2]);
      Narrowphase.closestPointsSegmentSegment(
        p,
        q,
        a.slice(0, 3),
        a.slice(3, 6),
        b.slice(0, 3),
        b.slice(3, 6),
      );
      assert.isBelow(distance(p, q), sampledDistance(a, b) + 1e-9);
      assert.isBelow(Narrowphase.capsuleDistance([...a.slice(0, 6), 0], p), 1e-9);
      assert.isBelow(Narrowphase.capsuleDistance([...b.slice(0, 6), 0], q), 1e-9);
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
      const a = [...point(next), ...point(next), 0.1 + next() * 0.3];
      const b = [...point(next), ...point(next), 0.1 + next() * 0.3];
      const overlap = a[6] + b[6] - coreDistance(a, b);
      const hit = Narrowphase.capsuleCapsule(contact, a, b);
      assert.strictEqual(hit, overlap > 0);
      if (!hit) continue;
      hits++;
      assert.isBelow(Math.abs(contact[3] - overlap), 1e-9);
      assert.isBelow(Math.abs(Math.hypot(contact[0], contact[1], contact[2]) - 1), 1e-12);
      const out = moved(a, contact, contact[3] + 1e-6, 2);
      assert.isAbove(coreDistance(out, b), a[6] + b[6] - 1e-9);
    }
    assert.isAbove(hits, 50);
  });

  it("sphere–sphere and sphere–capsule agree with capsules whose ends meet", () => {
    const next = lcg(3);
    const viaCapsule = Narrowphase.makeContact();
    for (let trial = 0; trial < 200; trial++) {
      const s = [...point(next), 0.2 + next() * 0.5];
      const t = [...point(next), 0.2 + next() * 0.5];
      const c = [...point(next), ...point(next), 0.1 + next() * 0.3];
      const asCapsule = (x: ReadonlyArray<number>) => [x[0], x[1], x[2], x[0], x[1], x[2], x[3]];
      assert.strictEqual(
        Narrowphase.sphereSphere(contact, s, t),
        Narrowphase.capsuleCapsule(viaCapsule, asCapsule(s), asCapsule(t)),
      );
      assert.strictEqual(
        Narrowphase.sphereCapsule(contact, s, c),
        Narrowphase.capsuleCapsule(viaCapsule, asCapsule(s), c),
      );
      if (Narrowphase.sphereCapsule(contact, s, c)) {
        Narrowphase.capsuleCapsule(viaCapsule, asCapsule(s), c);
        for (let k = 0; k < 7; k++) assert.isBelow(Math.abs(contact[k] - viaCapsule[k]), 1e-9);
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
      const s = [...point(next, 2.4), 0.05 + next() * 0.3];
      const sdf = Narrowphase.boxSignedDistance(box, s) - s[3];
      const hit = Narrowphase.sphereBox(contact, s, box);
      assert.strictEqual(hit, sdf <= 0);
      if (hit) {
        if (Narrowphase.boxSignedDistance(box, s) < 0) inside++;
        assert.isBelow(Math.abs(contact[3] + sdf), 1e-9);
        const out = moved(s, contact, contact[3], 1);
        assert.isBelow(Math.abs(Narrowphase.boxSignedDistance(box, out) - s[3]), 1e-9);
      }
      const c = [...point(next, 2.4), ...point(next, 2.4), 0.05 + next() * 0.2];
      let least = Infinity;
      for (const p of core(c, 400)) least = Math.min(least, Narrowphase.boxSignedDistance(box, p));
      if (Narrowphase.capsuleBox(contact, c, box)) {
        // Sampling overestimates the least distance, so the true depth is a little deeper.
        assert.isAbove(contact[3], c[6] - least - 1e-12);
        // The signed distance changes at most 1 per unit along the core, so by half a sample step.
        assert.isBelow(contact[3], c[6] - least + distance(c, c.slice(3)) / 800 + 1e-9);
      } else assert.isAbove(least, c[6] - 1e-6);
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
    for (const c of [first, second]) {
      assert.deepStrictEqual(Array.from(c).slice(0, 3), [0, 1, 0]);
      assert.isBelow(Math.abs(c[3] - 0.01), 1e-12);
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
