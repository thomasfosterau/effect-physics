import { bench, heading } from "./bench.ts";
import * as Xpbd from "../src/Xpbd.ts";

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

heading("one 60 Hz frame, 20 substeps");
const swinging = chain();
bench("chain of 20 jointed links", () => Xpbd.step(swinging, 1 / 60));
const heaped = heap();
for (let i = 0; i < 60; i++) Xpbd.step(heaped, 1 / 60);
bench("heap of 100 colliding logs", () => Xpbd.step(heaped, 1 / 60));
