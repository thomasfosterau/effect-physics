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

| Module                                      | What it is                                                       |
| ------------------------------------------- | ---------------------------------------------------------------- |
| `Vector2`, `Vector3`, `Vector4`             | Vectors                                                          |
| `Vector3Columns`                            | Batch `Vector3` operations over structure-of-arrays columns      |
| `Quaternion`, `Euler`                       | Rotations, including `Quaternion.integrate` for angular velocity |
| `Matrix3`, `Matrix4`                        | Transforms, normal matrices, projections                         |
| `Box3`, `Sphere`, `Plane`, `Ray`, `Frustum` | Bounds, intersections and culling                                |
| `Color`                                     | Linear-light RGB with sRGB, hex, HSL and CSS conversions         |
| `MathUtils`, `DataUtils`, `Floats`          | Scalar helpers, half floats, and the storage types               |

Each module is also its own subpath (`@thomasfosterau/effect-physics/Vector3`).
