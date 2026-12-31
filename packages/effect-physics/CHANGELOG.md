# @thomasfosterau/effect-physics

## 0.4.1

### Patch Changes

- [#81](https://github.com/thomasfosterau/effect-physics/pull/81) [`9c2890e`](https://github.com/thomasfosterau/effect-physics/commit/9c2890eef3726f1ce75d35d825ed6f499eb33243) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Spell out the one-letter parameter names in the declarations and doc comments, so an editor shows what each argument is. Behaviour is unchanged.

## 0.4.0

### Minor Changes

- [#35](https://github.com/thomasfosterau/effect-physics/pull/35) [`a94cb92`](https://github.com/thomasfosterau/effect-physics/commit/a94cb92415269f14e2b0374da78ea486d6a557ed) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add `Gait`: a walker that plants feet where they land, so a figure's shoes stay still on the ground while it walks, runs, turns or shuffles. It times steps from human gait data (cadence, duty factor, stride length) and reports each footfall with its landing forces.

- [#34](https://github.com/thomasfosterau/effect-physics/pull/34) [`6f4e93f`](https://github.com/thomasfosterau/effect-physics/commit/6f4e93f8cfba3d07bf3257bec7021b8ea9929a43) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add `Imprint`: ground that keeps the marks of what pressed on it. A grid of cells records dent depth, crumbled crust (rough), worn turf (bare) and scrapes; `stamp` presses an elliptical contact (force, slide, twist, studs) into it against a `Soil`'s yield pressure, with fatigue below the yield; `sample` reads the channels and the dented surface's slope under a patch; `settle` models rolling or a night's rest.

- [#33](https://github.com/thomasfosterau/effect-physics/pull/33) [`ab6ea36`](https://github.com/thomasfosterau/effect-physics/commit/ab6ea362e8ab8c7561d06072fef7f2698f0eb4ef) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add `Rolling`: a ball meeting the ground. `bounce` applies the impact impulse (restitution that falls off with impact speed, ploughing into soft ground, Coulomb friction against the contact slip that trades spin for speed), and `step` slides the ball until friction makes it roll, then slows it with rolling resistance and speed-proportional grass drag, runs it down slopes and winds pivoting spin down. `rollingDistance` and `rollingTime` give the closed forms on flat ground.

- [#28](https://github.com/thomasfosterau/effect-physics/pull/28) [`0938953`](https://github.com/thomasfosterau/effect-physics/commit/09389531dcb7f68083ef81b18cf9009fad36e5e2) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - `Xpbd` ends each substep with Müller et al.'s velocity solve for contacts, without restitution (on unless `velocitySolve: false`): each contact's normal velocity is taken off, so a body pushed out of an overlap no longer flies off and one contact pass per substep holds a pile of logs. `World.rolls` and `rollCount` are now `contacts` and `contactCount`, with each contact's levers.

### Patch Changes

- [#27](https://github.com/thomasfosterau/effect-physics/pull/27) [`bf5aa1d`](https://github.com/thomasfosterau/effect-physics/commit/bf5aa1d08126f1098cde0037665ddcd63148b1ae) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - `Xpbd` friction between bodies takes each log's slide and lever on its axis along its length, and at the contact surface only across it. A log resting on another loose log no longer walks along its length (it crept millimetres a second and fell off a heap), and a heap of logs now comes fully to rest.

- [#32](https://github.com/thomasfosterau/effect-physics/pull/32) [`d56e436`](https://github.com/thomasfosterau/effect-physics/commit/d56e436169fb543a584bcf8d8cf51709224b5019) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - `Xpbd` contacts are cheaper: a capsule's inverse inertia uses its symmetry about its axis, friction measures a contact's slide with one relative turn instead of two pose round trips, and the contact kernels take plain square roots. Results change only by rounding.

- [#29](https://github.com/thomasfosterau/effect-physics/pull/29) [`12d24fc`](https://github.com/thomasfosterau/effect-physics/commit/12d24fc3edb4063f573f37af09595c827dd3998d) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - `Xpbd` friction follows Coulomb's law: its λ is capped at `friction` times the contact's normal λ. It was capped by the penetration depth, which held about four times harder, so a log slid along a slope stopped in a fifth of the distance it should.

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
