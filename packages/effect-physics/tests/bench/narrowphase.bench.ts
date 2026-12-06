import { it } from "@effect/vitest";
import * as Narrowphase from "../../src/Narrowphase.ts";
import { hash } from "./inputs.ts";

// 10,000 shapes of each kind near the origin, tested against their neighbour,
// so about half the pairs touch.
const n = 10_000;
const capsules = Array.from({ length: n }, (_, i) => {
  const k = 8 * i + 1;
  const ax = hash(k);
  const ay = hash(k + 1);
  const az = hash(k + 2);
  return Narrowphase.makeCapsule(
    [ax, ay, az],
    [ax + hash(k + 3), ay + hash(k + 4), az + hash(k + 5)],
    0.1 + 0.1 * (hash(k + 6) + 0.5),
  );
});
const boxes = Array.from({ length: n }, (_, i) => {
  const k = 4 * i + 500_000;
  const x = hash(k);
  const y = hash(k + 1);
  const z = hash(k + 2);
  const r = 0.1 + 0.2 * (hash(k + 3) + 0.5);
  return Float64Array.of(x - r, y - r, z - r, x + r, y + r, z + r);
});
const spheres = Array.from({ length: n }, (_, i) => {
  const k = 4 * i + 900_000;
  return Float64Array.of(hash(k), hash(k + 1), hash(k + 2), 0.1 + 0.2 * (hash(k + 3) + 0.5));
});
const plane = Float64Array.of(0, 1, 0, 0.2);
const contact = Narrowphase.makeContact();
const second = Narrowphase.makeContact();
let sink = 0;

it("Narrowphase: 10,000 pairs", async ({ bench }) => {
  await bench.compare(
    bench("sphereSphere", () => {
      for (let i = 0; i < n; i++)
        if (Narrowphase.sphereSphere(contact, spheres[i], spheres[(i + 1) % n])) sink += contact[3];
    }),
    bench("capsuleCapsule", () => {
      for (let i = 0; i < n; i++)
        if (Narrowphase.capsuleCapsule(contact, capsules[i], capsules[(i + 1) % n]))
          sink += contact[3];
    }),
    bench("capsuleCapsuleManifold", () => {
      for (let i = 0; i < n; i++)
        sink += Narrowphase.capsuleCapsuleManifold(
          contact,
          second,
          capsules[i],
          capsules[(i + 1) % n],
        );
    }),
    bench("capsulePlane", () => {
      for (let i = 0; i < n; i++)
        if (Narrowphase.capsulePlane(contact, capsules[i], plane)) sink += contact[3];
    }),
    bench("capsuleBox", () => {
      for (let i = 0; i < n; i++)
        if (Narrowphase.capsuleBox(contact, capsules[i], boxes[i])) sink += contact[3];
    }),
    bench("boxBox", () => {
      for (let i = 0; i < n; i++)
        if (Narrowphase.boxBox(contact, boxes[i], boxes[(i + 1) % n])) sink += contact[3];
    }),
  );
  return sink;
});
