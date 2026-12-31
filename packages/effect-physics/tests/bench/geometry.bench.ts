import { it } from "@effect/vitest";
import * as Matrix4 from "../../src/Matrix4.ts";
import * as Quaternion from "../../src/Quaternion.ts";
import * as Ray from "../../src/Ray.ts";
import * as Vector3Columns from "../../src/Vector3Columns.ts";
import { hash, hashes } from "./inputs.ts";

// 1,000 transforms: a position, a unit quaternion and a scale each, as
// separate small arrays the way an object graph holds them.
const count = 1000;
const vector = (offset: number, scale: number, shift: number) =>
  Float64Array.of(
    scale * hash(offset) + shift,
    scale * hash(offset + 1) + shift,
    scale * hash(offset + 2) + shift,
  );
const positions = Array.from({ length: count }, (_, index) => vector(10 * index + 1, 10, 0));
const scales = Array.from({ length: count }, (_, index) => vector(10 * index + 4, 1, 1.5));
const rotations = Array.from({ length: count }, (_, index) => {
  const quaternion = Float64Array.of(
    hash(10 * index + 7),
    hash(10 * index + 8),
    hash(10 * index + 9),
    hash(10 * index + 10),
  );
  return Quaternion.normalize(quaternion, quaternion);
});
const matrices = Array.from({ length: count }, (_, index) =>
  Matrix4.compose(Matrix4.make(), positions[index], rotations[index], scales[index]),
);
const outs = Array.from({ length: count }, () => Matrix4.make());
const position = new Float64Array(3);
const rotation = new Float64Array(4);
const scale = new Float64Array(3);

// 100,000 points as columns.
const points = 100_000;
const columns = Vector3Columns.fromInterleaved(Vector3Columns.make(points), hashes(3 * points));
const moved = Vector3Columns.make(points);

// 10,000 rays from near the origin against 1,000 boxes 0.6 across, round robin.
const rays = Array.from({ length: 10_000 }, (_, index) => {
  const ray = Float64Array.from(hashes(6, 6 * index + 100_000));
  const quotient = 1 / Math.hypot(ray[3], ray[4], ray[5]);
  ray[3] *= quotient;
  ray[4] *= quotient;
  ray[5] *= quotient;
  return ray;
});
const boxes = Array.from({ length: count }, (_, index) => {
  const min = vector(3 * index + 200_000, 4, -0.3);
  return Float64Array.of(min[0], min[1], min[2], min[0] + 0.6, min[1] + 0.6, min[2] + 0.6);
});
const hit = new Float64Array(3);
let sink = 0;

it("Geometry", async ({ bench }) => {
  await bench.compare(
    bench("Matrix4.compose ×1000", () => {
      for (let index = 0; index < count; index++)
        Matrix4.compose(outs[index], positions[index], rotations[index], scales[index]);
      sink += outs[0][0];
    }),
    bench("Matrix4.multiply ×1000", () => {
      for (let index = 0; index < count; index++)
        Matrix4.multiply(outs[index], matrices[index], matrices[count - 1 - index]);
      sink += outs[0][0];
    }),
    bench("Matrix4.invert ×1000", () => {
      for (let index = 0; index < count; index++) Matrix4.invert(outs[index], matrices[index]);
      sink += outs[0][0];
    }),
    bench("Matrix4.decompose ×1000", () => {
      for (let index = 0; index < count; index++) {
        Matrix4.decompose(matrices[index], position, rotation, scale);
        sink += rotation[3];
      }
    }),
    bench("Quaternion.slerp ×1000", () => {
      for (let index = 0; index < count; index++)
        Quaternion.slerp(outs[index], rotations[index], rotations[count - 1 - index], 0.3);
      sink += outs[0][0];
    }),
    bench("Vector3Columns.applyMatrix4 ×100k", () => {
      Vector3Columns.applyMatrix4(moved, columns, matrices[0]);
      sink += moved.x[0];
    }),
    bench("Vector3Columns.applyQuaternion ×100k", () => {
      Vector3Columns.applyQuaternion(moved, columns, rotations[0]);
      sink += moved.x[0];
    }),
    bench("Ray.intersectBox ×10k", () => {
      for (let index = 0; index < 10_000; index++)
        if (Ray.intersectBox(hit, rays[index], boxes[index % count])) sink += hit[0];
    }),
  );
  return sink;
});
