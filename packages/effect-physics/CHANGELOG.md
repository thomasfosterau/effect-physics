# @thomasfosterau/effect-physics

## 0.3.0

### Minor Changes

- [#24](https://github.com/thomasfosterau/effect-physics/pull/24) [`88f99ba`](https://github.com/thomasfosterau/effect-physics/commit/88f99ba08e4a30d17d749e38a36d7fa72e827773) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - `Xpbd` bodies can bounce: give `addCapsule` or `addSphere` a `restitution` (0 to 1), and contacts with the ground or another body give back that share of the closing speed (Müller et al.'s velocity pass), while resting bodies stay still. `World.impact` holds the hardest each body hit during the last `step`, for sounds, marks and damage.

### Patch Changes

- [#26](https://github.com/thomasfosterau/effect-physics/pull/26) [`1a686f0`](https://github.com/thomasfosterau/effect-physics/commit/1a686f0a827fc959fcc0fdd432bb3e542d5abaa0) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - `Matrix4.multiply`, `Matrix4.invert` and `Matrix3.multiply` are faster (about 1.5× and 1.8× for the 4×4s): they write the result's elements directly rather than through a 17-argument call to `set`, which V8 doesn't inline. Results are unchanged to the bit.

## 0.2.1

### Patch Changes

- [#22](https://github.com/thomasfosterau/effect-physics/pull/22) [`7f35871`](https://github.com/thomasfosterau/effect-physics/commit/7f3587120a123f33e460869b725f53cada2cdf90) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - `Narrowphase.capsuleBox` finds the core's closest point to the box exactly, piece by piece between the box's face and centre crossings, rather than by a 48-step golden-section search: two to three times as fast, with depths that agree to rounding.

## 0.2.0

### Minor Changes

- [#11](https://github.com/thomasfosterau/effect-physics/pull/11) [`a7a7c09`](https://github.com/thomasfosterau/effect-physics/commit/a7a7c0901ec80b2230c379343f286a10e8a5170b) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add `Narrowphase` (contacts between spheres, capsules, boxes and planes, including a two-point manifold for capsules side by side), `Broadphase` (overlapping bounds by spatial hash or sweep-and-prune) and `Xpbd` (extended position-based dynamics for jointed capsule bodies, with muscles, hinge and cone limits, drives, distance constraints, ground and body contacts).

- [#11](https://github.com/thomasfosterau/effect-physics/pull/11) [`a8fa50a`](https://github.com/thomasfosterau/effect-physics/commit/a8fa50a6767cccec949b1724362a035bb8ca6c53) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add `Ode` (semi-implicit Euler, RK4 and adaptive Dormand–Prince RK45 over typed-array state, allocating nothing per step) and `Noise` (seeded value, Perlin and simplex noise in 2D and 3D, with fractal sums; matches three.js's `ImprovedNoise` and `SimplexNoise`).

### Patch Changes

- [#16](https://github.com/thomasfosterau/effect-physics/pull/16) [`0e3e844`](https://github.com/thomasfosterau/effect-physics/commit/0e3e8444b7cd4c503da3aa7b9439087f0795b679) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - `Narrowphase.boxBox` reports the push that actually separates the boxes. It used the overlap's width, which is too small when one box spans the other along the chosen axis (a thin wall through a box).

- [#15](https://github.com/thomasfosterau/effect-physics/pull/15) [`c58e62c`](https://github.com/thomasfosterau/effect-physics/commit/c58e62c6b407cc218b0e1a0794a5a99f6dbe07e2) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Faster lengths and normalisation: `Math.hypot` calls are replaced by inline three- and four-argument versions that compute it exactly as V8 does, so results are unchanged to the bit. Xpbd steps 15–25% faster, capsule–box contact twice as fast.

- [#18](https://github.com/thomasfosterau/effect-physics/pull/18) [`6ee3183`](https://github.com/thomasfosterau/effect-physics/commit/6ee318328825a16dc49ff10e0f1d09110ee2d9f1) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - `Noise.perlin2`, `perlin3` and their fractals are faster: the gradient signs come from a table rather than branches on random hash bits. Results are unchanged to the bit.

- [#19](https://github.com/thomasfosterau/effect-physics/pull/19) [`d7cbc0b`](https://github.com/thomasfosterau/effect-physics/commit/d7cbc0b2aa379c0de9e478da3c2b938d59d769ca) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Xpbd applies rolling resistance to velocities once per substep, rather than undoing each body's turn on every contact pass. A resting pile of logs no longer starts jittering, and the solve is a little cheaper.

- [#17](https://github.com/thomasfosterau/effect-physics/pull/17) [`bcba072`](https://github.com/thomasfosterau/effect-physics/commit/bcba072c713e6b5b40dd08543cd5d736b4ea20d9) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - `Broadphase.sweepAndPrune` is about 40% faster: it gathers the bounds into sorted order before sweeping, and skips the x test the sort already guarantees. It reports the same pairs in the same order.

- [#20](https://github.com/thomasfosterau/effect-physics/pull/20) [`0d7272c`](https://github.com/thomasfosterau/effect-physics/commit/0d7272c9834b38bf4f0074e091f44c3463a45abe) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Xpbd reuses each correction's inverse-inertia products instead of computing them twice, about 15% faster on a heap of logs. Results now match slop-cricket's ragdoll to within rounding (about 1e-12 a frame) rather than to the bit.

- [#21](https://github.com/thomasfosterau/effect-physics/pull/21) [`0865084`](https://github.com/thomasfosterau/effect-physics/commit/0865084cf47a9f3937a03724c498aeb85b810971) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Xpbd renormalises orientations with a plain square root and one reciprocal, about 9–13% faster per frame.

## 0.1.0

### Minor Changes

- [#1](https://github.com/thomasfosterau/effect-physics/pull/1) [`c6a6939`](https://github.com/thomasfosterau/effect-physics/commit/c6a6939f118453ca590b291f6edd6babf017b525) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - three.js-style geometry over typed arrays: `Vector2`, `Vector3`, `Vector4`, `Quaternion`, `Euler`, `Matrix3`, `Matrix4`, `Box3`, `Sphere`, `Plane`, `Ray`, `Frustum`, `Color`, `MathUtils` and `DataUtils`, with out-argument operations, `Vector3Columns` batch forms and immutable `Record` schemas.
