import * as Xpbd from "../../src/Xpbd.ts";

// A chain of 20 capsule links hung from a static anchor, swinging.
export const chain = () => {
  const world = Xpbd.make({ ground: false });
  let parent = Xpbd.addCapsule(world, {
    mass: Infinity,
    a: [0, 0, 0],
    b: [0, 0, 0],
    radius: 0.02,
    position: [0, 5, 0],
  });
  for (let index = 0; index < 20; index++) {
    const link = Xpbd.addCapsule(world, {
      mass: 1,
      a: [-0.1, 0, 0],
      b: [0.1, 0, 0],
      radius: 0.02,
      position: [0.1 + index * 0.2, 5, 0],
    });
    world.joints.push({
      parent,
      child: link,
      inParent: index === 0 ? [0, 0, 0] : [0.1, 0, 0],
      inChild: [-0.1, 0, 0],
      target: Float64Array.of(0, 0, 0, 1),
      muscle: { omega: 0, zeta: 0 },
    });
    parent = link;
  }
  return world;
};

// 100 logs dropped in a heap, colliding with each other.
export const heap = () => {
  const world = Xpbd.make({ collisions: true, rollingFriction: 0.05 });
  for (let index = 0; index < 100; index++)
    Xpbd.addCapsule(world, {
      mass: 1,
      a: [0, 0, -0.25],
      b: [0, 0, 0.25],
      radius: 0.05,
      position: [
        ((index % 10) - 4.5) * 0.12,
        0.06 + Math.floor(index / 10) * 0.11,
        (index % 3) * 0.05,
      ],
    });
  return world;
};
