# @thomasfosterau/effect-physics

Geometry in the shape of three.js's maths (`Vector3`, `Quaternion`, `Matrix4`, `Box3`, `Ray`, …), as functions over typed arrays, for simulations, renderers and anything that moves thousands of points a frame.

```sh
pnpm add effect @thomasfosterau/effect-physics
```

`effect` is a peer: keep a single copy in your app.

## How it is laid out

- **Storage.** Each type is a fixed run of numbers: `Vector3` is `[x, y, z]`, `Quaternion` is `[x, y, z, w]`, `Matrix4` is 16 numbers column-major (as WGSL reads them), `Box3` is `[min, max]`, `Sphere` is `[center, radius]`, `Plane` is `[normal, constant]`, `Ray` is `[origin, direction]`. Any `Float32Array`, `Float64Array`, plain array or subarray view will do, so a vector can live inside a larger GPU buffer.
- **Out arguments.** Every operation writes into its first argument and returns it: `Vector3.cross(out, a, b)`. `out` may be one of the inputs. Allocate scratch values once and a frame allocates nothing.
- **three.js names.** Functions keep three.js's names and behaviour (`addScaledVector`, `applyQuaternion`, `setFromUnitVectors`, `makePerspective`), with the "into `this`" and "from two arguments" pairs folded into one (`add` is three.js's `addVectors`). The tests compare them with three.js on generated inputs.
- **Batches.** `Vector3Columns` holds many vectors as one column per component and runs the common operations over them in a single loop.
- **Records.** Each type has an immutable `Record` schema (`Vector3.Record` is `{ x, y, z }`, finite numbers) with `toRecord` and `fromRecord`, for APIs, worker messages and saves.

Projections and frustums default to WebGPU's 0–1 clip depth; pass `Matrix4.WebGLCoordinateSystem` for −1–1.

## Modules

| Module                                      | What it is                                                        |
| ------------------------------------------- | ----------------------------------------------------------------- |
| `Vector2`, `Vector3`, `Vector4`             | Vectors                                                           |
| `Vector3Columns`                            | Batch `Vector3` operations over structure-of-arrays columns       |
| `Quaternion`, `Euler`                       | Rotations, including `Quaternion.integrate` for angular velocity  |
| `Matrix3`, `Matrix4`                        | Transforms, normal matrices, projections                          |
| `Box3`, `Sphere`, `Plane`, `Ray`, `Frustum` | Bounds, intersections and culling                                 |
| `Color`                                     | Linear-light RGB with sRGB, hex, HSL and CSS conversions          |
| `MathUtils`, `DataUtils`, `Floats`          | Scalar helpers, half floats, and the storage types                |
| `Ode`                                       | Semi-implicit Euler, RK4 and adaptive RK45 over typed-array state |
| `Noise`                                     | Seeded value, Perlin and simplex noise in 2D and 3D, fractal sums |
| `Narrowphase`                               | Contacts between spheres, capsules, boxes and planes              |
| `Broadphase`                                | Overlapping bounds by spatial hash or sweep-and-prune             |
| `Xpbd`                                      | Position-based dynamics: jointed capsule bodies, contacts, drives |

Each module is also its own subpath (`@thomasfosterau/effect-physics/Vector3`).

## Simulation

`Ode` integrates state held in typed arrays. A system owns its scratch arrays, so a step writes into your storage and allocates nothing:

```ts
import { Ode } from "@thomasfosterau/effect-physics";

// A ball with quadratic drag, state [x, y, z, vx, vy, vz].
const ball = Ode.fromSecondOrder((a, _x, v) => {
  const drag = 0.02 * Math.hypot(v[0], v[1], v[2]);
  a[0] = -drag * v[0];
  a[1] = -drag * v[1] - 9.81;
  a[2] = -drag * v[2];
}, 3);

const state = Float64Array.of(0, 1, 0, 30, 8, 2);
// A Result: the run's stats, or an Rk45Error if the tolerance can't be met.
// It stops at the first accepted step below the ground.
const flight = Ode.rk45(state, ball, 0, 10, { rtol: 1e-8, onStep: (_t, y) => y[1] >= 0 });
```

`Noise` samples are pure functions of a permutation table: `Noise.fromSeed(42)`, `Noise.fromSource(generator)` for any `{ nextDouble(): number }`, or `Noise.improved`, Ken Perlin's reference table. `perlin3` with `improved` and `simplex2` / `simplex3` over the same table match three.js's `ImprovedNoise` and `SimplexNoise`.

`Xpbd` steps a `World` of capsule and sphere bodies held as columns, joined by muscle-driven joints (with hinge and cone limits), driven towards poses, tied by distance constraints, and resting on a ground plane. Bodies collide with each other when `collisions` is on, through `Broadphase` and `Narrowphase`. For stacks, set `rollingFriction` to about 0.05; each substep ends with the velocity solve, which takes off the rebound the position solve leaves at contacts and lets one contact pass hold a pile of logs. Set `velocitySolve: false` to match slop-cricket's ragdoll.

Benchmarks: `vp run bench` in this package (`vp test bench --experimental.viteModuleRunner=false tests/bench/<name>.bench.ts` for one). On a pull request, CI compares them with `trunk`.
