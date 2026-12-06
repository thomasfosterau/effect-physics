import { it } from "@effect/vitest";
import * as Xpbd from "../../src/Xpbd.ts";

// A chain of 20 capsule links hung from a static anchor, swinging.
const chain = () => {
  const world = Xpbd.make({ ground: false });
  let parent = Xpbd.addCapsule(world, {
    mass: Infinity,
    a: [0, 0, 0],
    b: [0, 0, 0],
    radius: 0.02,
    position: [0, 5, 0],
  });
  for (let i = 0; i < 20; i++) {
    const link = Xpbd.addCapsule(world, {
      mass: 1,
      a: [-0.1, 0, 0],
      b: [0.1, 0, 0],
      radius: 0.02,
      position: [0.1 + i * 0.2, 5, 0],
    });
    world.joints.push({
      parent,
      child: link,
      inParent: i === 0 ? [0, 0, 0] : [0.1, 0, 0],
      inChild: [-0.1, 0, 0],
      target: Float64Array.of(0, 0, 0, 1),
      muscle: { omega: 0, zeta: 0 },
    });
    parent = link;
  }
  return world;
};

// 100 logs dropped in a heap, colliding with each other.
const heap = () => {
  const world = Xpbd.make({ collisions: true, contactIterations: 2, rollingFriction: 0.05 });
  for (let i = 0; i < 100; i++)
    Xpbd.addCapsule(world, {
      mass: 1,
      a: [0, 0, -0.25],
      b: [0, 0, 0.25],
      radius: 0.05,
      position: [((i % 10) - 4.5) * 0.12, 0.06 + Math.floor(i / 10) * 0.11, (i % 3) * 0.05],
    });
  return world;
};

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
for (let i = 0; i < 30; i++) Xpbd.step(swinging, 1 / 60);
const resetChain = snapshot(swinging);
const heaped = heap();
for (let i = 0; i < 60; i++) Xpbd.step(heaped, 1 / 60);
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
