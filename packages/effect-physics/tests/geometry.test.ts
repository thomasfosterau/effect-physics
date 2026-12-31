import { assert, describe, it } from "@effect/vitest";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Box3 from "../src/Box3.ts";
import * as Color from "../src/Color.ts";
import * as DataUtils from "../src/DataUtils.ts";
import * as Frustum from "../src/Frustum.ts";
import * as Matrix4 from "../src/Matrix4.ts";
import * as Quaternion from "../src/Quaternion.ts";
import * as Ray from "../src/Ray.ts";
import * as Sphere from "../src/Sphere.ts";
import * as Vector3 from "../src/Vector3.ts";
import * as Vector3Columns from "../src/Vector3Columns.ts";

const assertClose = (actual: ArrayLike<number>, expected: ArrayLike<number>, epsilon = 1e-9) => {
  for (let index = 0; index < expected.length; index++)
    assert.isTrue(
      Math.abs(actual[index] - expected[index]) <= epsilon,
      `[${Array.from(actual).join(", ")}] ≉ [${Array.from(expected).join(", ")}]`,
    );
};

describe("out arguments", () => {
  it("may alias an input", () => {
    const vector3 = Vector3.make(1, 0, 0);
    assert.deepStrictEqual(Array.from(Vector3.cross(vector3, vector3, [0, 1, 0])), [0, 0, 1]);
    const setFromAxisAngleResult = Quaternion.setFromAxisAngle(
      Quaternion.make(),
      [0, 0, 1],
      Math.PI / 2,
    );
    const rotationZ = Matrix4.makeRotationZ(Matrix4.make(), 0.3);
    assertClose(
      Matrix4.multiply(rotationZ, rotationZ, rotationZ),
      Matrix4.makeRotationZ(Matrix4.make(), 0.6),
    );
    assertClose(
      Quaternion.multiply(setFromAxisAngleResult, setFromAxisAngleResult, setFromAxisAngleResult),
      [0, 0, 1, 0],
    );
  });

  it("work on f32 storage and views into a larger buffer", () => {
    const buffer = new Float32Array(9);
    const middle = buffer.subarray(3, 6);
    Vector3.add(middle, [1, 2, 3], [0.5, 0.5, 0.5]);
    assert.deepStrictEqual(Array.from(buffer), [0, 0, 0, 1.5, 2.5, 3.5, 0, 0, 0]);
  });
});

describe("Quaternion", () => {
  it("setFromUnitVectors turns a vector onto its opposite", () => {
    const setFromUnitVectorsResult = Quaternion.setFromUnitVectors(
      Quaternion.make(),
      [1, 0, 0],
      [-1, 0, 0],
    );
    assertClose(
      Vector3.applyQuaternion(Vector3.make(), [1, 0, 0], setFromUnitVectorsResult),
      [-1, 0, 0],
    );
  });

  it("integrate turns at the angular velocity", () => {
    const quaternion = Quaternion.make();
    for (let index = 0; index < 100; index++)
      Quaternion.integrate(quaternion, quaternion, [0, Math.PI, 0], 0.01);
    assertClose(Vector3.applyQuaternion(Vector3.make(), [1, 0, 0], quaternion), [-1, 0, 0], 1e-9);
  });

  it("normalize of zero is the identity", () => {
    assert.deepStrictEqual(
      Array.from(Quaternion.normalize(Quaternion.make(0, 0, 0, 0), [0, 0, 0, 0])),
      [0, 0, 0, 1],
    );
  });
});

describe("Matrix4", () => {
  it("invert of a singular matrix is zero", () => {
    const scale = Matrix4.makeScale(Matrix4.make(), 1, 0, 1);
    assert.isTrue(
      Array.from(Matrix4.invert(Matrix4.make(), scale)).every((xCoord) => xCoord === 0),
    );
  });

  it("decompose puts a mirror on the x scale", () => {
    const scale = Matrix4.makeScale(Matrix4.make(), 2, -3, 4);
    const vector3 = Vector3.make();
    Matrix4.decompose(scale, Vector3.make(), Quaternion.make(), vector3);
    assertClose(vector3, [-2, 3, 4]);
  });
});

describe("bounds", () => {
  it("an empty box holds nothing and grows to its first point", () => {
    const box = Box3.make();
    assert.isTrue(Box3.isEmpty(box));
    assertClose(Box3.getSize(Vector3.make(), box), [0, 0, 0]);
    Box3.expandByPoint(box, box, [1, 2, 3]);
    assert.deepStrictEqual(Array.from(box), [1, 2, 3, 1, 2, 3]);
  });

  it("intersect of disjoint boxes is empty", () => {
    const firstSetResult = Box3.set(Box3.make(), [0, 0, 0], [1, 1, 1]);
    const secondSetResult = Box3.set(Box3.make(), [2, 2, 2], [3, 3, 3]);
    assert.isTrue(Box3.isEmpty(Box3.intersect(Box3.make(), firstSetResult, secondSetResult)));
  });

  it("setFromColumns agrees with setFromArray", () => {
    const points = [1, -2, 3, -4, 5, -6, 7, 8, 9];
    const columns = Vector3Columns.fromInterleaved(Vector3Columns.make(3), points);
    assert.deepStrictEqual(
      Array.from(Box3.setFromColumns(Box3.make(), columns)),
      Array.from(Box3.setFromArray(Box3.make(), points)),
    );
  });

  it("Sphere union holds both spheres", () => {
    const firstSetResult = Sphere.set(Sphere.make(), [0, 0, 0], 1);
    const secondSetResult = Sphere.set(Sphere.make(), [4, 0, 0], 1);
    const unionResult = Sphere.union(Sphere.make(), firstSetResult, secondSetResult);
    assertClose(unionResult, [2, 0, 0, 3]);
    assert.isTrue(
      Sphere.equals(Sphere.union(Sphere.make(), Sphere.make(), firstSetResult), firstSetResult),
    );
  });

  it("Sphere setFromPoints of nothing is empty", () => {
    assert.isTrue(Sphere.isEmpty(Sphere.setFromPoints(Sphere.make(), [])));
  });
});

describe("Ray", () => {
  it("distanceToPlane is None for a plane behind or parallel", () => {
    const ray = Ray.make(); // origin, looking down −z
    assert.deepStrictEqual(Ray.distanceToPlane(ray, [0, 0, 1, 5]), Option.some(5));
    assert.isTrue(Option.isNone(Ray.distanceToPlane(ray, [0, 0, 1, -5])));
    assert.isTrue(Option.isNone(Ray.distanceToPlane(ray, [1, 0, 0, -5])));
  });

  it("intersectPlane leaves out untouched on a miss", () => {
    const out = Vector3.make(7, 7, 7);
    assert.isFalse(Ray.intersectPlane(out, Ray.make(), [0, 0, 1, -5]));
    assert.deepStrictEqual(Array.from(out), [7, 7, 7]);
  });
});

describe("Frustum", () => {
  const projection = Matrix4.makePerspectiveFov(Matrix4.make(), Math.PI / 2, 1, 0.1, 100);
  const frustum = Frustum.setFromProjectionMatrix(Frustum.make(), projection);

  it("contains points in front of the camera and not behind it", () => {
    assert.isTrue(Frustum.containsPoint(frustum, [0, 0, -10]));
    assert.isFalse(Frustum.containsPoint(frustum, [0, 0, 10]));
    assert.isFalse(Frustum.containsPoint(frustum, [0, 0, -200]));
    assert.isFalse(Frustum.containsPoint(frustum, [0, 0, -0.05]));
  });

  it("culls spheres and boxes wholly outside", () => {
    assert.isTrue(Frustum.intersectsSphere(frustum, [20, 0, -10, 11]));
    assert.isFalse(Frustum.intersectsSphere(frustum, [20, 0, -10, 5]));
    assert.isFalse(Frustum.intersectsBox(frustum, [-1, -1, 1, 1, 1, 2]));
  });
});

describe("Color", () => {
  it("hex round-trips through linear storage", () => {
    const setHexResult = Color.setHex(Color.make(), 0xff8800);
    assert.strictEqual(Color.getHexString(setHexResult), "ff8800");
    assert.isBelow(setHexResult[1], 0.53 * 0.53);
  });

  it("setStyle reads CSS and rejects what it doesn't know", () => {
    const color = Color.make();
    assert.isTrue(Color.setStyle(color, "rgb(255, 0, 0)"));
    assert.strictEqual(Color.getHex(color), 0xff0000);
    assert.isTrue(Color.setStyle(color, "#0f0"));
    assert.strictEqual(Color.getHex(color), 0x00ff00);
    assert.isTrue(Color.setStyle(color, "SkyBlue"));
    assert.strictEqual(Color.getHex(color), 0x87ceeb);
    assert.isFalse(Color.setStyle(color, "chartreuse-ish"));
    assert.strictEqual(Color.getHex(color), 0x87ceeb);
  });

  it("HSL round-trips", () => {
    const setHSLResult = Color.setHSL(Color.make(), 0.6, 0.5, 0.4);
    assertClose(Color.getHSL([0, 0, 0], setHSLResult), [0.6, 0.5, 0.4]);
  });
});

describe("Vector3Columns", () => {
  it("agrees with Vector3 row by row", () => {
    const count = 5;
    const firstVector3Columns = Vector3Columns.make(count),
      secondVector3Columns = Vector3Columns.make(count);
    for (let index = 0; index < count; index++) {
      Vector3Columns.put(firstVector3Columns, index, [index, index * 2 - 3, 1 - index]);
      Vector3Columns.put(secondVector3Columns, index, [2 - index, index * index, 0.5]);
    }
    const setFromAxisAngleResult = Quaternion.setFromAxisAngle(Quaternion.make(), [0, 1, 0], 0.7);
    const crossed = Vector3Columns.cross(
      Vector3Columns.make(count),
      firstVector3Columns,
      secondVector3Columns,
    );
    const rotated = Vector3Columns.applyQuaternion(
      Vector3Columns.make(count),
      firstVector3Columns,
      setFromAxisAngleResult,
    );
    const lengths = Vector3Columns.length(new Float64Array(count), firstVector3Columns);
    const row = Vector3.make(),
      va = Vector3.make(),
      vb = Vector3.make();
    for (let index = 0; index < count; index++) {
      Vector3Columns.get(va, firstVector3Columns, index);
      Vector3Columns.get(vb, secondVector3Columns, index);
      assertClose(Vector3Columns.get(row, crossed, index), Vector3.cross(Vector3.make(), va, vb));
      assertClose(
        Vector3Columns.get(row, rotated, index),
        Vector3.applyQuaternion(Vector3.make(), va, setFromAxisAngleResult),
      );
      assertClose([lengths[index]], [Vector3.length(va)]);
    }
  });
});

describe("records", () => {
  it("round-trip and reject non-finite components", () => {
    const vector3 = Vector3.make(1, 2, 3);
    const record = Vector3.toRecord(vector3);
    assert.deepStrictEqual(Schema.decodeSync(Vector3.Record)(record), { x: 1, y: 2, z: 3 });
    assert.isTrue(Vector3.equals(Vector3.fromRecord(Vector3.make(), record), vector3));
    assert.throws(() => Schema.decodeSync(Vector3.Record)({ x: NaN, y: 0, z: 0 }));
    assert.deepStrictEqual(
      Schema.decodeSync(Box3.Record)(Box3.toRecord(Box3.make())).min.x,
      Infinity,
    );
  });
});

describe("DataUtils", () => {
  it("half floats round-trip exactly representable values", () => {
    for (const xCoord of [0, 1, -2, 0.5, 65504, 2 ** -14])
      assert.strictEqual(DataUtils.fromHalfFloat(DataUtils.toHalfFloat(xCoord)), xCoord);
  });
});
