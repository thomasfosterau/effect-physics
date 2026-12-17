// Every function here should agree with three.js's method of the same name.
import { assert, describe, it } from "@effect/vitest";
import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";
import * as THREE from "three";
import * as Box3 from "../src/Box3.ts";
import * as Euler from "../src/Euler.ts";
import * as Matrix3 from "../src/Matrix3.ts";
import * as Matrix4 from "../src/Matrix4.ts";
import * as Plane from "../src/Plane.ts";
import * as Quaternion from "../src/Quaternion.ts";
import * as Ray from "../src/Ray.ts";
import * as Sphere from "../src/Sphere.ts";
import * as Vector3 from "../src/Vector3.ts";

const Coordinate = Schema.Finite.check(Schema.isBetween({ minimum: -10, maximum: 10 }));
const Angle = Schema.Finite.check(Schema.isBetween({ minimum: -Math.PI, maximum: Math.PI }));
const Positive = Schema.Finite.check(Schema.isBetween({ minimum: 0.1, maximum: 5 }));
const Vec = Schema.Tuple([Coordinate, Coordinate, Coordinate]);
const Angles = Schema.Tuple([Angle, Angle, Angle]);
const Scale = Schema.Tuple([Positive, Positive, Positive]);
// Inputs snapped to 1/1024 keep subnormal and near-cancelling values out, so
// a difference is a real disagreement and not rounding order.
const snapNumber = (x: number) => Math.round(x * 1024) / 1024;
function snap(x: number): number;
function snap(x: ReadonlyArray<number>): Array<number>;
function snap(x: number | ReadonlyArray<number>): number | Array<number> {
  return Predicate.isNumber(x) ? snapNumber(x) : x.map(snapNumber);
}

const orders = ["XYZ", "YXZ", "ZXY", "ZYX", "YZX", "XZY"] as const;

const assertClose = (actual: ArrayLike<number>, expected: ArrayLike<number>, epsilon = 1e-9) => {
  assert.strictEqual(actual.length, expected.length);
  for (let i = 0; i < actual.length; i++)
    assert.isTrue(
      Math.abs(actual[i] - expected[i]) <= epsilon * Math.max(1, Math.abs(expected[i])),
      `[${Array.from(actual).join(", ")}] ≉ [${Array.from(expected).join(", ")}] at ${i}`,
    );
};

const v3 = (v: ArrayLike<number>) => new THREE.Vector3(v[0], v[1], v[2]);
const quat = (angles: ReadonlyArray<number>) =>
  Quaternion.normalize(Quaternion.make(), Quaternion.setFromEuler(Quaternion.make(), angles));
const tquat = (q: ArrayLike<number>) => new THREE.Quaternion(q[0], q[1], q[2], q[3]);
const transform = (p: ReadonlyArray<number>, r: ReadonlyArray<number>, s: ReadonlyArray<number>) =>
  Matrix4.compose(Matrix4.make(), p, quat(r), s);
const tmatrix = (m: ArrayLike<number>) => new THREE.Matrix4().fromArray(Array.from(m));

describe("parity with three.js", () => {
  it.prop("Vector3 arithmetic", [Vec, Vec, Coordinate], ([a_, b_, s_]) => {
    const a = snap(a_);
    const b = snap(b_);
    const s = snap(s_);
    const out = Vector3.make();
    assertClose(Vector3.cross(out, a, b), v3(a).cross(v3(b)).toArray());
    assertClose(Vector3.addScaledVector(out, a, b, s), v3(a).addScaledVector(v3(b), s).toArray());
    assertClose(Vector3.lerp(out, a, b, 0.3), v3(a).lerp(v3(b), 0.3).toArray());
    assertClose(Vector3.projectOnVector(out, a, b), v3(a).projectOnVector(v3(b)).toArray());
    assertClose(Vector3.clampLength(out, a, 1, 2), v3(a).clampLength(1, 2).toArray());
    assertClose([Vector3.angleTo(a, b)], [v3(a).angleTo(v3(b))]);
    const n = Vector3.normalize(Vector3.make(), b);
    assertClose(Vector3.reflect(out, a, n), v3(a).reflect(v3(n)).toArray());
  });

  it.prop(
    "Vector3 through rotations and matrices",
    [Vec, Vec, Angles, Scale],
    ([a_, p_, r_, s_]) => {
      const a = snap(a_);
      const p = snap(p_);
      const r = snap(r_);
      const s = snap(s_);
      const out = Vector3.make();
      const q = quat(r);
      const m = transform(p, r, s);
      assertClose(Vector3.applyQuaternion(out, a, q), v3(a).applyQuaternion(tquat(q)).toArray());
      assertClose(Vector3.applyMatrix4(out, a, m), v3(a).applyMatrix4(tmatrix(m)).toArray());
      assertClose(
        Vector3.transformDirection(out, a, m),
        v3(a).transformDirection(tmatrix(m)).toArray(),
      );
      assertClose(
        Vector3.setFromMatrixScale(out, m),
        new THREE.Vector3().setFromMatrixScale(tmatrix(m)).toArray(),
      );
    },
  );

  it.prop("Euler, Quaternion and Matrix4 in every order", [Angles], ([angles_]) => {
    const angles = snap(angles_);
    for (const order of orders) {
      const e = new THREE.Euler(angles[0], angles[1], angles[2], order);
      const q = Quaternion.setFromEuler(Quaternion.make(), angles, order);
      assertClose(q, new THREE.Quaternion().setFromEuler(e).toArray());
      const m = Matrix4.makeRotationFromEuler(Matrix4.make(), angles, order);
      assertClose(m, new THREE.Matrix4().makeRotationFromEuler(e).elements);
      assertClose(
        Quaternion.setFromRotationMatrix(Quaternion.make(), m),
        new THREE.Quaternion().setFromRotationMatrix(tmatrix(m)).toArray(),
      );
      const back = Euler.setFromRotationMatrix(Euler.make(), m, order);
      const tback = new THREE.Euler().setFromRotationMatrix(tmatrix(m), order);
      assertClose(back, [tback.x, tback.y, tback.z]);
    }
  });

  it.prop("Quaternion slerp and products", [Angles, Angles], ([r1_, r2_]) => {
    const r1 = snap(r1_);
    const r2 = snap(r2_);
    const a = quat(r1),
      b = quat(r2);
    const out = Quaternion.make();
    assertClose(Quaternion.multiply(out, a, b), tquat(a).multiply(tquat(b)).toArray());
    assertClose(Quaternion.slerp(out, a, b, 0.4), tquat(a).slerp(tquat(b), 0.4).toArray(), 1e-7);
    assertClose([Quaternion.angleTo(a, b)], [tquat(a).angleTo(tquat(b))], 1e-7);
  });

  it.prop("Matrix4 compose, decompose, invert", [Vec, Angles, Scale], ([p_, r_, s_]) => {
    const p = snap(p_);
    const r = snap(r_);
    const s = snap(s_);
    const m = transform(p, r, s);
    const tm = new THREE.Matrix4().compose(v3(p), tquat(quat(r)), v3(s));
    assertClose(m, tm.elements);
    assertClose(Matrix4.invert(Matrix4.make(), m), tm.clone().invert().elements, 1e-8);
    assertClose([Matrix4.determinant(m)], [tm.determinant()]);
    const position = Vector3.make(),
      rotation = Quaternion.make(),
      scale = Vector3.make();
    Matrix4.decompose(m, position, rotation, scale);
    const tp = new THREE.Vector3(),
      tq = new THREE.Quaternion(),
      ts = new THREE.Vector3();
    tm.decompose(tp, tq, ts);
    assertClose(position, tp.toArray());
    assertClose(rotation, tq.toArray(), 1e-8);
    assertClose(scale, ts.toArray());
    assertClose(
      Matrix3.getNormalMatrix(Matrix3.make(), m),
      new THREE.Matrix3().getNormalMatrix(tm).elements,
      1e-8,
    );
  });

  it.prop("Matrix4 lookAt", [Vec, Vec], ([eye_, target_]) => {
    const eye = snap(eye_);
    const target = snap(target_);
    if (Vector3.distanceTo(eye, target) < 0.1) return;
    const up = [0, 1, 0];
    assertClose(
      Matrix4.lookAt(Matrix4.make(), eye, target, up),
      new THREE.Matrix4().lookAt(v3(eye), v3(target), v3(up)).elements,
    );
  });

  it("Matrix4 projections, WebGPU and WebGL depth", () => {
    for (const cs of [Matrix4.WebGPUCoordinateSystem, Matrix4.WebGLCoordinateSystem] as const) {
      assertClose(
        Matrix4.makePerspective(Matrix4.make(), -1, 2, 1.5, -0.5, 0.1, 100, cs),
        new THREE.Matrix4().makePerspective(-1, 2, 1.5, -0.5, 0.1, 100, cs).elements,
      );
      assertClose(
        Matrix4.makeOrthographic(Matrix4.make(), -1, 2, 1.5, -0.5, 0.1, 100, cs),
        new THREE.Matrix4().makeOrthographic(-1, 2, 1.5, -0.5, 0.1, 100, cs).elements,
      );
    }
  });

  it.prop(
    "Box3 through an affine matrix",
    [Vec, Scale, Vec, Angles, Scale],
    ([c_, size_, p_, r_, s_]) => {
      const c = snap(c_);
      const size = snap(size_);
      const p = snap(p_);
      const r = snap(r_);
      const s = snap(s_);
      const box = Box3.setFromCenterAndSize(Box3.make(), c, size);
      const m = transform(p, r, s);
      const tbox = new THREE.Box3().setFromCenterAndSize(v3(c), v3(size)).applyMatrix4(tmatrix(m));
      assertClose(Box3.applyMatrix4(Box3.make(), box, m), [
        ...tbox.min.toArray(),
        ...tbox.max.toArray(),
      ]);
    },
  );

  it.prop(
    "Plane through an affine matrix",
    [Vec, Vec, Vec, Angles, Scale],
    ([n_, point_, p_, r_, s_]) => {
      const n = snap(n_);
      const point = snap(point_);
      const p = snap(p_);
      const r = snap(r_);
      const s = snap(s_);
      const normal = Vector3.normalize(Vector3.make(), n);
      const plane = Plane.setFromNormalAndCoplanarPoint(Plane.make(), normal, point);
      const m = transform(p, r, s);
      const tplane = new THREE.Plane()
        .setFromNormalAndCoplanarPoint(v3(normal), v3(point))
        .applyMatrix4(tmatrix(m));
      assertClose(
        Plane.applyMatrix4(Plane.make(), plane, m),
        [...tplane.normal.toArray(), tplane.constant],
        1e-7,
      );
    },
  );

  it.prop("Ray intersections", [Vec, Vec, Vec, Positive], ([o_, d_, c_, radius_]) => {
    const o = snap(o_);
    const d = snap(d_);
    const c = snap(c_);
    const radius = snap(radius_);
    // Rays start well outside the shapes.
    if (Vector3.distanceTo(o, c) < 2 * radius + 0.5) return;
    const direction = Vector3.normalize(Vector3.make(), Vector3.sub(Vector3.make(), c, o));
    // Aim near, not at, the centre, so some rays miss.
    Vector3.normalize(direction, Vector3.addScaledVector(direction, direction, d, 0.05));
    const ray = Ray.set(Ray.make(), o, direction);
    const tray = new THREE.Ray(v3(o), v3(direction));
    const hit = Vector3.make();

    const sphere = Sphere.set(Sphere.make(), c, radius);
    const tsphereHit = tray.intersectSphere(new THREE.Sphere(v3(c), radius), new THREE.Vector3());
    assert.strictEqual(Ray.intersectSphere(hit, ray, sphere), tsphereHit !== null);
    if (tsphereHit) assertClose(hit, tsphereHit.toArray(), 1e-7);

    const box = Box3.setFromCenterAndSize(Box3.make(), c, [radius, radius, radius]);
    const tboxHit = tray.intersectBox(
      new THREE.Box3().setFromCenterAndSize(v3(c), new THREE.Vector3(radius, radius, radius)),
      new THREE.Vector3(),
    );
    assert.strictEqual(Ray.intersectBox(hit, ray, box), tboxHit !== null);
    if (tboxHit) assertClose(hit, tboxHit.toArray(), 1e-7);

    const a = [c[0] + radius, c[1], c[2]],
      b = [c[0], c[1] + radius, c[2]],
      t = [c[0], c[1], c[2] + radius];
    for (const cull of [false, true]) {
      const ttri = tray.intersectTriangle(v3(a), v3(b), v3(t), cull, new THREE.Vector3());
      assert.strictEqual(Ray.intersectTriangle(hit, ray, a, b, t, cull), ttri !== null);
      if (ttri) assertClose(hit, ttri.toArray(), 1e-7);
    }
  });
});
