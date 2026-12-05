import { bench, heading } from "./bench.ts";
import * as Noise from "../src/Noise.ts";

const noise = Noise.fromSeed(1);
const size = 256;
const out = new Float64Array(size * size);

const fill2 = (sample: Noise.Sampler2) => () => {
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) out[j * size + i] = sample(noise, i * 0.05, j * 0.05);
};

heading("a 256×256 field");
bench("value2", fill2(Noise.value2));
bench("perlin2", fill2(Noise.perlin2));
bench("simplex2", fill2(Noise.simplex2));
bench("fractal2 of simplex2, 4 octaves", () => {
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++)
      out[j * size + i] = Noise.fractal2(noise, Noise.simplex2, i * 0.05, j * 0.05);
});
bench("perlin3 slice", () => {
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++)
      out[j * size + i] = Noise.perlin3(noise, i * 0.05, j * 0.05, 0.5);
});
bench("simplex3 slice", () => {
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++)
      out[j * size + i] = Noise.simplex3(noise, i * 0.05, j * 0.05, 0.5);
});
