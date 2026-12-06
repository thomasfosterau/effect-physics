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
      for (let j = 0; j < size; j++)
        for (let i = 0; i < size; i++) out[j * size + i] = Noise.value2(noise, i * 0.05, j * 0.05);
      sink += out[1];
    }),
    bench("perlin2", () => {
      for (let j = 0; j < size; j++)
        for (let i = 0; i < size; i++) out[j * size + i] = Noise.perlin2(noise, i * 0.05, j * 0.05);
      sink += out[1];
    }),
    bench("simplex2", () => {
      for (let j = 0; j < size; j++)
        for (let i = 0; i < size; i++)
          out[j * size + i] = Noise.simplex2(noise, i * 0.05, j * 0.05);
      sink += out[1];
    }),
    bench("fractal2 of simplex2, 4 octaves", () => {
      for (let j = 0; j < size; j++)
        for (let i = 0; i < size; i++)
          out[j * size + i] = Noise.fractal2(noise, Noise.simplex2, i * 0.05, j * 0.05);
      sink += out[1];
    }),
    bench("perlin3 slice", () => {
      for (let j = 0; j < size; j++)
        for (let i = 0; i < size; i++)
          out[j * size + i] = Noise.perlin3(noise, i * 0.05, j * 0.05, 0.5);
      sink += out[1];
    }),
    bench("simplex3 slice", () => {
      for (let j = 0; j < size; j++)
        for (let i = 0; i < size; i++)
          out[j * size + i] = Noise.simplex3(noise, i * 0.05, j * 0.05, 0.5);
      sink += out[1];
    }),
  );
  return sink;
});
