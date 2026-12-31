import { assert, describe, it } from "@effect/vitest";
import * as Broadphase from "../src/Broadphase.ts";
import * as Vector3Columns from "../src/Vector3Columns.ts";

const lcg = (seed: number) => {
  let shifted = seed >>> 0;
  return () => {
    shifted = (Math.imul(shifted, 1664525) + 1013904223) >>> 0;
    return shifted / 4294967296;
  };
};

const randomBounds = (count: number, seed: number, spread = 10, size = 1) => {
  const next = lcg(seed);
  const bounds = { min: Vector3Columns.make(count), max: Vector3Columns.make(count) };
  for (let index = 0; index < count; index++) {
    for (const axis of ["x", "y", "z"] as const) {
      const lo = (next() - 0.5) * spread;
      // Mostly small boxes, a few large ones spanning many cells.
      const extent = (index % 25 === 0 ? 4 : 1) * size * next();
      bounds.min[axis][index] = lo;
      bounds.max[axis][index] = lo + extent;
    }
  }
  return bounds;
};

const sorted = (pairs: Broadphase.Pairs) =>
  Array.from(
    { length: pairs.count },
    (_, index) => pairs.first[index] * 100_000 + pairs.second[index],
  ).toSorted((left, index) => left - index);

describe("broadphase", () => {
  it("the spatial hash and sweep-and-prune find exactly the brute-force pairs", () => {
    for (const [count, seed, cellSize, buckets] of [
      [300, 1, 1, 4096],
      [300, 2, 0.25, 64],
      [500, 3, 3, 16],
      [1, 4, 1, 16],
      [0, 5, 1, 16],
    ] as const) {
      const bounds = randomBounds(count, seed);
      const expected = sorted(Broadphase.bruteForce(Broadphase.makePairs(), bounds, count));
      const hash = Broadphase.makeSpatialHash(cellSize, buckets);
      assert.deepStrictEqual(
        sorted(Broadphase.spatialHash(Broadphase.makePairs(4), hash, bounds, count)),
        expected,
      );
      assert.deepStrictEqual(
        sorted(
          Broadphase.sweepAndPrune(
            Broadphase.makePairs(4),
            Broadphase.makeSweepAndPrune(),
            bounds,
            count,
          ),
        ),
        expected,
      );
      if (count > 100) assert.isAbove(expected.length, 10);
    }
  });

  it("stays exact as boxes move between calls, reusing its storage", () => {
    const count = 200;
    const bounds = randomBounds(count, 6);
    const next = lcg(7);
    const pairs = Broadphase.makePairs();
    const sweep = Broadphase.makeSweepAndPrune();
    const hash = Broadphase.makeSpatialHash(1, 256);
    for (let frame = 0; frame < 20; frame++) {
      for (let index = 0; index < count; index++)
        for (const axis of ["x", "y", "z"] as const) {
          const product = (next() - 0.5) * 0.3;
          bounds.min[axis][index] += product;
          bounds.max[axis][index] += product;
        }
      const expected = sorted(Broadphase.bruteForce(Broadphase.makePairs(), bounds, count));
      assert.deepStrictEqual(
        sorted(Broadphase.sweepAndPrune(pairs, sweep, bounds, count)),
        expected,
      );
      assert.deepStrictEqual(sorted(Broadphase.spatialHash(pairs, hash, bounds, count)), expected);
    }
  });

  it("reports each pair once, smaller index first, and touching boxes as overlapping", () => {
    const bounds = { min: Vector3Columns.make(3), max: Vector3Columns.make(3) };
    for (const [index, xCoord] of [
      [0, 0],
      [1, 1],
      [2, 0.5],
    ] as const) {
      bounds.min.x[index] = xCoord;
      bounds.max.x[index] = xCoord + 1;
      bounds.max.y[index] = 1;
      bounds.max.z[index] = 1;
    }
    const pairs = Broadphase.spatialHash(
      Broadphase.makePairs(),
      Broadphase.makeSpatialHash(0.3),
      bounds,
      3,
    );
    assert.deepStrictEqual(sorted(pairs), [1, 2, 100_002]);
  });
});
