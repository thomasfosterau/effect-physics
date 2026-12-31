import { it } from "@effect/vitest";
import * as Noise from "../../src/Noise.ts";

// A 256×256 field, sampled 0.05 apart.
const noise = Noise.fromSeed(1);
const size = 256;
const out = new Float64Array(size * size);
let sink = 0;

it("Noise: a 256×256 field", async ({ bench }) => {
  await bench.compare(
    bench("value2", () => {
      for (let innerIndex = 0; innerIndex < size; innerIndex++)
        for (let index = 0; index < size; index++)
          out[innerIndex * size + index] = Noise.value2(noise, index * 0.05, innerIndex * 0.05);
      sink += out[1];
    }),
    bench("perlin2", () => {
      for (let innerIndex = 0; innerIndex < size; innerIndex++)
        for (let index = 0; index < size; index++)
          out[innerIndex * size + index] = Noise.perlin2(noise, index * 0.05, innerIndex * 0.05);
      sink += out[1];
    }),
    bench("simplex2", () => {
      for (let innerIndex = 0; innerIndex < size; innerIndex++)
        for (let index = 0; index < size; index++)
          out[innerIndex * size + index] = Noise.simplex2(noise, index * 0.05, innerIndex * 0.05);
      sink += out[1];
    }),
    bench("fractal2 of simplex2, 4 octaves", () => {
      for (let innerIndex = 0; innerIndex < size; innerIndex++)
        for (let index = 0; index < size; index++)
          out[innerIndex * size + index] = Noise.fractal2(
            noise,
            Noise.simplex2,
            index * 0.05,
            innerIndex * 0.05,
          );
      sink += out[1];
    }),
    bench("perlin3 slice", () => {
      for (let innerIndex = 0; innerIndex < size; innerIndex++)
        for (let index = 0; index < size; index++)
          out[innerIndex * size + index] = Noise.perlin3(
            noise,
            index * 0.05,
            innerIndex * 0.05,
            0.5,
          );
      sink += out[1];
    }),
    bench("simplex3 slice", () => {
      for (let innerIndex = 0; innerIndex < size; innerIndex++)
        for (let index = 0; index < size; index++)
          out[innerIndex * size + index] = Noise.simplex3(
            noise,
            index * 0.05,
            innerIndex * 0.05,
            0.5,
          );
      sink += out[1];
    }),
  );
  return sink;
});
