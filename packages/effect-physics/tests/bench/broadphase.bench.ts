import { it } from "@effect/vitest";
import * as Broadphase from "../../src/Broadphase.ts";
import * as Vector3Columns from "../../src/Vector3Columns.ts";
import { hash } from "./inputs.ts";

// 2,000 boxes 0.5 to 1 across, scattered through a cube 30 across.
const count = 2000;
const bounds = { min: Vector3Columns.make(count), max: Vector3Columns.make(count) };
for (let index = 0; index < count; index++) {
  const size = 0.75 + hash(4 * index + 4) / 2;
  bounds.min.x[index] = 30 * (hash(4 * index + 1) + 0.5);
  bounds.min.y[index] = 30 * (hash(4 * index + 2) + 0.5);
  bounds.min.z[index] = 30 * (hash(4 * index + 3) + 0.5);
  bounds.max.x[index] = bounds.min.x[index] + size;
  bounds.max.y[index] = bounds.min.y[index] + size;
  bounds.max.z[index] = bounds.min.z[index] + size;
}
const pairs = Broadphase.makePairs();
const hash1 = Broadphase.makeSpatialHash(1);
const sweep = Broadphase.makeSweepAndPrune();
let sink = 0;

it("Broadphase: 2000 boxes", async ({ bench }) => {
  await bench.compare(
    bench("bruteForce", () => {
      Broadphase.bruteForce(pairs, bounds, count);
      sink += pairs.count;
    }),
    bench("spatialHash", () => {
      Broadphase.spatialHash(pairs, hash1, bounds, count);
      sink += pairs.count;
    }),
    bench("sweepAndPrune (order kept)", () => {
      Broadphase.sweepAndPrune(pairs, sweep, bounds, count);
      sink += pairs.count;
    }),
  );
  return sink;
});
