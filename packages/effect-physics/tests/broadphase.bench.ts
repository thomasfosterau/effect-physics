import { bench, heading } from "./bench.ts";
import * as Broadphase from "../src/Broadphase.ts";
import * as Vector3Columns from "../src/Vector3Columns.ts";

// Boxes about 1 across, scattered through a cube 30 across.
const count = 2000;
let seed = 1;
const next = () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
};
const bounds = { min: Vector3Columns.make(count), max: Vector3Columns.make(count) };
for (let i = 0; i < count; i++)
  for (const axis of ["x", "y", "z"] as const) {
    bounds.min[axis][i] = next() * 30;
    bounds.max[axis][i] = bounds.min[axis][i] + 0.5 + next() * 0.5;
  }

const pairs = Broadphase.makePairs();
const hash = Broadphase.makeSpatialHash(1);
const sweep = Broadphase.makeSweepAndPrune();

heading(`${count} boxes`);
bench("bruteForce", () => Broadphase.bruteForce(pairs, bounds, count));
bench("spatialHash", () => Broadphase.spatialHash(pairs, hash, bounds, count));
bench("sweepAndPrune (order kept)", () => Broadphase.sweepAndPrune(pairs, sweep, bounds, count));
