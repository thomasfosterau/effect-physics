import { it } from "@effect/vitest";
import * as Xpbd from "../../src/Xpbd.ts";
import { chain, heap } from "./scenes.ts";

// Each benchmark steps the same frame every time: the bodies' state is put
// back before each step, so a faster build doesn't time a later, calmer scene.
const snapshot = (world: Xpbd.World) => {
  const fields = [
    world.position,
    world.orientation,
    world.velocity,
    world.angularVelocity,
    world.previousPosition,
    world.previousOrientation,
  ].map((field) => field.slice());
  const pass = world.pass;
  return () => {
    world.position.set(fields[0]);
    world.orientation.set(fields[1]);
    world.velocity.set(fields[2]);
    world.angularVelocity.set(fields[3]);
    world.previousPosition.set(fields[4]);
    world.previousOrientation.set(fields[5]);
    world.pass = pass;
  };
};

const swinging = chain();
for (let index = 0; index < 30; index++) Xpbd.step(swinging, 1 / 60);
const resetChain = snapshot(swinging);
const heaped = heap();
for (let index = 0; index < 60; index++) Xpbd.step(heaped, 1 / 60);
const resetHeap = snapshot(heaped);
let sink = 0;

it("Xpbd: one 60 Hz frame, 20 substeps", async ({ bench }) => {
  await bench.compare(
    bench("chain of 20 jointed links", () => {
      resetChain();
      Xpbd.step(swinging, 1 / 60);
      sink += swinging.position[3];
    }),
    bench("heap of 100 colliding logs", () => {
      resetHeap();
      Xpbd.step(heaped, 1 / 60);
      sink += heaped.position[3];
    }),
  );
  return sink;
});
