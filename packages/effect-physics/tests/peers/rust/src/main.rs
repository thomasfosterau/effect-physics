//! The Rust side of the cross-engine benchmarks: every case in the README that
//! a Rust crate covers, timed as the other harnesses time theirs. glam for
//! geometry, ode_solvers, noise, parry for collision queries and Rapier for
//! rigid bodies, all in f64. Prints one JSON result:
//! `cargo run --release > results/rust.json` (from this directory).

use std::hint::black_box;
use std::time::Instant;

use glam::{DMat4, DQuat, DVec3};
use noise::{NoiseFn, OpenSimplex, Perlin};
use ode_solvers::dop_shared::OutputType;
use ode_solvers::{Dopri5, Rk4, System, Vector2, Vector6};
use parry3d_f64::bounding_volume::Aabb;
use parry3d_f64::math::{Pose, Vector};
use parry3d_f64::partitioning::{Bvh, BvhBuildStrategy, BvhWorkspace};
use parry3d_f64::query;
use parry3d_f64::shape::{Capsule, Cuboid};
use rapier3d_f64::prelude::*;
use serde_json::{Value, json};

const TARGET: f64 = 0.1;
const BATCHES: usize = 5;

/// The median batch's time per call, in milliseconds.
fn measure(mut f: impl FnMut()) -> f64 {
    let mut n: usize = 1;
    loop {
        let start = Instant::now();
        for _ in 0..n {
            f();
        }
        let elapsed = start.elapsed().as_secs_f64();
        if elapsed >= TARGET {
            break;
        }
        n = (n * 2).max((n as f64 * TARGET * 1.2 / elapsed.max(1e-6)).ceil() as usize);
    }
    let mut times: Vec<f64> = (0..BATCHES)
        .map(|_| {
            let start = Instant::now();
            for _ in 0..n {
                f();
            }
            start.elapsed().as_secs_f64() * 1000.0 / n as f64
        })
        .collect();
    times.sort_by(f64::total_cmp);
    times[BATCHES / 2]
}

/// A deterministic stand-in for uniform noise on [−0.5, 0.5).
fn hash(k: f64) -> f64 {
    let x = (k.sin() * 43758.5453).fract();
    // `fract` keeps the sign; the other harnesses take x − floor(x).
    if x < 0.0 { x + 1.0 - 0.5 } else { x - 0.5 }
}

/// Entry k (from 0) weighted by 1 + k/length; matrices column-major.
fn weighted(xs: &[f64]) -> f64 {
    let n = xs.len() as f64;
    xs.iter()
        .enumerate()
        .map(|(k, x)| x * (1.0 + k as f64 / n))
        .sum()
}

struct Ball;
impl System<f64, Vector6<f64>> for Ball {
    fn system(&self, _t: f64, y: &Vector6<f64>, dy: &mut Vector6<f64>) {
        let speed = (y[3] * y[3] + y[4] * y[4] + y[5] * y[5]).sqrt();
        dy[0] = y[3];
        dy[1] = y[4];
        dy[2] = y[5];
        dy[3] = -0.02 * speed * y[3];
        dy[4] = -0.02 * speed * y[4] - 9.81;
        dy[5] = -0.02 * speed * y[5];
    }
}

struct Oscillator;
impl System<f64, Vector2<f64>> for Oscillator {
    fn system(&self, _t: f64, y: &Vector2<f64>, dy: &mut Vector2<f64>) {
        dy[0] = y[1];
        dy[1] = -y[0] - 0.1 * y[1];
    }
}

/// Dormand–Prince from t = 0 to `t1` at rtol 1e-6 and atol 1e-9 (the crate's
/// other defaults), keeping only the accepted steps.
macro_rules! dopri5 {
    ($f:expr, $t1:expr, $y0:expr) => {
        Dopri5::from_param(
            $f,
            0.0,
            $t1,
            $t1,
            $y0,
            1e-6,
            1e-9,
            0.9,
            0.04,
            0.2,
            10.0,
            $t1,
            0.0,
            100_000,
            1000,
            OutputType::Sparse,
        )
    };
}

fn chain() -> PhysicsWorld {
    let mut world = PhysicsWorld::new();
    world.integration_parameters.num_solver_iterations = 20;
    let mut parent = world
        .bodies
        .insert(RigidBodyBuilder::fixed().translation(Vector::new(0.0, 5.0, 0.0)));
    for i in 0..20 {
        let link = world.bodies.insert(
            RigidBodyBuilder::dynamic()
                .translation(Vector::new(0.1 + i as f64 * 0.2, 5.0, 0.0))
                .can_sleep(false),
        );
        // No collisions: the links are joined, as in the other engines.
        let collider = ColliderBuilder::capsule_x(0.1, 0.02)
            .mass(1.0)
            .collision_groups(InteractionGroups::none());
        world
            .colliders
            .insert_with_parent(collider, link, &mut world.bodies);
        let joint = SphericalJointBuilder::new()
            .local_anchor1(if i == 0 {
                Vector::ZERO
            } else {
                Vector::new(0.1, 0.0, 0.0)
            })
            .local_anchor2(Vector::new(-0.1, 0.0, 0.0));
        world.impulse_joints.insert(parent, link, joint, true);
        parent = link;
    }
    world
}

fn heap() -> PhysicsWorld {
    let mut world = PhysicsWorld::new();
    world.integration_parameters.num_solver_iterations = 20;
    world.colliders.insert(
        ColliderBuilder::halfspace(rapier3d_f64::na::Unit::new_unchecked(Vector::Y)).friction(0.8),
    );
    for i in 0..100 {
        let position = Vector::new(
            ((i % 10) as f64 - 4.5) * 0.12,
            0.06 + (i / 10) as f64 * 0.11,
            (i % 3) as f64 * 0.05,
        );
        let log = world.bodies.insert(
            RigidBodyBuilder::dynamic()
                .translation(position)
                .can_sleep(false),
        );
        let collider = ColliderBuilder::capsule_z(0.25, 0.05)
            .mass(1.0)
            .friction(0.8);
        world
            .colliders
            .insert_with_parent(collider, log, &mut world.bodies);
    }
    world
}

fn main() {
    let mut results: Vec<Value> = Vec::new();
    let mut record = |name: &str, via: &str, ms: f64, value: Option<f64>| {
        results.push(json!({ "case": name, "via": via, "ms": ms, "value": value }));
    };

    // 1,000 transforms: transform i uses hash(10i + 1) to hash(10i + 10).
    let n = 1000;
    let h = |i: usize, k: usize| hash((10 * i + k) as f64);
    let positions: Vec<DVec3> = (0..n)
        .map(|i| DVec3::new(10.0 * h(i, 1), 10.0 * h(i, 2), 10.0 * h(i, 3)))
        .collect();
    let scales: Vec<DVec3> = (0..n)
        .map(|i| DVec3::new(1.5 + h(i, 4), 1.5 + h(i, 5), 1.5 + h(i, 6)))
        .collect();
    let rotations: Vec<DQuat> = (0..n)
        .map(|i| DQuat::from_xyzw(h(i, 7), h(i, 8), h(i, 9), h(i, 10)).normalize())
        .collect();
    let matrices: Vec<DMat4> = (0..n)
        .map(|i| DMat4::from_scale_rotation_translation(scales[i], rotations[i], positions[i]))
        .collect();
    let mut out = vec![DMat4::IDENTITY; n];
    let flat = |ms: &[DMat4]| -> Vec<f64> { ms.iter().flat_map(|m| m.to_cols_array()).collect() };

    let compose = |out: &mut [DMat4]| {
        for i in 0..n {
            out[i] = DMat4::from_scale_rotation_translation(scales[i], rotations[i], positions[i]);
        }
        black_box(&out);
    };
    compose(&mut out);
    let value = weighted(&flat(&out));
    record(
        "geometry.compose",
        "glam",
        measure(|| compose(&mut out)),
        Some(value),
    );

    let multiply = |out: &mut [DMat4]| {
        for i in 0..n {
            out[i] = matrices[i] * matrices[n - 1 - i];
        }
        black_box(&out);
    };
    multiply(&mut out);
    let value = weighted(&flat(&out));
    record(
        "geometry.multiply",
        "glam",
        measure(|| multiply(&mut out)),
        Some(value),
    );

    let invert = |out: &mut [DMat4]| {
        for i in 0..n {
            out[i] = matrices[i].inverse();
        }
        black_box(&out);
    };
    invert(&mut out);
    let value = weighted(&flat(&out));
    record(
        "geometry.invert",
        "glam",
        measure(|| invert(&mut out)),
        Some(value),
    );

    let mut slerped = vec![DQuat::IDENTITY; n];
    let slerp = |out: &mut [DQuat]| {
        for i in 0..n {
            out[i] = rotations[i].slerp(rotations[n - 1 - i], 0.3);
        }
        black_box(&out);
    };
    slerp(&mut slerped);
    let value = weighted(
        &slerped
            .iter()
            .flat_map(|q| q.to_array())
            .collect::<Vec<_>>(),
    );
    record(
        "geometry.slerp",
        "glam",
        measure(|| slerp(&mut slerped)),
        Some(value),
    );

    // 100,000 points: point j is hash(3j + 1), hash(3j + 2), hash(3j + 3).
    let cloud: Vec<DVec3> = (0..100_000)
        .map(|j| {
            DVec3::new(
                hash((3 * j + 1) as f64),
                hash((3 * j + 2) as f64),
                hash((3 * j + 3) as f64),
            )
        })
        .collect();
    let mut moved = vec![DVec3::ZERO; cloud.len()];
    let points = |vs: &[DVec3]| -> Vec<f64> { vs.iter().flat_map(|v| v.to_array()).collect() };
    let m0 = matrices[0];
    let transform = |out: &mut [DVec3]| {
        for (o, p) in out.iter_mut().zip(&cloud) {
            *o = m0.project_point3(*p);
        }
        black_box(&out);
    };
    transform(&mut moved);
    let value = weighted(&points(&moved));
    record(
        "geometry.transformPoints",
        "glam",
        measure(|| transform(&mut moved)),
        Some(value),
    );

    let q0 = rotations[0];
    let rotate = |out: &mut [DVec3]| {
        for (o, p) in out.iter_mut().zip(&cloud) {
            *o = q0 * *p;
        }
        black_box(&out);
    };
    rotate(&mut moved);
    let value = weighted(&points(&moved));
    record(
        "geometry.rotatePoints",
        "glam",
        measure(|| rotate(&mut moved)),
        Some(value),
    );

    // The ball and the oscillator.
    let y0 = Vector6::new(0.0, 1.0, 0.0, 30.0, 8.0, 2.0);
    let rk4 = || {
        let mut solver = Rk4::new(Ball, 0.0, y0, 1.0, 1e-3);
        solver.integrate().unwrap();
        *solver.y_out().last().unwrap()
    };
    let value = weighted(rk4().as_slice());
    record(
        "ode.rk4",
        "ode_solvers",
        measure(|| {
            black_box(rk4());
        }),
        Some(value),
    );
    let rk45 = || {
        let mut solver = dopri5!(Ball, 1.0, y0);
        solver.integrate().unwrap();
        *solver.y_out().last().unwrap()
    };
    let value = weighted(rk45().as_slice());
    record(
        "ode.rk45",
        "ode_solvers",
        measure(|| {
            black_box(rk45());
        }),
        Some(value),
    );
    let oscillator = || {
        let mut solver = dopri5!(Oscillator, 50.0, Vector2::new(1.0, 0.0));
        solver.integrate().unwrap();
        *solver.y_out().last().unwrap()
    };
    let value = weighted(oscillator().as_slice());
    record(
        "ode.rk45.oscillator",
        "ode_solvers",
        measure(|| {
            black_box(oscillator());
        }),
        Some(value),
    );

    // A 256×256 field 0.05 apart.
    let mut field = vec![0.0; 256 * 256];
    let perlin = Perlin::new(1);
    record(
        "noise.perlin3",
        "noise",
        measure(|| {
            for j in 0..256 {
                for i in 0..256 {
                    field[j * 256 + i] = perlin.get([i as f64 * 0.05, j as f64 * 0.05, 0.5]);
                }
            }
            black_box(&field);
        }),
        None,
    );
    let simplex = OpenSimplex::new(1);
    record(
        "noise.simplex2",
        "noise (OpenSimplex)",
        measure(|| {
            for j in 0..256 {
                for i in 0..256 {
                    field[j * 256 + i] = simplex.get([i as f64 * 0.05, j as f64 * 0.05]);
                }
            }
            black_box(&field);
        }),
        None,
    );

    // 2,000 boxes: box i's min corner is 30·(hash(4i + 1 … 4i + 3) + ½), its size 0.75 + hash(4i + 4)/2.
    let aabbs: Vec<Aabb> = (0..2000)
        .map(|i| {
            let min = Vector::new(
                30.0 * (hash((4 * i + 1) as f64) + 0.5),
                30.0 * (hash((4 * i + 2) as f64) + 0.5),
                30.0 * (hash((4 * i + 3) as f64) + 0.5),
            );
            Aabb::new(
                min,
                min + Vector::splat(0.75 + hash((4 * i + 4) as f64) / 2.0),
            )
        })
        .collect();
    let mut workspace = BvhWorkspace::default();
    let mut pairs = || {
        let bvh = Bvh::from_leaves(BvhBuildStrategy::Binned, &aabbs);
        let mut count = 0;
        bvh.traverse_bvtt_single_tree::<false>(&mut workspace, &mut |a, b| {
            if aabbs[a as usize].intersects(&aabbs[b as usize]) {
                count += 1;
            }
        });
        count
    };
    let value = pairs() as f64;
    record(
        "broadphase.pairs",
        "parry (Bvh, rebuilt)",
        measure(|| {
            black_box(pairs());
        }),
        Some(value),
    );

    // 10,000 capsules and boxes near the origin, each tested against the next (cyclically).
    let m = 10_000;
    let capsules: Vec<Capsule> = (0..m)
        .map(|i| {
            let k = (8 * i + 1) as f64;
            let a = Vector::new(hash(k), hash(k + 1.0), hash(k + 2.0));
            let b = a + Vector::new(hash(k + 3.0), hash(k + 4.0), hash(k + 5.0));
            Capsule::new(a, b, 0.1 + 0.1 * (hash(k + 6.0) + 0.5))
        })
        .collect();
    let identity = Pose::IDENTITY;
    let capsule_depths = || {
        let mut total = 0.0;
        for i in 0..m {
            if let Ok(Some(c)) = query::contact(
                &identity,
                &capsules[i],
                &identity,
                &capsules[(i + 1) % m],
                0.0,
            ) {
                total -= c.dist;
            }
        }
        total
    };
    let value = capsule_depths();
    record(
        "narrowphase.capsuleCapsule",
        "parry",
        measure(|| {
            black_box(capsule_depths());
        }),
        Some(value),
    );

    let boxes: Vec<(Pose, Cuboid)> = (0..m)
        .map(|i| {
            let k = (4 * i + 500_000) as f64;
            let r = 0.1 + 0.2 * (hash(k + 3.0) + 0.5);
            (
                Pose::from_translation(Vector::new(hash(k), hash(k + 1.0), hash(k + 2.0))),
                Cuboid::new(Vector::splat(r)),
            )
        })
        .collect();
    let box_depths = || {
        let mut total = 0.0;
        for i in 0..m {
            let (p1, s1) = &boxes[i];
            let (p2, s2) = &boxes[(i + 1) % m];
            if let Ok(Some(c)) = query::contact(p1, s1, p2, s2, 0.0) {
                total -= c.dist;
            }
        }
        total
    };
    let value = box_depths();
    record(
        "narrowphase.boxBox",
        "parry",
        measure(|| {
            black_box(box_depths());
        }),
        Some(value),
    );

    // The scenes, run for a second first so their contacts have formed.
    for (name, mut world) in [("rigid.chain", chain()), ("rigid.heap", heap())] {
        for _ in 0..60 {
            world.step();
        }
        record(name, "Rapier", measure(|| world.step()), None);
    }

    println!(
        "{}",
        json!({
            "library": "Rust",
            "version": format!(
                "{}; glam 0.34, ode_solvers 0.6, noise 0.9, parry3d-f64 0.31, rapier3d-f64 0.36",
                std::env::var("RUSTC_VERSION").unwrap_or_else(|_| "rustc".to_string())
            ),
            "results": results,
        })
    );
}
