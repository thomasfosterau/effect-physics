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
const snapNumber = (xCoord: number) => Math.round(xCoord * 1024) / 1024;
function snap(x: number): number;
function snap(x: ReadonlyArray<number>): Array<number>;
function snap(xCoord: number | ReadonlyArray<number>): number | Array<number> {
  return Predicate.isNumber(xCoord) ? snapNumber(xCoord) : xCoord.map(snapNumber);
}

const orders = ["XYZ", "YXZ", "ZXY", "ZYX", "YZX", "XZY"] as const;

const assertClose = (actual: ArrayLike<number>, expected: ArrayLike<number>, epsilon = 1e-9) => {
  assert.strictEqual(actual.length, expected.length);
  for (let index = 0; index < actual.length; index++)
    assert.isTrue(
      Math.abs(actual[index] - expected[index]) <= epsilon * Math.max(1, Math.abs(expected[index])),
      `[${Array.from(actual).join(", ")}] ≉ [${Array.from(expected).join(", ")}] at ${index}`,
    );
};

const v3 = (vector: ArrayLike<number>) => new THREE.Vector3(vector[0], vector[1], vector[2]);
const quat = (angles: ReadonlyArray<number>) =>
  Quaternion.normalize(Quaternion.make(), Quaternion.setFromEuler(Quaternion.make(), angles));
const tquat = (quaternion: ArrayLike<number>) =>
  new THREE.Quaternion(quaternion[0], quaternion[1], quaternion[2], quaternion[3]);
const transform = (
  point: ReadonlyArray<number>,
  radius: ReadonlyArray<number>,
  scale: ReadonlyArray<number>,
) => Matrix4.compose(Matrix4.make(), point, quat(radius), scale);
const tmatrix = (matrix: ArrayLike<number>) => new THREE.Matrix4().fromArray(Array.from(matrix));

describe("parity with three.js", () => {
  it.prop("Vector3 arithmetic", [Vec, Vec, Coordinate], ([a_, b_, s_]) => {
    const firstSnapValue = snap(a_);
    const secondSnapValue = snap(b_);
    const thirdSnapValue = snap(s_);
    const out = Vector3.make();
    assertClose(
      Vector3.cross(out, firstSnapValue, secondSnapValue),
      v3(firstSnapValue).cross(v3(secondSnapValue)).toArray(),
    );
    assertClose(
      Vector3.addScaledVector(out, firstSnapValue, secondSnapValue, thirdSnapValue),
      v3(firstSnapValue).addScaledVector(v3(secondSnapValue), thirdSnapValue).toArray(),
    );
    assertClose(
      Vector3.lerp(out, firstSnapValue, secondSnapValue, 0.3),
      v3(firstSnapValue).lerp(v3(secondSnapValue), 0.3).toArray(),
    );
    assertClose(
      Vector3.projectOnVector(out, firstSnapValue, secondSnapValue),
      v3(firstSnapValue).projectOnVector(v3(secondSnapValue)).toArray(),
    );
    assertClose(
      Vector3.clampLength(out, firstSnapValue, 1, 2),
      v3(firstSnapValue).clampLength(1, 2).toArray(),
    );
    assertClose(
      [Vector3.angleTo(firstSnapValue, secondSnapValue)],
      [v3(firstSnapValue).angleTo(v3(secondSnapValue))],
    );
    const normalizeResult = Vector3.normalize(Vector3.make(), secondSnapValue);
    assertClose(
      Vector3.reflect(out, firstSnapValue, normalizeResult),
      v3(firstSnapValue).reflect(v3(normalizeResult)).toArray(),
    );
  });

  it.prop(
    "Vector3 through rotations and matrices",
    [Vec, Vec, Angles, Scale],
    ([a_, p_, r_, s_]) => {
      const firstSnapValue = snap(a_);
      const secondSnapValue = snap(p_);
      const thirdSnapValue = snap(r_);
      const fourthSnapValue = snap(s_);
      const out = Vector3.make();
      const quatResult = quat(thirdSnapValue);
      const transformResult = transform(secondSnapValue, thirdSnapValue, fourthSnapValue);
      assertClose(
        Vector3.applyQuaternion(out, firstSnapValue, quatResult),
        v3(firstSnapValue).applyQuaternion(tquat(quatResult)).toArray(),
      );
      assertClose(
        Vector3.applyMatrix4(out, firstSnapValue, transformResult),
        v3(firstSnapValue).applyMatrix4(tmatrix(transformResult)).toArray(),
      );
      assertClose(
        Vector3.transformDirection(out, firstSnapValue, transformResult),
        v3(firstSnapValue).transformDirection(tmatrix(transformResult)).toArray(),
      );
      assertClose(
        Vector3.setFromMatrixScale(out, transformResult),
        new THREE.Vector3().setFromMatrixScale(tmatrix(transformResult)).toArray(),
      );
    },
  );

  it.prop("Euler, Quaternion and Matrix4 in every order", [Angles], ([angles_]) => {
    const angles = snap(angles_);
    for (const order of orders) {
      const euler = new THREE.Euler(angles[0], angles[1], angles[2], order);
      const setFromEulerResult = Quaternion.setFromEuler(Quaternion.make(), angles, order);
      assertClose(setFromEulerResult, new THREE.Quaternion().setFromEuler(euler).toArray());
      const rotationFromEuler = Matrix4.makeRotationFromEuler(Matrix4.make(), angles, order);
      assertClose(rotationFromEuler, new THREE.Matrix4().makeRotationFromEuler(euler).elements);
      assertClose(
        Quaternion.setFromRotationMatrix(Quaternion.make(), rotationFromEuler),
        new THREE.Quaternion().setFromRotationMatrix(tmatrix(rotationFromEuler)).toArray(),
      );
      const back = Euler.setFromRotationMatrix(Euler.make(), rotationFromEuler, order);
      const tback = new THREE.Euler().setFromRotationMatrix(tmatrix(rotationFromEuler), order);
      assertClose(back, [tback.x, tback.y, tback.z]);
    }
  });

  it.prop("Quaternion slerp and products", [Angles, Angles], ([r1_, r2_]) => {
    const r1 = snap(r1_);
    const r2 = snap(r2_);
    const firstQuatResult = quat(r1),
      secondQuatResult = quat(r2);
    const out = Quaternion.make();
    assertClose(
      Quaternion.multiply(out, firstQuatResult, secondQuatResult),
      tquat(firstQuatResult).multiply(tquat(secondQuatResult)).toArray(),
    );
    assertClose(
      Quaternion.slerp(out, firstQuatResult, secondQuatResult, 0.4),
      tquat(firstQuatResult).slerp(tquat(secondQuatResult), 0.4).toArray(),
      1e-7,
    );
    assertClose(
      [Quaternion.angleTo(firstQuatResult, secondQuatResult)],
      [tquat(firstQuatResult).angleTo(tquat(secondQuatResult))],
      1e-7,
    );
  });

  it.prop("Matrix4 compose, decompose, invert", [Vec, Angles, Scale], ([p_, r_, s_]) => {
    const firstSnapValue = snap(p_);
    const secondSnapValue = snap(r_);
    const thirdSnapValue = snap(s_);
    const transformResult = transform(firstSnapValue, secondSnapValue, thirdSnapValue);
    const tm = new THREE.Matrix4().compose(
      v3(firstSnapValue),
      tquat(quat(secondSnapValue)),
      v3(thirdSnapValue),
    );
    assertClose(transformResult, tm.elements);
    assertClose(
      Matrix4.invert(Matrix4.make(), transformResult),
      tm.clone().invert().elements,
      1e-8,
    );
    assertClose([Matrix4.determinant(transformResult)], [tm.determinant()]);
    const position = Vector3.make(),
      rotation = Quaternion.make(),
      scale = Vector3.make();
    Matrix4.decompose(transformResult, position, rotation, scale);
    const tp = new THREE.Vector3(),
      tq = new THREE.Quaternion(),
      ts = new THREE.Vector3();
    tm.decompose(tp, tq, ts);
    assertClose(position, tp.toArray());
    assertClose(rotation, tq.toArray(), 1e-8);
    assertClose(scale, ts.toArray());
    assertClose(
      Matrix3.getNormalMatrix(Matrix3.make(), transformResult),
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
      const firstSnapValue = snap(c_);
      const size = snap(size_);
      const secondSnapValue = snap(p_);
      const thirdSnapValue = snap(r_);
      const fourthSnapValue = snap(s_);
      const box = Box3.setFromCenterAndSize(Box3.make(), firstSnapValue, size);
      const transformResult = transform(secondSnapValue, thirdSnapValue, fourthSnapValue);
      const tbox = new THREE.Box3()
        .setFromCenterAndSize(v3(firstSnapValue), v3(size))
        .applyMatrix4(tmatrix(transformResult));
      assertClose(Box3.applyMatrix4(Box3.make(), box, transformResult), [
        ...tbox.min.toArray(),
        ...tbox.max.toArray(),
      ]);
    },
  );

  it.prop(
    "Plane through an affine matrix",
    [Vec, Vec, Vec, Angles, Scale],
    ([n_, point_, p_, r_, s_]) => {
      const count = snap(n_);
      const point = snap(point_);
      const firstSnapValue = snap(p_);
      const secondSnapValue = snap(r_);
      const thirdSnapValue = snap(s_);
      const normal = Vector3.normalize(Vector3.make(), count);
      const plane = Plane.setFromNormalAndCoplanarPoint(Plane.make(), normal, point);
      const transformResult = transform(firstSnapValue, secondSnapValue, thirdSnapValue);
      const tplane = new THREE.Plane()
        .setFromNormalAndCoplanarPoint(v3(normal), v3(point))
        .applyMatrix4(tmatrix(transformResult));
      assertClose(
        Plane.applyMatrix4(Plane.make(), plane, transformResult),
        [...tplane.normal.toArray(), tplane.constant],
        1e-7,
      );
    },
  );

  it.prop("Ray intersections", [Vec, Vec, Vec, Positive], ([o_, d_, c_, radius_]) => {
    const firstSnapValue = snap(o_);
    const secondSnapValue = snap(d_);
    const thirdSnapValue = snap(c_);
    const radius = snap(radius_);
    // Rays start well outside the shapes.
    if (Vector3.distanceTo(firstSnapValue, thirdSnapValue) < 2 * radius + 0.5) return;
    const direction = Vector3.normalize(
      Vector3.make(),
      Vector3.sub(Vector3.make(), thirdSnapValue, firstSnapValue),
    );
    // Aim near, not at, the centre, so some rays miss.
    Vector3.normalize(
      direction,
      Vector3.addScaledVector(direction, direction, secondSnapValue, 0.05),
    );
    const ray = Ray.set(Ray.make(), firstSnapValue, direction);
    const tray = new THREE.Ray(v3(firstSnapValue), v3(direction));
    const hit = Vector3.make();

    const sphere = Sphere.set(Sphere.make(), thirdSnapValue, radius);
    const tsphereHit = tray.intersectSphere(
      new THREE.Sphere(v3(thirdSnapValue), radius),
      new THREE.Vector3(),
    );
    assert.strictEqual(Ray.intersectSphere(hit, ray, sphere), tsphereHit !== null);
    if (tsphereHit) assertClose(hit, tsphereHit.toArray(), 1e-7);

    const box = Box3.setFromCenterAndSize(Box3.make(), thirdSnapValue, [radius, radius, radius]);
    const tboxHit = tray.intersectBox(
      new THREE.Box3().setFromCenterAndSize(
        v3(thirdSnapValue),
        new THREE.Vector3(radius, radius, radius),
      ),
      new THREE.Vector3(),
    );
    assert.strictEqual(Ray.intersectBox(hit, ray, box), tboxHit !== null);
    if (tboxHit) assertClose(hit, tboxHit.toArray(), 1e-7);

    const first = [thirdSnapValue[0] + radius, thirdSnapValue[1], thirdSnapValue[2]],
      second = [thirdSnapValue[0], thirdSnapValue[1] + radius, thirdSnapValue[2]],
      time = [thirdSnapValue[0], thirdSnapValue[1], thirdSnapValue[2] + radius];
    for (const cull of [false, true]) {
      const ttri = tray.intersectTriangle(
        v3(first),
        v3(second),
        v3(time),
        cull,
        new THREE.Vector3(),
      );
      assert.strictEqual(Ray.intersectTriangle(hit, ray, first, second, time, cull), ttri !== null);
      if (ttri) assertClose(hit, ttri.toArray(), 1e-7);
    }
  });
});
