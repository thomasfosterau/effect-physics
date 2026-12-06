# The Julia side of the cross-engine benchmarks: the geometry and ODE cases in
# the README, timed as the other harnesses time theirs (StaticArrays,
# Rotations, Quaternions and OrdinaryDiffEq). Prints one JSON result:
# `julia --project=tests/peers tests/peers/julia.jl > results/julia.json`.

using LinearAlgebra
using OrdinaryDiffEqLowOrderRK
using Quaternions
using Rotations
using StaticArrays

const TARGET = 0.1
const BATCHES = 5

# The median batch's time per call, in milliseconds.
function measure(f)
    n = 1
    while true
        start = time_ns()
        for _ in 1:n
            f()
        end
        elapsed = (time_ns() - start) / 1e9
        elapsed >= TARGET && break
        n = max(n * 2, ceil(Int, n * TARGET * 1.2 / max(elapsed, 1e-6)))
    end
    times = map(1:BATCHES) do _
        start = time_ns()
        for _ in 1:n
            f()
        end
        (time_ns() - start) / 1e6 / n
    end
    sort(times)[BATCHES ÷ 2 + 1]
end

# A deterministic stand-in for uniform noise on [-0.5, 0.5).
hash(k) = (x = sin(Float64(k)) * 43758.5453; x - floor(x) - 0.5)

# Entry k (from 0) weighted by 1 + k/length; matrices column-major, as Julia stores them.
function weighted(xs)
    n = length(xs)
    sum(x * (1 + (k - 1) / n) for (k, x) in enumerate(xs))
end

# 1,000 transforms: transform i (from 0) uses hash(10i + 1) to hash(10i + 10).
const N = 1000
h(i, k) = hash(10i + k)
const positions = [SVector(10h(i, 1), 10h(i, 2), 10h(i, 3)) for i in 0:N-1]
const scales = [SVector(1.5 + h(i, 4), 1.5 + h(i, 5), 1.5 + h(i, 6)) for i in 0:N-1]
# Quaternions as (w, x, y, z), normalised; the harnesses' inputs are [x, y, z, w].
const quats = [(q = Quaternion(h(i, 10), h(i, 7), h(i, 8), h(i, 9)); q / abs(q)) for i in 0:N-1]

function compose(p, q, s)
    r = SMatrix{3,3}(QuatRotation(q.s, q.v1, q.v2, q.v3, false)) * Diagonal(s)
    SMatrix{4,4}(r[1, 1], r[2, 1], r[3, 1], 0, r[1, 2], r[2, 2], r[3, 2], 0, r[1, 3], r[2, 3], r[3, 3], 0, p[1], p[2], p[3], 1)
end

const matrices = [compose(positions[i], quats[i], scales[i]) for i in 1:N]
const out = Vector{SMatrix{4,4,Float64,16}}(undef, N)
const slerped = Vector{QuaternionF64}(undef, N)
flat(ms) = reduce(vcat, vec.(ms))

compose_all() = (for i in 1:N; out[i] = compose(positions[i], quats[i], scales[i]); end; out)
multiply_all() = (for i in 1:N; out[i] = matrices[i] * matrices[N+1-i]; end; out)
invert_all() = (for i in 1:N; out[i] = inv(matrices[i]); end; out)
slerp_all() = (for i in 1:N; slerped[i] = slerp(quats[i], quats[N+1-i], 0.3); end; slerped)

# 100,000 points: point j (from 0) is hash(3j + 1), hash(3j + 2), hash(3j + 3).
const cloud = [SVector(hash(3j + 1), hash(3j + 2), hash(3j + 3)) for j in 0:99_999]
const moved = similar(cloud)
const m0 = matrices[1]
const r0 = SMatrix{3,3}(QuatRotation(quats[1].s, quats[1].v1, quats[1].v2, quats[1].v3, false))

function transform_points()
    for j in eachindex(cloud)
        p = m0 * SVector(cloud[j]..., 1.0)
        moved[j] = SVector(p[1], p[2], p[3]) / p[4]
    end
    moved
end
rotate_points() = (for j in eachindex(cloud); moved[j] = r0 * cloud[j]; end; moved)
points_checksum(vs) = weighted(reduce(vcat, vs))

# A projectile with quadratic drag, and a damped oscillator.
function ball(y, _p, _t)
    v = SVector(y[4], y[5], y[6])
    a = -0.02 * norm(v) * v - SVector(0.0, 9.81, 0.0)
    SVector(v[1], v[2], v[3], a[1], a[2], a[3])
end
oscillator(y, _p, _t) = SVector(y[2], -y[1] - 0.1y[2])
const ball_problem = ODEProblem(ball, SVector(0.0, 1.0, 0.0, 30.0, 8.0, 2.0), (0.0, 1.0))
const oscillator_problem = ODEProblem(oscillator, SVector(1.0, 0.0), (0.0, 50.0))
final(solution) = weighted(solution.u[end])

checked(run, check) = (run, () -> (run(); check()))
summed(f) = (f, f)

cases = [
    "geometry.compose" => checked(compose_all, () -> weighted(flat(out))),
    "geometry.multiply" => checked(multiply_all, () -> weighted(flat(out))),
    "geometry.invert" => checked(invert_all, () -> weighted(flat(out))),
    "geometry.slerp" => checked(slerp_all, () -> weighted(reduce(vcat, [[q.v1, q.v2, q.v3, q.s] for q in slerped]))),
    "geometry.transformPoints" => checked(transform_points, () -> points_checksum(moved)),
    "geometry.rotatePoints" => checked(rotate_points, () -> points_checksum(moved)),
    "ode.rk4" => summed(() -> final(solve(ball_problem, RK4(); dt = 1e-3, adaptive = false, save_everystep = false))),
    "ode.rk45" => summed(() -> final(solve(ball_problem, DP5(); reltol = 1e-6, abstol = 1e-9, save_everystep = false))),
    "ode.rk45.oscillator" =>
        summed(() -> final(solve(oscillator_problem, DP5(); reltol = 1e-6, abstol = 1e-9, save_everystep = false))),
]

json_number(x) = x === nothing ? "null" : repr(Float64(x))
results = map(cases) do (name, (run, value))
    v = value()
    library = startswith(name, "ode") ? "OrdinaryDiffEq" : name == "geometry.slerp" ? "Quaternions" : "StaticArrays"
    "{\"case\":\"$name\",\"via\":\"$library\",\"ms\":$(json_number(measure(run))),\"value\":$(json_number(v))}"
end

versions = join(
    ["$(name) $(pkgversion(m))" for (name, m) in
     [("StaticArrays", StaticArrays), ("Rotations", Rotations), ("Quaternions", Quaternions),
      ("OrdinaryDiffEqLowOrderRK", OrdinaryDiffEqLowOrderRK)]],
    ", ",
)
println(
    "{\"library\":\"Julia\",\"version\":\"$(VERSION) ($versions)\",\"results\":[$(join(results, ","))]}",
)
