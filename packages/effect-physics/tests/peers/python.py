"""The Python side of the cross-engine benchmarks.

Every case in the README that a Python library covers, timed as the other
harnesses time theirs: NumPy (vectorised over the batch), PyGLM, SciPy, FCL
and MuJoCo. Prints one JSON result:
`python3 -I tests/peers/python.py > results/python.json`.
"""

import json
import math
import platform
import time
from importlib.metadata import version

import fcl
import glm
import mujoco
import numpy as np
from scipy.integrate import solve_ivp

TARGET = 0.1
BATCHES = 5


def measure(f):
    """The median batch's time per call, in milliseconds."""
    n = 1
    while True:
        start = time.perf_counter()
        for _ in range(n):
            f()
        elapsed = time.perf_counter() - start
        if elapsed >= TARGET:
            break
        n = max(n * 2, math.ceil(n * TARGET * 1.2 / max(elapsed, 1e-6)))
    times = []
    for _ in range(BATCHES):
        start = time.perf_counter()
        for _ in range(n):
            f()
        times.append((time.perf_counter() - start) * 1000 / n)
    return sorted(times)[BATCHES // 2]


def hash_(k):
    """A deterministic stand-in for uniform noise on [-0.5, 0.5)."""
    x = np.sin(np.asarray(k, dtype=np.float64)) * 43758.5453
    return x - np.floor(x) - 0.5


def weighted(xs):
    """Entry k (from 0) weighted by 1 + k/length; matrices column-major."""
    xs = np.ravel(np.asarray(xs, dtype=np.float64))
    return float(np.sum(xs * (1 + np.arange(xs.size) / xs.size)))


def column_major(ms):
    return np.transpose(ms, (0, 2, 1))


# 1,000 transforms: transform i uses hash(10i + 1) to hash(10i + 10).
N = 1000
H = hash_(np.arange(1, 10 * N + 1)).reshape(N, 10)
positions = 10 * H[:, 0:3]
scales = 1.5 + H[:, 3:6]
quats = H[:, 6:10] / np.linalg.norm(H[:, 6:10], axis=1, keepdims=True)  # x, y, z, w


def rotation_matrices(q):
    x, y, z, w = q[:, 0], q[:, 1], q[:, 2], q[:, 3]
    return np.stack(
        [
            np.stack([1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], -1),
            np.stack([2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], -1),
            np.stack([2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)], -1),
        ],
        -2,
    )


def compose(p, q, s):
    m = np.zeros((len(p), 4, 4))
    m[:, :3, :3] = rotation_matrices(q) * s[:, None, :]
    m[:, :3, 3] = p
    m[:, 3, 3] = 1
    return m


matrices = compose(positions, quats, scales)

# 100,000 points: point j is hash(3j + 1), hash(3j + 2), hash(3j + 3).
P = 100_000
cloud = hash_(np.arange(1, 3 * P + 1)).reshape(P, 3)
m0 = matrices[0]


def transform_points():
    h = cloud @ m0[:3, :3].T + m0[:3, 3]
    w = cloud @ m0[3, :3] + m0[3, 3]
    return h / w[:, None]


q0 = quats[0]


def rotate_points():
    u = q0[:3]
    t = 2 * np.cross(u, cloud)
    return cloud + q0[3] * t + np.cross(u, t)


glm_quats = [glm.dquat(q[3], q[0], q[1], q[2]) for q in quats]


def slerp():
    return [glm.slerp(glm_quats[i], glm_quats[N - 1 - i], 0.3) for i in range(N)]


def slerp_checksum():
    return weighted([[q.x, q.y, q.z, q.w] for q in slerp()])


# A projectile with quadratic drag, and a damped oscillator.
DRAG = 0.02


def ball(_t, y):
    v = y[3:]
    speed = math.hypot(v[0], v[1], v[2])
    return [v[0], v[1], v[2], -DRAG * speed * v[0], -DRAG * speed * v[1] - 9.81, -DRAG * speed * v[2]]


def oscillator(_t, y):
    return [y[1], -y[0] - 0.1 * y[1]]


def rk45(f, y0, t1):
    return solve_ivp(f, (0, t1), y0, method="RK45", rtol=1e-6, atol=1e-9).y[:, -1]


# 2,000 boxes: box i's min corner is 30·(hash(4i + 1 … 4i + 3) + ½), its size 0.75 + hash(4i + 4)/2.
B = 2000
HB = hash_(np.arange(1, 4 * B + 1)).reshape(B, 4)
box_min = 30 * (HB[:, 0:3] + 0.5)
box_size = 0.75 + HB[:, 3] / 2
manager = fcl.DynamicAABBTreeCollisionManager()
box_objects = [
    fcl.CollisionObject(fcl.Box(s, s, s), fcl.Transform(lo + s / 2)) for lo, s in zip(box_min, box_size)
]
manager.registerObjects(box_objects)
manager.setup()


def pair_counter(o1, o2, data):
    result = fcl.CollisionResult()
    if fcl.collide(o1, o2, data.request, result):
        data.result.is_collision = True
        data.result.contacts.append(None)
    return False


def broadphase_count():
    data = fcl.CollisionData(request=fcl.CollisionRequest(num_max_contacts=1))
    manager.update()
    manager.collide(data, pair_counter)
    return len(data.result.contacts)


# 10,000 capsules and boxes near the origin, each tested against the next (cyclically).
M = 10_000


def capsule_object(a, b, r):
    axis = b - a
    length = float(np.linalg.norm(axis))
    # FCL's capsule lies along its local z axis: rotate z onto the segment.
    z = np.array([0.0, 0.0, 1.0])
    d = axis / length
    c = np.cross(z, d)
    s = float(np.linalg.norm(c))
    if s < 1e-12:
        rot = np.eye(3) if d[2] > 0 else np.diag([1.0, -1.0, -1.0])
    else:
        k = c / s
        K = np.array([[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]])
        rot = np.eye(3) + s * K + (1 - d[2]) * K @ K
    return fcl.CollisionObject(fcl.Capsule(r, length), fcl.Transform(rot, (a + b) / 2))


HC = hash_(np.arange(1, 8 * M + 1)).reshape(M, 8)
capsules = [capsule_object(h[0:3], h[0:3] + h[3:6], 0.1 + 0.1 * (h[6] + 0.5)) for h in HC]
HX = hash_(np.arange(500_000, 500_000 + 4 * M)).reshape(M, 4)
boxes = [fcl.CollisionObject(fcl.Box(*(2 * (0.1 + 0.2 * (h[3] + 0.5)),) * 3), fcl.Transform(h[0:3])) for h in HX]


def depths(objects):
    request = fcl.CollisionRequest(num_max_contacts=1, enable_contact=True)
    total = 0.0
    for i in range(M):
        result = fcl.CollisionResult()
        if fcl.collide(objects[i], objects[(i + 1) % M], request, result):
            total += result.contacts[0].penetration_depth
    return total


# The scenes, y up, stepped 20 times a 60 Hz frame. The chain's joints carry a
# little damping: undamped, MuJoCo's thin links go unstable after a few seconds.
CHAIN = """
<mujoco>
  <option timestep="{dt}" gravity="0 -9.81 0"/>
  <default><geom contype="0" conaffinity="0"/><joint damping="0.01"/></default>
  <worldbody>{links}</worldbody>
</mujoco>
"""


def chain_model():
    body = ""
    for i in reversed(range(20)):
        pos = "0.1 5 0" if i == 0 else "0.2 0 0"
        body = (
            f'<body pos="{pos}"><joint type="ball" pos="-0.1 0 0"/>'
            f'<geom type="capsule" fromto="-0.1 0 0 0.1 0 0" size="0.02" mass="1"/>{body}</body>'
        )
    return mujoco.MjModel.from_xml_string(CHAIN.format(dt=1 / 1200, links=body))


HEAP = """
<mujoco>
  <option timestep="{dt}" gravity="0 -9.81 0"/>
  <default><geom condim="6" friction="0.8 0.05 0.05"/></default>
  <worldbody>
    <geom type="plane" size="0 0 1" zaxis="0 1 0"/>
    {logs}
  </worldbody>
</mujoco>
"""


def heap_model():
    logs = "".join(
        f'<body pos="{((i % 10) - 4.5) * 0.12} {0.06 + (i // 10) * 0.11} {(i % 3) * 0.05}"><freejoint/>'
        f'<geom type="capsule" fromto="0 0 -0.25 0 0 0.25" size="0.05" mass="1"/></body>'
        for i in range(100)
    )
    return mujoco.MjModel.from_xml_string(HEAP.format(dt=1 / 1200, logs=logs))


def stepper(model):
    data = mujoco.MjData(model)

    def frame():
        mujoco.mj_step(model, data, nstep=20)

    for _ in range(60):
        frame()
    return frame


def checked(run, check):
    return run, lambda: (run(), check())[1]


def summed(f):
    return f, f


def timed(f):
    return f, lambda: None


cases = {
    "geometry.compose": (
        "NumPy",
        checked(lambda: compose(positions, quats, scales), lambda: weighted(column_major(compose(positions, quats, scales)))),
    ),
    "geometry.multiply": (
        "NumPy",
        checked(lambda: matrices @ matrices[::-1], lambda: weighted(column_major(matrices @ matrices[::-1]))),
    ),
    "geometry.invert": (
        "NumPy",
        checked(lambda: np.linalg.inv(matrices), lambda: weighted(column_major(np.linalg.inv(matrices)))),
    ),
    "geometry.slerp": ("PyGLM", checked(slerp, slerp_checksum)),
    "geometry.transformPoints": ("NumPy", checked(transform_points, lambda: weighted(transform_points()))),
    "geometry.rotatePoints": ("NumPy", checked(rotate_points, lambda: weighted(rotate_points()))),
    "ode.rk45": ("SciPy", summed(lambda: weighted(rk45(ball, [0, 1, 0, 30, 8, 2], 1)))),
    "ode.rk45.oscillator": ("SciPy", summed(lambda: weighted(rk45(oscillator, [1, 0], 50)))),
    "broadphase.pairs": ("FCL", summed(broadphase_count)),
    "narrowphase.capsuleCapsule": ("FCL", summed(lambda: depths(capsules))),
    "narrowphase.boxBox": ("FCL", summed(lambda: depths(boxes))),
    "rigid.chain": ("MuJoCo", timed(stepper(chain_model()))),
    "rigid.heap": ("MuJoCo", timed(stepper(heap_model()))),
}

libraries = ["numpy", "PyGLM", "scipy", "python-fcl", "mujoco"]
print(
    json.dumps(
        {
            "library": "Python",
            "version": f"Python {platform.python_version()}; "
            + ", ".join(f"{name} {version(name)}" for name in libraries),
            "results": [
                {"case": name, "via": via, "ms": measure(run), "value": value()}
                for name, (via, (run, value)) in cases.items()
            ],
        }
    )
)
