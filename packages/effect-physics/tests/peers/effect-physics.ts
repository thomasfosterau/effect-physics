/**
 * The effect-physics side of the cross-engine benchmarks: every case in the
 * README, timed as the other harnesses time theirs. Prints one JSON result:
 * `node tests/peers/effect-physics.ts > results/effect-physics.json`.
 */
import { performance } from "node:perf_hooks";
import { version } from "node:process";
import * as Array from "effect/Array";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Order from "effect/Order";
import * as Schema from "effect/Schema";
import * as Broadphase from "../../src/Broadphase.ts";
import * as Matrix4 from "../../src/Matrix4.ts";
import * as Narrowphase from "../../src/Narrowphase.ts";
import * as Noise from "../../src/Noise.ts";
import * as Ode from "../../src/Ode.ts";
import * as Quaternion from "../../src/Quaternion.ts";
import * as Vector3Columns from "../../src/Vector3Columns.ts";
import * as Xpbd from "../../src/Xpbd.ts";
import packageJson from "../../package.json" with { type: "json" };
import { chain, heap } from "../bench/scenes.ts";
import { Run } from "./run.ts";

// Batches of calls lasting at least `target` seconds; the median batch's time per call.
const target = 0.1;
const batches = 5;
const measure = (transform: () => void): number => {
  let amount = 1;
  for (;;) {
    const start = performance.now();
    for (let index = 0; index < amount; index++) transform();
    const elapsed = (performance.now() - start) / 1000;
    if (elapsed >= target) break;
    amount = Math.max(amount * 2, Math.ceil((amount * target * 1.2) / Math.max(elapsed, 1e-6)));
  }
  const times: Array<number> = [];
  for (let bound = 0; bound < batches; bound++) {
    const start = performance.now();
    for (let index = 0; index < amount; index++) transform();
    times.push((performance.now() - start) / amount);
  }
  return Array.sort(times, Order.Number)[Math.floor(batches / 2)] ?? Number.NaN;
};

const frac = (xCoord: number) => xCoord - Math.floor(xCoord);
// A deterministic stand-in for uniform noise on [−0.5, 0.5), the same in every language.
const hash = (position: number) => frac(Math.sin(position) * 43758.5453) - 0.5;

// The checksum of a run of numbers: entry k (from 0) weighted by 1 + k/length,
// so a transposed or reordered result doesn't agree. Matrices are column-major.
const weighted = (xs: ArrayLike<number>) => {
  let scale = 0;
  for (let position = 0; position < xs.length; position++)
    scale += (xs[position] ?? 0) * (1 + position / xs.length);
  return scale;
};

// 1,000 transforms: position 10·hash, scale 1.5 + hash, quaternion [x, y, z, w]
// normalised from four hashes; transform i uses hash(10i + 1) to hash(10i + 10).
const total = 1000;
const at = (array: Float64Array, size: number, index: number) =>
  array.subarray(size * index, size * index + size);
const positions = Float64Array.from({ length: 3 * total }, (_, index) => {
  const whole = Math.floor(index / 3);
  return 10 * hash(10 * whole + 1 + (index % 3));
});
const scales = Float64Array.from({ length: 3 * total }, (_, index) => {
  const whole = Math.floor(index / 3);
  return 1.5 + hash(10 * whole + 4 + (index % 3));
});
const rotations = Float64Array.from({ length: 4 * total }, (_, index) => {
  const whole = Math.floor(index / 4);
  return hash(10 * whole + 7 + (index % 4));
});
for (let index = 0; index < total; index++)
  Quaternion.normalize(at(rotations, 4, index), at(rotations, 4, index));
const matrices = new Float64Array(16 * total);
for (let index = 0; index < total; index++)
  Matrix4.compose(
    at(matrices, 16, index),
    at(positions, 3, index),
    at(rotations, 4, index),
    at(scales, 3, index),
  );
// Views made once, so the timed loops don't allocate them.
const positionViews = Array.makeBy(total, (index) => at(positions, 3, index));
const scaleViews = Array.makeBy(total, (index) => at(scales, 3, index));
const rotationViews = Array.makeBy(total, (index) => at(rotations, 4, index));
const matrixViews = Array.makeBy(total, (index) => at(matrices, 16, index));
const out = new Float64Array(16 * total);
const outViews = Array.makeBy(total, (index) => at(out, 16, index));
const outQuaternions = Array.makeBy(total, (index) => at(out, 4, index));

// 100,000 points: point j is hash(3j + 1), hash(3j + 2), hash(3j + 3).
const points = 100_000;
const cloud = Vector3Columns.make(points);
for (let innerIndex = 0; innerIndex < points; innerIndex++) {
  cloud.x[innerIndex] = hash(3 * innerIndex + 1);
  cloud.y[innerIndex] = hash(3 * innerIndex + 2);
  cloud.z[innerIndex] = hash(3 * innerIndex + 3);
}
const moved = Vector3Columns.make(points);
const interleaved = new Float64Array(3 * points);

// A projectile with quadratic drag, and a damped oscillator.
const drag = 0.02;
const ball = Ode.fromSecondOrder((values, _x, vector) => {
  // `Math.sqrt`, as the Rust and Julia harnesses: V8 doesn't inline `Math.hypot`.
  const speed = Math.sqrt(vector[0] * vector[0] + vector[1] * vector[1] + vector[2] * vector[2]);
  values[0] = -drag * speed * vector[0];
  values[1] = -drag * speed * vector[1] - 9.81;
  values[2] = -drag * speed * vector[2];
}, 3);
const oscillator = Ode.fromSecondOrder((values, inputs, vector) => {
  values[0] = -inputs[0] - 0.1 * vector[0];
}, 1);
const y6 = new Float64Array(6);
const y2 = new Float64Array(2);

const noise = Noise.fromSeed(1);
const field = new Float64Array(256 * 256);

// 2,000 boxes: box i's min corner is 30·(hash(4i + 1 … 4i + 3) + ½), its size 0.75 + hash(4i + 4)/2.
const count = 2000;
const bounds = { min: Vector3Columns.make(count), max: Vector3Columns.make(count) };
for (let index = 0; index < count; index++) {
  const size = 0.75 + hash(4 * index + 4) / 2;
  bounds.min.x[index] = 30 * (hash(4 * index + 1) + 0.5);
  bounds.min.y[index] = 30 * (hash(4 * index + 2) + 0.5);
  bounds.min.z[index] = 30 * (hash(4 * index + 3) + 0.5);
  bounds.max.x[index] = (bounds.min.x[index] ?? 0) + size;
  bounds.max.y[index] = (bounds.min.y[index] ?? 0) + size;
  bounds.max.z[index] = (bounds.min.z[index] ?? 0) + size;
}
const pairs = Broadphase.makePairs();
const sweep = Broadphase.makeSweepAndPrune();

// 10,000 capsules and boxes near the origin, each tested against the next (cyclically).
const value = 10_000;
const capsules = Array.makeBy(value, (index) => {
  const sum = 8 * index + 1;
  const ax = hash(sum);
  const ay = hash(sum + 1);
  const az = hash(sum + 2);
  return Narrowphase.makeCapsule(
    [ax, ay, az],
    [ax + hash(sum + 3), ay + hash(sum + 4), az + hash(sum + 5)],
    0.1 + 0.1 * (hash(sum + 6) + 0.5),
  );
});
const boxes = Array.makeBy(value, (index) => {
  const firstSum = 4 * index + 500_000;
  const xCoord = hash(firstSum);
  const yCoord = hash(firstSum + 1);
  const zCoord = hash(firstSum + 2);
  const secondSum = 0.1 + 0.2 * (hash(firstSum + 3) + 0.5);
  return Float64Array.of(
    xCoord - secondSum,
    yCoord - secondSum,
    zCoord - secondSum,
    xCoord + secondSum,
    yCoord + secondSum,
    zCoord + secondSum,
  );
});
const contact = Narrowphase.makeContact();

// The scenes, run for a second first so their contacts have formed.
const swinging = chain();
const heaped = heap();
for (let index = 0; index < 60; index++) {
  Xpbd.step(swinging, 1 / 60);
  Xpbd.step(heaped, 1 / 60);
}

interface Case {
  readonly run: () => void;
  readonly value: () => Option.Option<number>;
}
// The checksum is computed after a run, outside the timed calls.
const checked = (run: () => void, check: () => number): Case => ({
  run,
  value: () => {
    run();
    return Option.some(check());
  },
});
// A run whose result is its own checksum.
const summed = (transform: () => number): Case => ({
  run: transform,
  value: () => Option.some(transform()),
});
const timed = (transform: () => void): Case => ({ run: transform, value: Option.none });

const cases: ReadonlyArray<readonly [string, Case]> = [
  [
    "geometry.compose",
    checked(
      () => {
        for (let index = 0; index < total; index++)
          Matrix4.compose(
            outViews[index],
            positionViews[index],
            rotationViews[index],
            scaleViews[index],
          );
      },
      () => weighted(out),
    ),
  ],
  [
    "geometry.multiply",
    checked(
      () => {
        for (let index = 0; index < total; index++)
          Matrix4.multiply(outViews[index], matrixViews[index], matrixViews[total - 1 - index]);
      },
      () => weighted(out),
    ),
  ],
  [
    "geometry.invert",
    checked(
      () => {
        for (let index = 0; index < total; index++)
          Matrix4.invert(outViews[index], matrixViews[index]);
      },
      () => weighted(out),
    ),
  ],
  [
    "geometry.slerp",
    checked(
      () => {
        for (let index = 0; index < total; index++)
          Quaternion.slerp(
            outQuaternions[index],
            rotationViews[index],
            rotationViews[total - 1 - index],
            0.3,
          );
      },
      () => weighted(out.subarray(0, 4 * total)),
    ),
  ],
  [
    "geometry.transformPoints",
    checked(
      () => {
        Vector3Columns.applyMatrix4(moved, cloud, matrixViews[0]);
      },
      () => weighted(Vector3Columns.toInterleaved(moved, interleaved)),
    ),
  ],
  [
    "geometry.rotatePoints",
    checked(
      () => {
        Vector3Columns.applyQuaternion(moved, cloud, rotationViews[0]);
      },
      () => weighted(Vector3Columns.toInterleaved(moved, interleaved)),
    ),
  ],
  [
    "ode.rk4",
    checked(
      () => {
        y6.set([0, 1, 0, 30, 8, 2]);
        for (let index = 0; index < 1000; index++) Ode.rk4(y6, ball, y6, index * 1e-3, 1e-3);
      },
      () => weighted(y6),
    ),
  ],
  [
    "ode.rk45",
    checked(
      () => {
        y6.set([0, 1, 0, 30, 8, 2]);
        Ode.rk45(y6, ball, 0, 1);
      },
      () => weighted(y6),
    ),
  ],
  [
    "ode.rk45.oscillator",
    checked(
      () => {
        y2.set([1, 0]);
        Ode.rk45(y2, oscillator, 0, 50);
      },
      () => weighted(y2),
    ),
  ],
  [
    "noise.perlin3",
    timed(() => {
      for (let innerIndex = 0; innerIndex < 256; innerIndex++)
        for (let index = 0; index < 256; index++)
          field[innerIndex * 256 + index] = Noise.perlin3(
            noise,
            index * 0.05,
            innerIndex * 0.05,
            0.5,
          );
    }),
  ],
  [
    "noise.simplex2",
    timed(() => {
      for (let innerIndex = 0; innerIndex < 256; innerIndex++)
        for (let index = 0; index < 256; index++)
          field[innerIndex * 256 + index] = Noise.simplex2(noise, index * 0.05, innerIndex * 0.05);
    }),
  ],
  [
    "broadphase.pairs",
    checked(
      () => {
        Broadphase.sweepAndPrune(pairs, sweep, bounds, count);
      },
      () => pairs.count,
    ),
  ],
  [
    "narrowphase.capsuleCapsule",
    summed(() => {
      let scale = 0;
      for (let index = 0; index < value; index++)
        if (Narrowphase.capsuleCapsule(contact, capsules[index], capsules[(index + 1) % value]))
          scale += contact[3] ?? 0;
      return scale;
    }),
  ],
  [
    "narrowphase.boxBox",
    summed(() => {
      let scale = 0;
      for (let index = 0; index < value; index++)
        if (Narrowphase.boxBox(contact, boxes[index], boxes[(index + 1) % value]))
          scale += contact[3] ?? 0;
      return scale;
    }),
  ],
  ["rigid.chain", timed(() => Xpbd.step(swinging, 1 / 60))],
  ["rigid.heap", timed(() => Xpbd.step(heaped, 1 / 60))],
];

Effect.runSync(
  Console.log(
    Schema.encodeSync(Run)({
      library: "effect-physics",
      version: `${packageJson.version} (Node ${version})`,
      results: Array.map(cases, ([name, current]) => ({
        case: name,
        via: "effect-physics",
        value: current.value(),
        ms: measure(current.run),
      })),
    }),
  ),
);
