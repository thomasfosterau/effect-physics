import { assert, describe, it } from "@effect/vitest";
import { ImprovedNoise } from "three/examples/jsm/math/ImprovedNoise.js";
import { SimplexNoise } from "three/examples/jsm/math/SimplexNoise.js";
import * as Noise from "../src/Noise.ts";

// A small deterministic stream of doubles for the tests.
const lcg = (seed: number) => {
  let shifted = seed >>> 0;
  return {
    nextDouble: () => {
      shifted = (Math.imul(shifted, 1664525) + 1013904223) >>> 0;
      return shifted / 4294967296;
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
    for (const [xCoord, yCoord, zCoord] of points(2000, 1)) {
      assert.strictEqual(
        Noise.perlin3(Noise.improved, xCoord, yCoord, zCoord),
        three.noise(xCoord, yCoord, zCoord),
      );
      assert.strictEqual(
        Noise.perlin2(Noise.improved, xCoord, yCoord),
        three.noise(xCoord, yCoord, 0),
      );
    }
    // perlin3 down to the sign of zero, on and between lattice points and planes.
    for (let index = -8; index <= 8; index++)
      for (let innerIndex = -8; innerIndex <= 8; innerIndex++)
        for (const zCoord of [-1, -0.5, 0, 0.25, 3])
          assert.isTrue(
            Object.is(
              Noise.perlin3(Noise.improved, index / 2, innerIndex / 2, zCoord),
              three.noise(index / 2, innerIndex / 2, zCoord),
            ),
          );
  });

  it("simplex2 and simplex3 over the same table are SimplexNoise", () => {
    const source = lcg(7);
    const table = Array.from({ length: 256 }, () => Math.floor(source.nextDouble() * 256));
    let index = 0;
    const three = new SimplexNoise({ random: () => table[index++] / 256 + 1e-9 });
    const noise = Noise.fromTable(table);
    for (const [xCoord, yCoord, zCoord] of points(2000, 2)) {
      assert.isTrue(
        Math.abs(Noise.simplex2(noise, xCoord, yCoord) - three.noise(xCoord, yCoord)) < 1e-12,
      );
      assert.isTrue(
        Math.abs(
          Noise.simplex3(noise, xCoord, yCoord, zCoord) - three.noise3d(xCoord, yCoord, zCoord),
        ) < 1e-12,
      );
    }
  });
});

describe("range and reproducibility", () => {
  const firstSeed = Noise.fromSeed(42);
  const secondSeed = Noise.fromSeed(42);
  const thirdSeed = Noise.fromSeed(43);

  for (const [name, sample, lo, hi] of samplers2)
    it(`${name} is in [${lo}, ${hi}] and the same for the same seed`, () => {
      let differs = false;
      for (const [xCoord, yCoord] of points(5000, 3)) {
        const sampleValue = sample(firstSeed, xCoord, yCoord);
        assert.isTrue(sampleValue >= lo && sampleValue <= hi, `${sampleValue}`);
        assert.strictEqual(sampleValue, sample(secondSeed, xCoord, yCoord));
        if (sampleValue !== sample(thirdSeed, xCoord, yCoord)) differs = true;
      }
      assert.isTrue(differs);
    });

  for (const [name, sample, lo, hi] of samplers3)
    it(`${name} is in [${lo}, ${hi}] and the same for the same seed`, () => {
      let differs = false;
      for (const [xCoord, yCoord, zCoord] of points(5000, 4)) {
        const sampleValue = sample(firstSeed, xCoord, yCoord, zCoord);
        assert.isTrue(sampleValue >= lo && sampleValue <= hi, `${sampleValue}`);
        assert.strictEqual(sampleValue, sample(secondSeed, xCoord, yCoord, zCoord));
        if (sampleValue !== sample(thirdSeed, xCoord, yCoord, zCoord)) differs = true;
      }
      assert.isTrue(differs);
    });

  it("fromSource is a permutation and reproducible", () => {
    const n1 = Noise.fromSource(lcg(5));
    const n2 = Noise.fromSource(lcg(5));
    assert.deepStrictEqual(n1.perm, n2.perm);
    assert.deepStrictEqual(
      Array.from(n1.perm.subarray(0, 256)).toSorted((left, index) => left - index),
      Array.from({ length: 256 }, (_, index) => index),
    );
    assert.deepStrictEqual(n1.perm.subarray(0, 256), n1.perm.subarray(256));
  });

  it("gradient noise is zero at lattice points", () => {
    for (let xCoord = -3; xCoord <= 3; xCoord++)
      for (let yCoord = -3; yCoord <= 3; yCoord++) {
        assert.strictEqual(Noise.perlin2(firstSeed, xCoord, yCoord), 0);
        assert.strictEqual(Noise.perlin3(firstSeed, xCoord, yCoord, 2), 0);
      }
  });
});

describe("continuity", () => {
  // A small step in the input moves the output by at most a Lipschitz bound.
  const step = 1e-5;
  for (const [name, sample] of samplers2)
    it(`${name} changes little over a small step`, () => {
      const noise = Noise.fromSeed(9);
      for (const [xCoord, yCoord] of points(3000, 5)) {
        assert.isTrue(
          Math.abs(sample(noise, xCoord + step, yCoord) - sample(noise, xCoord, yCoord)) < 1e-3,
        );
        assert.isTrue(
          Math.abs(sample(noise, xCoord, yCoord + step) - sample(noise, xCoord, yCoord)) < 1e-3,
        );
      }
    });

  for (const [name, sample] of samplers3)
    it(`${name} changes little over a small step, across cell boundaries too`, () => {
      const noise = Noise.fromSeed(9);
      for (let index = -20; index <= 20; index++) {
        const xCoord = index;
        assert.isTrue(
          Math.abs(
            sample(noise, xCoord - step, 0.3, 0.7) - sample(noise, xCoord + step, 0.3, 0.7),
          ) < 1e-3,
        );
      }
      for (const [xCoord, yCoord, zCoord] of points(3000, 6))
        assert.isTrue(
          Math.abs(
            sample(noise, xCoord, yCoord, zCoord + step) - sample(noise, xCoord, yCoord, zCoord),
          ) < 1e-3,
        );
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
    for (const [xCoord, yCoord, zCoord] of points(2000, 7)) {
      const fractal2Value = Noise.fractal2(noise, Noise.value2, xCoord, yCoord, { octaves: 6 });
      assert.isTrue(fractal2Value >= 0 && fractal2Value <= 1);
      const fractal3Value = Noise.fractal3(noise, Noise.simplex3, xCoord, yCoord, zCoord, {
        octaves: 5,
        gain: 0.6,
      });
      assert.isTrue(fractal3Value >= -1 && fractal3Value <= 1);
    }
  });
});
