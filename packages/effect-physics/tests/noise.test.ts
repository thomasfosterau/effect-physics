import { assert, describe, it } from "@effect/vitest";
import { ImprovedNoise } from "three/examples/jsm/math/ImprovedNoise.js";
import { SimplexNoise } from "three/examples/jsm/math/SimplexNoise.js";
import * as Noise from "../src/Noise.ts";

// A small deterministic stream of doubles for the tests.
const lcg = (seed: number) => {
  let s = seed >>> 0;
  return {
    nextDouble: () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    },
  };
};

const points = (count: number, seed: number, scale = 50) => {
  const source = lcg(seed);
  return Array.from({ length: count }, () => [
    (source.nextDouble() - 0.5) * scale,
    (source.nextDouble() - 0.5) * scale,
    (source.nextDouble() - 0.5) * scale,
  ]);
};

const samplers2: ReadonlyArray<[string, Noise.Sampler2, number, number]> = [
  ["value2", Noise.value2, 0, 1],
  ["perlin2", Noise.perlin2, -1, 1],
  ["simplex2", Noise.simplex2, -1, 1],
];
const samplers3: ReadonlyArray<[string, Noise.Sampler3, number, number]> = [
  ["value3", Noise.value3, 0, 1],
  ["perlin3", Noise.perlin3, -1, 1],
  ["simplex3", Noise.simplex3, -1, 1],
];

describe("parity with three.js", () => {
  it("perlin3 with the reference table is ImprovedNoise", () => {
    const three = new ImprovedNoise();
    for (const [x, y, z] of points(2000, 1)) {
      assert.strictEqual(Noise.perlin3(Noise.improved, x, y, z), three.noise(x, y, z));
      assert.strictEqual(Noise.perlin2(Noise.improved, x, y), three.noise(x, y, 0));
    }
    // perlin3 down to the sign of zero, on and between lattice points and planes.
    for (let i = -8; i <= 8; i++)
      for (let j = -8; j <= 8; j++)
        for (const z of [-1, -0.5, 0, 0.25, 3])
          assert.isTrue(
            Object.is(Noise.perlin3(Noise.improved, i / 2, j / 2, z), three.noise(i / 2, j / 2, z)),
          );
  });

  it("simplex2 and simplex3 over the same table are SimplexNoise", () => {
    const source = lcg(7);
    const table = Array.from({ length: 256 }, () => Math.floor(source.nextDouble() * 256));
    let i = 0;
    const three = new SimplexNoise({ random: () => table[i++] / 256 + 1e-9 });
    const noise = Noise.fromTable(table);
    for (const [x, y, z] of points(2000, 2)) {
      assert.isTrue(Math.abs(Noise.simplex2(noise, x, y) - three.noise(x, y)) < 1e-12);
      assert.isTrue(Math.abs(Noise.simplex3(noise, x, y, z) - three.noise3d(x, y, z)) < 1e-12);
    }
  });
});

describe("range and reproducibility", () => {
  const a = Noise.fromSeed(42);
  const b = Noise.fromSeed(42);
  const c = Noise.fromSeed(43);

  for (const [name, sample, lo, hi] of samplers2)
    it(`${name} is in [${lo}, ${hi}] and the same for the same seed`, () => {
      let differs = false;
      for (const [x, y] of points(5000, 3)) {
        const v = sample(a, x, y);
        assert.isTrue(v >= lo && v <= hi, `${v}`);
        assert.strictEqual(v, sample(b, x, y));
        if (v !== sample(c, x, y)) differs = true;
      }
      assert.isTrue(differs);
    });

  for (const [name, sample, lo, hi] of samplers3)
    it(`${name} is in [${lo}, ${hi}] and the same for the same seed`, () => {
      let differs = false;
      for (const [x, y, z] of points(5000, 4)) {
        const v = sample(a, x, y, z);
        assert.isTrue(v >= lo && v <= hi, `${v}`);
        assert.strictEqual(v, sample(b, x, y, z));
        if (v !== sample(c, x, y, z)) differs = true;
      }
      assert.isTrue(differs);
    });

  it("fromSource is a permutation and reproducible", () => {
    const n1 = Noise.fromSource(lcg(5));
    const n2 = Noise.fromSource(lcg(5));
    assert.deepStrictEqual(n1.perm, n2.perm);
    assert.deepStrictEqual(
      Array.from(n1.perm.subarray(0, 256)).toSorted((x, y) => x - y),
      Array.from({ length: 256 }, (_, i) => i),
    );
    assert.deepStrictEqual(n1.perm.subarray(0, 256), n1.perm.subarray(256));
  });

  it("gradient noise is zero at lattice points", () => {
    for (let x = -3; x <= 3; x++)
      for (let y = -3; y <= 3; y++) {
        assert.strictEqual(Noise.perlin2(a, x, y), 0);
        assert.strictEqual(Noise.perlin3(a, x, y, 2), 0);
      }
  });
});

describe("continuity", () => {
  // A small step in the input moves the output by at most a Lipschitz bound.
  const h = 1e-5;
  for (const [name, sample] of samplers2)
    it(`${name} changes little over a small step`, () => {
      const noise = Noise.fromSeed(9);
      for (const [x, y] of points(3000, 5)) {
        assert.isTrue(Math.abs(sample(noise, x + h, y) - sample(noise, x, y)) < 1e-3);
        assert.isTrue(Math.abs(sample(noise, x, y + h) - sample(noise, x, y)) < 1e-3);
      }
    });

  for (const [name, sample] of samplers3)
    it(`${name} changes little over a small step, across cell boundaries too`, () => {
      const noise = Noise.fromSeed(9);
      for (let i = -20; i <= 20; i++) {
        const x = i;
        assert.isTrue(
          Math.abs(sample(noise, x - h, 0.3, 0.7) - sample(noise, x + h, 0.3, 0.7)) < 1e-3,
        );
      }
      for (const [x, y, z] of points(3000, 6))
        assert.isTrue(Math.abs(sample(noise, x, y, z + h) - sample(noise, x, y, z)) < 1e-3);
    });
});

describe("fractal", () => {
  it("one octave is the sampler itself", () => {
    const noise = Noise.fromSeed(1);
    assert.strictEqual(
      Noise.fractal2(noise, Noise.simplex2, 1.3, 2.7, { octaves: 1 }),
      Noise.simplex2(noise, 1.3, 2.7),
    );
    assert.strictEqual(
      Noise.fractal3(noise, Noise.perlin3, 1.3, 2.7, 0.2, { octaves: 1 }),
      Noise.perlin3(noise, 1.3, 2.7, 0.2),
    );
  });

  it("keeps the sampler's range", () => {
    const noise = Noise.fromSeed(2);
    for (const [x, y, z] of points(2000, 7)) {
      const v = Noise.fractal2(noise, Noise.value2, x, y, { octaves: 6 });
      assert.isTrue(v >= 0 && v <= 1);
      const w = Noise.fractal3(noise, Noise.simplex3, x, y, z, { octaves: 5, gain: 0.6 });
      assert.isTrue(w >= -1 && w <= 1);
    }
  });
});
