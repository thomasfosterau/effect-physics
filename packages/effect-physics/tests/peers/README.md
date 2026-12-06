# Benchmarks against other engines

The same cases are timed in effect-physics and in other ecosystems' geometry, ODE, noise, collision and rigid-body libraries:

- **Python**: NumPy (vectorised over the whole batch), PyGLM, SciPy, [FCL](https://github.com/flexible-collision-library/fcl) and [MuJoCo](https://mujoco.org).
- **Rust**: [glam](https://github.com/bitshifter/glam-rs), [ode_solvers](https://github.com/srenevey/ode-solvers), [noise](https://github.com/Razaekel/noise-rs), [parry](https://parry.rs) and [Rapier](https://rapier.rs), all in `f64`.
- **Julia**: StaticArrays, Rotations, Quaternions and OrdinaryDiffEq.

The [workflow](../../../../.github/workflows/bench-peers.yml) runs weekly and on demand, and on a PR that changes these files. It runs everything on one runner, one thread each, and writes the table to the job summary.

Every harness times a case the same way. It calibrates a batch of calls to last at least 0.1 s, runs five batches, and reports the median batch's time per call. Each harness builds its inputs from the same formulas, with `hash(k) = frac(sin(k) · 43758.5453) − 0.5` standing in for uniform noise. Each case also returns a checksum, computed outside the timed calls; the report marks with ⚠️ any library whose checksum disagrees with effect-physics' (relative 1e-8, or 1e-4 for the adaptive integrators and contact depths). Noise and rigid-body cases have no checksum: each library has its own permutation table or solver.

| Cases              | What each times                                                                                                                          |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `geometry.*`       | 1,000 transforms: compose from position, quaternion and scale; multiply; invert; slerp. 100,000 points through a matrix and a quaternion |
| `ode.rk4`          | 1,000 fixed RK4 steps of a ball with quadratic drag                                                                                      |
| `ode.rk45*`        | Dormand–Prince at rtol 1e-6, atol 1e-9: the ball for one second, a damped oscillator for 50                                              |
| `noise.*`          | A 256 × 256 field of Perlin 3D and simplex 2D noise                                                                                      |
| `broadphase.pairs` | The overlapping pairs among 2,000 boxes                                                                                                  |
| `narrowphase.*`    | Contact depth for 10,000 capsule–capsule and box–box pairs                                                                               |
| `rigid.*`          | One 60 Hz frame of 20 substeps: a chain of 20 jointed links, and a heap of 100 colliding logs                                            |

The rigid-body scenes are set up alike: the same bodies, masses, friction and 20 substeps a frame (MuJoCo's timestep is 1/1200 s; Rapier's `num_solver_iterations` is 20, and Xpbd makes one contact pass a substep), with sleeping off; MuJoCo's chain joints carry a little damping (0.01), without which its thin links go unstable after a few seconds. They are still different solvers (MuJoCo works in joint coordinates, Rapier is an impulse solver, Xpbd is position-based), so they compare what a similar scene costs rather than the same arithmetic. Where a library has no counterpart, its cell is empty: SciPy has no fixed-step RK4, and Python's pure-Python noise packages are not representative.

To run it locally from `packages/effect-physics`, with Python, Rust and Julia installed:

```sh
mkdir -p results
node tests/peers/effect-physics.ts > results/effect-physics.json
pip install -r tests/peers/requirements.txt && python3 -I tests/peers/python.py > results/python.json
(cd tests/peers/rust && cargo run --release) > results/rust.json
julia --project=tests/peers -e 'using Pkg; Pkg.instantiate()'
julia --project=tests/peers tests/peers/julia.jl > results/julia.json
node tests/peers/report.ts results
```

A new case goes in every harness that can run it, under the same name, built from the same inputs.
