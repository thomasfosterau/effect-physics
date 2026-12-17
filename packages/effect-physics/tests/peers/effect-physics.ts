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
const measure = (f: () => void): number => {
  let n = 1;
  for (;;) {
    const start = performance.now();
    for (let i = 0; i < n; i++) f();
    const elapsed = (performance.now() - start) / 1000;
    if (elapsed >= target) break;
    n = Math.max(n * 2, Math.ceil((n * target * 1.2) / Math.max(elapsed, 1e-6)));
  }
  const times: Array<number> = [];
  for (let b = 0; b < batches; b++) {
    const start = performance.now();
    for (let i = 0; i < n; i++) f();
    times.push((performance.now() - start) / n);
  }
  return Array.sort(times, Order.Number)[Math.floor(batches / 2)] ?? Number.NaN;
};

const frac = (x: number) => x - Math.floor(x);
// A deterministic stand-in for uniform noise on [−0.5, 0.5), the same in every language.
const hash = (k: number) => frac(Math.sin(k) * 43758.5453) - 0.5;

// The checksum of a run of numbers: entry k (from 0) weighted by 1 + k/length,
// so a transposed or reordered result doesn't agree. Matrices are column-major.
const weighted = (xs: ArrayLike<number>) => {
  let s = 0;
  for (let k = 0; k < xs.length; k++) s += (xs[k] ?? 0) * (1 + k / xs.length);
  return s;
};

// 1,000 transforms: position 10·hash, scale 1.5 + hash, quaternion [x, y, z, w]
// normalised from four hashes; transform i uses hash(10i + 1) to hash(10i + 10).
const n = 1000;
const at = (array: Float64Array, size: number, i: number) =>
  array.subarray(size * i, size * i + size);
const positions = Float64Array.from({ length: 3 * n }, (_, k) => {
  const i = Math.floor(k / 3);
  return 10 * hash(10 * i + 1 + (k % 3));
});
const scales = Float64Array.from({ length: 3 * n }, (_, k) => {
  const i = Math.floor(k / 3);
  return 1.5 + hash(10 * i + 4 + (k % 3));
});
const rotations = Float64Array.from({ length: 4 * n }, (_, k) => {
  const i = Math.floor(k / 4);
  return hash(10 * i + 7 + (k % 4));
});
for (let i = 0; i < n; i++) Quaternion.normalize(at(rotations, 4, i), at(rotations, 4, i));
const matrices = new Float64Array(16 * n);
for (let i = 0; i < n; i++)
  Matrix4.compose(at(matrices, 16, i), at(positions, 3, i), at(rotations, 4, i), at(scales, 3, i));
// Views made once, so the timed loops don't allocate them.
const positionViews = Array.makeBy(n, (i) => at(positions, 3, i));
const scaleViews = Array.makeBy(n, (i) => at(scales, 3, i));
const rotationViews = Array.makeBy(n, (i) => at(rotations, 4, i));
const matrixViews = Array.makeBy(n, (i) => at(matrices, 16, i));
const out = new Float64Array(16 * n);
const outViews = Array.makeBy(n, (i) => at(out, 16, i));
const outQuaternions = Array.makeBy(n, (i) => at(out, 4, i));

// 100,000 points: point j is hash(3j + 1), hash(3j + 2), hash(3j + 3).
const points = 100_000;
const cloud = Vector3Columns.make(points);
for (let j = 0; j < points; j++) {
  cloud.x[j] = hash(3 * j + 1);
  cloud.y[j] = hash(3 * j + 2);
  cloud.z[j] = hash(3 * j + 3);
}
const moved = Vector3Columns.make(points);
const interleaved = new Float64Array(3 * points);

// A projectile with quadratic drag, and a damped oscillator.
const drag = 0.02;
const ball = Ode.fromSecondOrder((a, _x, v) => {
  // `Math.sqrt`, as the Rust and Julia harnesses: V8 doesn't inline `Math.hypot`.
  const speed = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
  a[0] = -drag * speed * v[0];
  a[1] = -drag * speed * v[1] - 9.81;
  a[2] = -drag * speed * v[2];
}, 3);
const oscillator = Ode.fromSecondOrder((a, x, v) => {
  a[0] = -x[0] - 0.1 * v[0];
}, 1);
const y6 = new Float64Array(6);
const y2 = new Float64Array(2);

const noise = Noise.fromSeed(1);
const field = new Float64Array(256 * 256);

// 2,000 boxes: box i's min corner is 30·(hash(4i + 1 … 4i + 3) + ½), its size 0.75 + hash(4i + 4)/2.
const count = 2000;
const bounds = { min: Vector3Columns.make(count), max: Vector3Columns.make(count) };
for (let i = 0; i < count; i++) {
  const size = 0.75 + hash(4 * i + 4) / 2;
  bounds.min.x[i] = 30 * (hash(4 * i + 1) + 0.5);
  bounds.min.y[i] = 30 * (hash(4 * i + 2) + 0.5);
  bounds.min.z[i] = 30 * (hash(4 * i + 3) + 0.5);
  bounds.max.x[i] = (bounds.min.x[i] ?? 0) + size;
  bounds.max.y[i] = (bounds.min.y[i] ?? 0) + size;
  bounds.max.z[i] = (bounds.min.z[i] ?? 0) + size;
}
const pairs = Broadphase.makePairs();
const sweep = Broadphase.makeSweepAndPrune();

// 10,000 capsules and boxes near the origin, each tested against the next (cyclically).
const m = 10_000;
const capsules = Array.makeBy(m, (i) => {
  const k = 8 * i + 1;
  const ax = hash(k);
  const ay = hash(k + 1);
  const az = hash(k + 2);
  return Narrowphase.makeCapsule(
    [ax, ay, az],
    [ax + hash(k + 3), ay + hash(k + 4), az + hash(k + 5)],
    0.1 + 0.1 * (hash(k + 6) + 0.5),
  );
});
const boxes = Array.makeBy(m, (i) => {
  const k = 4 * i + 500_000;
  const x = hash(k);
  const y = hash(k + 1);
  const z = hash(k + 2);
  const r = 0.1 + 0.2 * (hash(k + 3) + 0.5);
  return Float64Array.of(x - r, y - r, z - r, x + r, y + r, z + r);
});
const contact = Narrowphase.makeContact();

// The scenes, run for a second first so their contacts have formed.
const swinging = chain();
const heaped = heap();
for (let i = 0; i < 60; i++) {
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
const summed = (f: () => number): Case => ({ run: f, value: () => Option.some(f()) });
const timed = (f: () => void): Case => ({ run: f, value: Option.none });

const cases: ReadonlyArray<readonly [string, Case]> = [
  [
    "geometry.compose",
    checked(
      () => {
        for (let i = 0; i < n; i++)
          Matrix4.compose(outViews[i], positionViews[i], rotationViews[i], scaleViews[i]);
      },
      () => weighted(out),
    ),
  ],
  [
    "geometry.multiply",
    checked(
      () => {
        for (let i = 0; i < n; i++)
          Matrix4.multiply(outViews[i], matrixViews[i], matrixViews[n - 1 - i]);
      },
      () => weighted(out),
    ),
  ],
  [
    "geometry.invert",
    checked(
      () => {
        for (let i = 0; i < n; i++) Matrix4.invert(outViews[i], matrixViews[i]);
      },
      () => weighted(out),
    ),
  ],
  [
    "geometry.slerp",
    checked(
      () => {
        for (let i = 0; i < n; i++)
          Quaternion.slerp(outQuaternions[i], rotationViews[i], rotationViews[n - 1 - i], 0.3);
      },
      () => weighted(out.subarray(0, 4 * n)),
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
        for (let i = 0; i < 1000; i++) Ode.rk4(y6, ball, y6, i * 1e-3, 1e-3);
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
      for (let j = 0; j < 256; j++)
        for (let i = 0; i < 256; i++)
          field[j * 256 + i] = Noise.perlin3(noise, i * 0.05, j * 0.05, 0.5);
    }),
  ],
  [
    "noise.simplex2",
    timed(() => {
      for (let j = 0; j < 256; j++)
        for (let i = 0; i < 256; i++)
          field[j * 256 + i] = Noise.simplex2(noise, i * 0.05, j * 0.05);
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
      let s = 0;
      for (let i = 0; i < m; i++)
        if (Narrowphase.capsuleCapsule(contact, capsules[i], capsules[(i + 1) % m]))
          s += contact[3] ?? 0;
      return s;
    }),
  ],
  [
    "narrowphase.boxBox",
    summed(() => {
      let s = 0;
      for (let i = 0; i < m; i++)
        if (Narrowphase.boxBox(contact, boxes[i], boxes[(i + 1) % m])) s += contact[3] ?? 0;
      return s;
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
      results: Array.map(cases, ([name, c]) => ({
        case: name,
        via: "effect-physics",
        value: c.value(),
        ms: measure(c.run),
      })),
    }),
  ),
);
