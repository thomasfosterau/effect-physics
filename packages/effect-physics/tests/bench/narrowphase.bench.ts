import { it } from "@effect/vitest";
import * as Narrowphase from "../../src/Narrowphase.ts";
import { hash } from "./inputs.ts";

// 10,000 shapes of each kind near the origin, tested against their neighbour,
// so about half the pairs touch.
const count = 10_000;
const capsules = Array.from({ length: count }, (_, index) => {
  const sum = 8 * index + 1;
  const ax = hash(sum);
  const ay = hash(sum + 1);
  const az = hash(sum + 2);
  return Narrowphase.makeCapsule(
    [ax, ay, az],
    [ax + hash(sum + 3), ay + hash(sum + 4), az + hash(sum + 5)],
    0.1 + 0.1 * (hash(sum + 6) + 0.5),
  );
});
const boxes = Array.from({ length: count }, (_, index) => {
  const firstSum = 4 * index + 500_000;
  const xCoord = hash(firstSum);
  const yCoord = hash(firstSum + 1);
  const zCoord = hash(firstSum + 2);
  const secondSum = 0.1 + 0.2 * (hash(firstSum + 3) + 0.5);
  return Float64Array.of(
    xCoord - secondSum,
    yCoord - secondSum,
    zCoord - secondSum,
    xCoord + secondSum,
    yCoord + secondSum,
    zCoord + secondSum,
  );
});
const spheres = Array.from({ length: count }, (_, index) => {
  const sum = 4 * index + 900_000;
  return Float64Array.of(
    hash(sum),
    hash(sum + 1),
    hash(sum + 2),
    0.1 + 0.2 * (hash(sum + 3) + 0.5),
  );
});
const plane = Float64Array.of(0, 1, 0, 0.2);
const contact = Narrowphase.makeContact();
const second = Narrowphase.makeContact();
let sink = 0;

it("Narrowphase: 10,000 pairs", async ({ bench }) => {
  await bench.compare(
    bench("sphereSphere", () => {
      for (let index = 0; index < count; index++)
        if (Narrowphase.sphereSphere(contact, spheres[index], spheres[(index + 1) % count]))
          sink += contact[3];
    }),
    bench("capsuleCapsule", () => {
      for (let index = 0; index < count; index++)
        if (Narrowphase.capsuleCapsule(contact, capsules[index], capsules[(index + 1) % count]))
          sink += contact[3];
    }),
    bench("capsuleCapsuleManifold", () => {
      for (let index = 0; index < count; index++)
        sink += Narrowphase.capsuleCapsuleManifold(
          contact,
          second,
          capsules[index],
          capsules[(index + 1) % count],
        );
    }),
    bench("capsulePlane", () => {
      for (let index = 0; index < count; index++)
        if (Narrowphase.capsulePlane(contact, capsules[index], plane)) sink += contact[3];
    }),
    bench("capsuleBox", () => {
      for (let index = 0; index < count; index++)
        if (Narrowphase.capsuleBox(contact, capsules[index], boxes[index])) sink += contact[3];
    }),
    bench("boxBox", () => {
      for (let index = 0; index < count; index++)
        if (Narrowphase.boxBox(contact, boxes[index], boxes[(index + 1) % count]))
          sink += contact[3];
    }),
  );
  return sink;
});
