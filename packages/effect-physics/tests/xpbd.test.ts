import { assert, describe, it } from "@effect/vitest";
import type * as Types from "effect/Types";
import * as Narrowphase from "../src/Narrowphase.ts";
import * as Xpbd from "../src/Xpbd.ts";
import * as Reference from "./reference/ragdoll.ts";

const LIMP = { omega: 0, zeta: 0 };
const IDENTITY = [0, 0, 0, 1];
const axisAngle = (xCoord: number, yCoord: number, zCoord: number, angle: number) => {
  const sine = Math.sin(angle / 2);
  return [xCoord * sine, yCoord * sine, zCoord * sine, Math.cos(angle / 2)];
};

interface JointSpec {
  readonly target?: ReadonlyArray<number>;
  readonly muscle?: Xpbd.Muscle;
  readonly hinge?: {
    readonly axis: ReadonlyArray<number>;
    readonly min: number;
    readonly max: number;
  };
  readonly cone?: number;
}

/**
 * slop-cricket's test scene: two 0.4 m rods, one above the other, joined end
 * to end at y = 1. Its ragdoll has no velocity solve.
 */
const twoRods = (spec: JointSpec = {}, support = { omega: 60, zeta: 1 }) => {
  const world = Xpbd.make({ friction: 0.8, velocitySolve: false });
  const upper = Xpbd.addCapsule(world, {
    mass: 4,
    a: [0, -0.2, 0],
    b: [0, 0.2, 0],
    radius: 0.05,
    position: [0, 1.2, 0],
  });
  const lower = Xpbd.addCapsule(world, {
    mass: 2,
    a: [0, -0.2, 0],
    b: [0, 0.2, 0],
    radius: 0.04,
    position: [0, 0.8, 0],
  });
  const joint: Types.Mutable<Xpbd.Joint> = {
    parent: upper,
    child: lower,
    inParent: [0, -0.2, 0],
    inChild: [0, 0.2, 0],
    target: Float64Array.from(spec.target ?? IDENTITY),
    muscle: { ...(spec.muscle ?? LIMP) },
  };
  if (spec.hinge) joint.hinge = spec.hinge;
  if (spec.cone) joint.cone = spec.cone;
  world.joints.push(joint);
  world.drives.push({
    body: upper,
    position: Float64Array.of(0, 1.2, 0),
    orientation: Float64Array.from(IDENTITY),
    muscle: { ...support },
  });

  const firstCallback = (amount: ReadonlyArray<number>) => ({
    x: amount[0],
    y: amount[1],
    z: amount[2],
  });
  const secondCallback = (amount: ReadonlyArray<number>) => ({
    x: amount[0],
    y: amount[1],
    z: amount[2],
    w: amount[3],
  });
  const referenceJoint: Types.Mutable<Reference.Joint> = {
    parent: 0,
    child: 1,
    inParent: firstCallback([0, -0.2, 0]),
    inChild: firstCallback([0, 0.2, 0]),
    target: secondCallback(spec.target ?? IDENTITY),
    muscle: { ...(spec.muscle ?? LIMP) },
  };
  if (spec.hinge)
    referenceJoint.hinge = {
      axis: firstCallback(spec.hinge.axis),
      min: spec.hinge.min,
      max: spec.hinge.max,
    };
  if (spec.cone) referenceJoint.cone = spec.cone;
  const reference: Reference.Ragdoll = {
    bodies: [
      Reference.capsuleBody({
        mass: 4,
        a: firstCallback([0, -0.2, 0]),
        b: firstCallback([0, 0.2, 0]),
        radius: 0.05,
        position: firstCallback([0, 1.2, 0]),
      }),
      Reference.capsuleBody({
        mass: 2,
        a: firstCallback([0, -0.2, 0]),
        b: firstCallback([0, 0.2, 0]),
        radius: 0.04,
        position: firstCallback([0, 0.8, 0]),
      }),
    ],
    joints: [referenceJoint],
    root: 0,
    support: {
      position: firstCallback([0, 1.2, 0]),
      orientation: secondCallback(IDENTITY),
      muscle: { ...support },
    },
    gravity: 9.81,
    friction: 0.8,
  };
  return { reference, world };
};

const run = (world: Xpbd.World, seconds: number, each?: () => void) => {
  for (let time = 0; time < seconds; time += 1 / 60) {
    Xpbd.step(world, 1 / 60);
    each?.();
  }
};

const gapOf = (world: Xpbd.World) => {
  const joint = world.joints[0];
  const firstPointOnResult = Xpbd.pointOn(new Float64Array(3), world, joint.parent, joint.inParent);
  const secondPointOnResult = Xpbd.pointOn(new Float64Array(3), world, joint.child, joint.inChild);
  return Math.hypot(
    firstPointOnResult[0] - secondPointOnResult[0],
    firstPointOnResult[1] - secondPointOnResult[1],
    firstPointOnResult[2] - secondPointOnResult[2],
  );
};

const relativeRotation = (world: Xpbd.World) =>
  Xpbd.toRotationVector(
    new Float64Array(3),
    Xpbd.jointRotation(new Float64Array(4), world, world.joints[0]),
  );

/** Copies the reference's state into the world, so each frame is compared from the same start. */
const sync = (scene: ReturnType<typeof twoRods>) => {
  const { reference, world } = scene;
  reference.bodies.forEach((body, index) => {
    world.position.set([body.position.x, body.position.y, body.position.z], 3 * index);
    const orientation = body.orientation;
    world.orientation.set([orientation.x, orientation.y, orientation.z, orientation.w], 4 * index);
    world.velocity.set([body.velocity.x, body.velocity.y, body.velocity.z], 3 * index);
    const angularVelocity = body.angularVelocity;
    world.angularVelocity.set([angularVelocity.x, angularVelocity.y, angularVelocity.z], 3 * index);
  });
};

/**
 * Runs both solvers side by side, starting every frame from the reference's
 * state, and returns the largest difference in any body's state after a
 * frame. (Over a whole run, rounding differences decide whether a contact
 * starts a substep sooner or later, and the runs part.)
 */
const divergence = (scene: ReturnType<typeof twoRods>, seconds: number) => {
  const { reference, world } = scene;
  let worst = 0;
  for (let time = 0; time < seconds; time += 1 / 60) {
    sync(scene);
    Xpbd.step(world, 1 / 60);
    Reference.stepRagdoll(reference, 1 / 60);
    reference.bodies.forEach((body, index) => {
      const pairs: ReadonlyArray<[number, number]> = [
        [body.position.x, world.position[3 * index]],
        [body.position.y, world.position[3 * index + 1]],
        [body.position.z, world.position[3 * index + 2]],
        [body.orientation.x, world.orientation[4 * index]],
        [body.orientation.y, world.orientation[4 * index + 1]],
        [body.orientation.z, world.orientation[4 * index + 2]],
        [body.orientation.w, world.orientation[4 * index + 3]],
        [body.velocity.x, world.velocity[3 * index]],
        [body.velocity.y, world.velocity[3 * index + 1]],
        [body.velocity.z, world.velocity[3 * index + 2]],
        [body.angularVelocity.x, world.angularVelocity[3 * index]],
        [body.angularVelocity.y, world.angularVelocity[3 * index + 1]],
        [body.angularVelocity.z, world.angularVelocity[3 * index + 2]],
      ];
      for (const [expected, actual] of pairs) worst = Math.max(worst, Math.abs(expected - actual));
    });
  }
  return worst;
};

const strikeBoth = (
  scene: ReturnType<typeof twoRods>,
  body: number,
  at: ReadonlyArray<number>,
  impulse: ReadonlyArray<number>,
) => {
  Xpbd.strike(scene.world, body, at, impulse);
  Reference.strike(
    scene.reference,
    body,
    { x: at[0], y: at[1], z: at[2] },
    { x: impulse[0], y: impulse[1], z: impulse[2] },
  );
};

// Per frame, in m, rad, m/s and rad/s: rounding, not a different method.
// Velocities are position changes over a substep, so they carry rounding
// errors about a thousand times larger than positions.
const TOLERANCE = 1e-8;

describe("matches slop-cricket's ragdoll", () => {
  it("swinging limp", () => {
    const scene = twoRods();
    strikeBoth(scene, 1, [0, 0.6, 0], [3, 0, 0]);
    assert.isBelow(divergence(scene, 2), TOLERANCE);
  });

  it("driven by a muscle", () => {
    const scene = twoRods({ target: axisAngle(1, 0, 0, 0.8), muscle: { omega: 40, zeta: 1 } });
    assert.isBelow(divergence(scene, 1.5), TOLERANCE);
  });

  it("held by a hinge", () => {
    const scene = twoRods({ hinge: { axis: [1, 0, 0], min: -2.4, max: 0 } });
    strikeBoth(scene, 1, [0, 0.6, 0], [1, 0, 4]);
    assert.isBelow(divergence(scene, 1.5), TOLERANCE);
  });

  // Without friction: Xpbd's is capped by the normal impulse (Coulomb's
  // law), slop-cricket's by the depth, which holds about four times harder.
  // Sliding freely, an end touching the ground or not by a rounding error
  // changes that frame's velocities by its tiny correction over h.
  it("falling onto the ground with a cone limit", () => {
    const scene = twoRods({ cone: 1.2 }, LIMP);
    scene.world.friction = 0;
    scene.reference.friction = 0;
    strikeBoth(scene, 0, [0, 1.4, 0], [2, 0, 0]);
    assert.isBelow(divergence(scene, 3), 1e-6);
  });
});

// slop-cricket's own ragdoll tests, on Xpbd.
describe("joints", () => {
  it("keeps a joint together while a limp limb swings", () => {
    const { world } = twoRods();
    Xpbd.strike(world, 1, [0, 0.6, 0], [3, 0, 0]);
    let worst = 0;
    run(world, 2, () => (worst = Math.max(worst, gapOf(world))));
    assert.isBelow(worst, 0.002);
    assert.isBelow(world.position[4], 1);
  });

  it("drives a joint to its muscle's target", () => {
    const { world } = twoRods({ target: axisAngle(1, 0, 0, 0.8), muscle: { omega: 40, zeta: 1 } });
    run(world, 1.5);
    assert.isBelow(Math.abs(relativeRotation(world)[0] - 0.8), 0.08);
  });

  it("holds a hinge to its axis and its range", () => {
    const { world } = twoRods({ hinge: { axis: [1, 0, 0], min: -2.4, max: 0 } });
    Xpbd.strike(world, 1, [0, 0.6, 0], [1, 0, 4]);
    let worst = 0;
    run(world, 1.5, () => {
      const relativeRotationResult = relativeRotation(world);
      worst = Math.max(
        worst,
        relativeRotationResult[0],
        Math.abs(relativeRotationResult[1]),
        Math.abs(relativeRotationResult[2]),
      );
    });
    assert.isBelow(worst, 0.05);
  });

  it("drops onto the ground and lies there without sinking in", () => {
    const { world } = twoRods({ cone: 1.2 }, LIMP);
    Xpbd.strike(world, 0, [0, 1.4, 0], [2, 0, 0]);
    let low = Infinity;
    run(world, 3, () => (low = Math.min(low, Xpbd.lowestClearance(world))));
    assert.isAbove(low, -0.01);
    for (let bound = 0; bound < 2; bound++) {
      assert.isBelow(world.position[3 * bound + 1], 0.12);
      const velocity = world.velocity;
      assert.isBelow(
        Math.hypot(velocity[3 * bound], velocity[3 * bound + 1], velocity[3 * bound + 2]),
        0.05,
      );
    }
  });
});

describe("long-running stability", () => {
  // Offsets far below rounding error once moved the pile from calm to jittering.
  it.each([
    [0, 4, 10],
    [1e-15, 4, 10],
    [1e-11, 4, 10],
    [1e-10, 4, 10],
    [0, 1, 20],
    [1e-10, 1, 20],
  ])(
    "a pile of logs between chocks stays piled, with bounded energy and overlap (start offset %s m, %s passes, %s substeps)",
    (offset, passes, substeps) => {
      // Rows of 4, 3, 2 and 1 logs, each resting in the groove of the two
      // below, the bottom row held between two static logs.
      const world = Xpbd.make({
        collisions: true,
        friction: 0.8,
        contactIterations: passes,
        rollingFriction: 0.05,
      });
      const radius = 0.05;
      for (const xCoord of [-0.25, 0.25])
        Xpbd.addCapsule(world, {
          mass: Infinity,
          a: [0, 0, -0.3],
          b: [0, 0, 0.3],
          radius,
          position: [xCoord, radius, 0],
        });
      for (let row = 0; row < 4; row++)
        for (let position = 0; position < 4 - row; position++)
          Xpbd.addCapsule(world, {
            mass: 1,
            a: [0, 0, -0.25],
            b: [0, 0, 0.25],
            radius,
            position: [
              -0.15 + row * radius + position * 2 * radius + offset * (((row + position) % 3) - 1),
              radius + row * radius * Math.sqrt(3),
              0,
            ],
          });
      const start = Float64Array.from(world.position.subarray(0, 3 * world.count));
      const values = new Float64Array(7);
      const items = new Float64Array(7);
      const first = new Float64Array(7);
      const second = new Float64Array(7);
      const capsule = (index: number, out: Float64Array) => {
        Xpbd.pointOn(
          out.subarray(0, 3),
          world,
          index,
          world.ends.subarray(6 * index, 6 * index + 3),
        );
        Xpbd.pointOn(
          out.subarray(3, 6),
          world,
          index,
          world.ends.subarray(6 * index + 3, 6 * index + 6),
        );
        out[6] = world.radius[index];
      };
      let deepest = 0;
      let lowest = Infinity;
      let energy = 0;
      // Thirty seconds of simulated time.
      for (let frame = 0; frame < 1800; frame++) {
        Xpbd.step(world, 1 / 60, substeps);
        lowest = Math.min(lowest, Xpbd.lowestClearance(world));
        if (frame >= 60) energy = Math.max(energy, Xpbd.kineticEnergy(world));
        if (frame % 60 === 59)
          for (let index = 0; index < world.count; index++)
            for (let innerIndex = index + 1; innerIndex < world.count; innerIndex++) {
              capsule(index, values);
              capsule(innerIndex, items);
              const count = Narrowphase.capsuleCapsuleManifold(first, second, values, items);
              if (count > 0) deepest = Math.max(deepest, first[3]);
              if (count > 1) deepest = Math.max(deepest, second[3]);
            }
      }
      assert.isAbove(lowest, -0.002);
      assert.isBelow(deepest, 0.002);
      // Settled within a second, and never stirred up again.
      assert.isBelow(energy, 1e-4);
      // Nothing fell, rolled out of the pile or crept along its length.
      for (let index = 0; index < world.count; index++) {
        assert.isBelow(
          Math.abs(world.position[3 * index] - start[3 * index]),
          0.01,
          `log ${index} x`,
        );
        assert.isBelow(
          Math.abs(world.position[3 * index + 1] - start[3 * index + 1]),
          0.005,
          `log ${index} y`,
        );
        assert.isBelow(
          Math.abs(world.position[3 * index + 2] - start[3 * index + 2]),
          1e-3,
          `log ${index} z`,
        );
      }
    },
    60_000,
  );

  // Friction once read the log's rocking on its two end contacts as slip, and
  // walked it along its length by millimetres a second until it fell off.
  it.each([0, 0.1])(
    "a log resting on a loose log stays put along its length (overhang %s m)",
    (overhang) => {
      const world = Xpbd.make({ collisions: true, friction: 0.8, contactIterations: 2 });
      const radius = 0.05;
      const log = { mass: 1, a: [0, 0, -0.25], b: [0, 0, 0.25], radius } as const;
      Xpbd.addCapsule(world, { ...log, position: [0, radius, 0] });
      Xpbd.addCapsule(world, { ...log, position: [0, 3 * radius, overhang] });
      for (let frame = 0; frame < 60; frame++) Xpbd.step(world, 1 / 60);
      const settled = world.position[5];
      // Ten seconds.
      for (let frame = 0; frame < 600; frame++) Xpbd.step(world, 1 / 60);
      assert.isBelow(Math.abs(world.position[5] - settled), 1e-4);
    },
  );

  // Friction was once capped by the depth, which held about four times
  // harder than Coulomb's law and stopped a sliding log in a fifth of the way.
  it.each([
    ["the ground", 1],
    ["the ground", 4],
    ["a log", 1],
    ["a log", 4],
  ] as const)(
    "a log slid along %s on a slope stops where Coulomb's law says (%s passes)",
    (under, passes) => {
      const slope = 0.3;
      const gain = 9.81;
      const friction = 0.8;
      const radius = 0.05;
      const onLog = under === "a log";
      const world = Xpbd.make({
        friction,
        collisions: onLog,
        contactIterations: passes,
        // A slope down −z, as gravity tilted towards it over flat ground.
        gravity: [0, -gain * Math.cos(slope), -gain * Math.sin(slope)],
        ground: onLog ? false : [0, 1, 0, 0],
      });
      if (onLog)
        Xpbd.addCapsule(world, {
          mass: Infinity,
          a: [0, 0, -2],
          b: [0, 0, 2],
          radius,
          position: [0, radius, 0],
        });
      const log = Xpbd.addCapsule(world, {
        mass: 1,
        a: [0, 0, -0.25],
        b: [0, 0, 0.25],
        radius,
        position: [0, onLog ? 3 * radius : radius, 0],
      });
      const speed = 2;
      world.velocity[3 * log + 2] = -speed;
      for (let frame = 0; frame < 180; frame++) Xpbd.step(world, 1 / 60);
      const stop = (speed * speed) / (2 * gain * (friction * Math.cos(slope) - Math.sin(slope)));
      assert.closeTo(-world.position[3 * log + 2], stop, 0.01 * stop);
      assert.isBelow(Math.abs(world.velocity[3 * log + 2]), 1e-6);
    },
  );

  it("a body started inside the ground is pushed out, not thrown", () => {
    const radius = 0.05;
    const highest = (velocitySolve: boolean) => {
      const world = Xpbd.make({ velocitySolve });
      Xpbd.addCapsule(world, {
        mass: 1,
        a: [0, 0, -0.25],
        b: [0, 0, 0.25],
        radius,
        position: [0, radius - 0.02, 0],
      });
      let top = 0;
      for (let frame = 0; frame < 60; frame++) {
        Xpbd.step(world, 1 / 60);
        top = Math.max(top, world.position[1]);
      }
      return top;
    };
    // The position solve alone turns the 2 cm push into 24 m/s.
    assert.isAbove(highest(false), 10);
    assert.isBelow(highest(true), radius + 0.15);
  });

  it("a limp pendulum chain neither gains energy nor comes apart", () => {
    const world = Xpbd.make({ ground: false });
    const anchor = Xpbd.addSphere(world, { mass: Infinity, radius: 0.01, position: [0, 0, 0] });
    let previous = anchor;
    const links = 5;
    for (let offset = 0; offset < links; offset++) {
      const link = Xpbd.addCapsule(world, {
        mass: 1,
        a: [-0.1, 0, 0],
        b: [0.1, 0, 0],
        radius: 0.02,
        position: [0.1 + 0.2 * offset, 0, 0],
      });
      world.joints.push({
        parent: previous,
        child: link,
        inParent: previous === anchor ? [0, 0, 0] : [0.1, 0, 0],
        inChild: [-0.1, 0, 0],
        target: Float64Array.from(IDENTITY),
        muscle: { ...LIMP },
      });
      previous = link;
    }
    const total = () => Xpbd.kineticEnergy(world) + Xpbd.potentialEnergy(world);
    const initial = total();
    let highest = -Infinity;
    let worstGap = 0;
    const position = new Float64Array(3);
    const current = new Float64Array(3);
    for (let frame = 0; frame < 1800; frame++) {
      Xpbd.step(world, 1 / 60);
      highest = Math.max(highest, total());
      for (const joint of world.joints) {
        Xpbd.pointOn(position, world, joint.parent, joint.inParent);
        Xpbd.pointOn(current, world, joint.child, joint.inChild);
        worstGap = Math.max(
          worstGap,
          Math.hypot(position[0] - current[0], position[1] - current[1], position[2] - current[2]),
        );
      }
    }
    // XPBD loses a little energy; it must never gain any.
    assert.isBelow(highest, initial + 1e-6);
    assert.isBelow(worstGap, 0.005);
    // The static anchor never moves.
    assert.deepStrictEqual(Array.from(world.position.subarray(0, 3)), [0, 0, 0]);
  });
});

describe("distance constraints", () => {
  it("a stiff rope holds its length; a compliant one stretches under load", () => {
    const hang = (compliance: number) => {
      const world = Xpbd.make({ ground: false });
      const ball = Xpbd.addSphere(world, { mass: 2, radius: 0.05, position: [0, -1, 0] });
      world.distances.push({
        a: -1,
        b: ball,
        pointA: [0, 0, 0],
        pointB: [0, 0, 0],
        length: 1,
        compliance,
      });
      // The length averaged over many undamped bounces: where it would rest.
      let sum = 0;
      let frames = 0;
      run(world, 10, () => {
        sum -= world.position[1];
        frames++;
      });
      return sum / frames;
    };
    assert.isBelow(Math.abs(hang(0) - 1), 1e-4);
    // At rest the spring carries the weight: stretch = m·g·α.
    assert.isBelow(Math.abs(hang(0.01) - (1 + 2 * 9.81 * 0.01)), 0.01);
  });
});

describe("restitution and impacts", () => {
  /** A ball dropped from `height` onto the ground; its first bounce's peak height. */
  const bounce = (restitution: number, height = 1, contactIterations = 1) => {
    const world = Xpbd.make({ friction: 0.5, contactIterations });
    const ball = Xpbd.addSphere(world, {
      mass: 0.16,
      radius: 0.036,
      position: [0, 0.036 + height, 0],
      restitution,
    });
    let hardest = 0;
    let bounced = false;
    let peak = 0;
    for (let count = 0; count < 240; count++) {
      Xpbd.step(world, 1 / 60);
      hardest = Math.max(hardest, world.impact[ball]);
      const vy = world.velocity[3 * ball + 1];
      if (world.impact[ball] > 0) bounced = true;
      if (bounced) peak = Math.max(peak, world.position[3 * ball + 1] - 0.036);
      if (bounced && vy < 0 && peak > 0) break;
    }
    return { peak, hardest };
  };

  it("bounces back to about e² of the drop height", () => {
    for (const exponent of [0.3, 0.6, 0.9]) {
      const { peak } = bounce(exponent);
      assert.closeTo(peak, exponent * exponent, 0.04);
    }
  });

  it("reports how hard each body hit, and nothing once it rests", () => {
    const { hardest } = bounce(0.5);
    // Dropped 1 m: about √(2g) = 4.43 m/s.
    assert.closeTo(hardest, Math.sqrt(2 * 9.81), 0.15);
    const world = Xpbd.make();
    const resting = Xpbd.addSphere(world, {
      mass: 1,
      radius: 0.1,
      position: [0, 0.1, 0],
      restitution: 0.8,
    });
    for (let count = 0; count < 60; count++) Xpbd.step(world, 1 / 60);
    assert.isBelow(world.impact[resting], 0.5);
    assert.closeTo(world.position[3 * resting + 1], 0.1, 1e-3);
    assert.isBelow(Math.abs(world.velocity[3 * resting + 1]), 1e-3);
  });

  it("bounces the same with several contact passes", () => {
    assert.closeTo(bounce(0.6, 1, 3).peak, 0.36, 0.04);
    assert.closeTo(bounce(0.6, 1, 3).hardest, Math.sqrt(2 * 9.81), 0.15);
  });

  it("a dead body does not bounce", () => {
    assert.isBelow(bounce(0).peak, 0.01);
  });

  it("bodies rebound off each other, sharing the impulse by mass", () => {
    const world = Xpbd.make({ ground: false, gravity: [0, 0, 0], collisions: true });
    const firstAddSphereValue = Xpbd.addSphere(world, {
      mass: 1,
      radius: 0.1,
      position: [-0.5, 0, 0],
      restitution: 1,
    });
    const secondAddSphereValue = Xpbd.addSphere(world, {
      mass: 1,
      radius: 0.1,
      position: [0.5, 0, 0],
      restitution: 1,
    });
    world.velocity[3 * firstAddSphereValue] = 2;
    for (let count = 0; count < 60; count++) Xpbd.step(world, 1 / 60);
    // Equal masses, elastic: the first stops and the second carries on.
    assert.closeTo(world.velocity[3 * firstAddSphereValue], 0, 0.1);
    assert.closeTo(world.velocity[3 * secondAddSphereValue], 2, 0.1);
  });
});
