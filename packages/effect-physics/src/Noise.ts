/**
 * Seeded coherent noise: value, Perlin (Ken Perlin's improved noise) and
 * simplex noise in 2D and 3D, plus fractal sums of octaves. A `Noise` is a
 * permutation table; sampling it allocates nothing.
 */

/** Any source of uniform doubles in [0, 1), such as effect-ext's `Random` generators. */
export interface Source {
  nextDouble(): number;
}

/** A doubled 256-entry permutation table, so lattice lookups never wrap. */
export interface Noise {
  readonly perm: Uint8Array;
}

/** A sampler of 2D noise, such as `perlin2`. */
export type Sampler2 = (noise: Noise, x: number, y: number) => number;

/** A sampler of 3D noise, such as `perlin3`. */
export type Sampler3 = (noise: Noise, x: number, y: number, z: number) => number;

/**
 * Noise over the 256 entries of `table`, each taken modulo 256. three.js's
 * `SimplexNoise` builds its table as `Math.floor(random() * 256)`; passing the
 * same numbers here gives the same noise.
 */
export const fromTable = (table: ArrayLike<number>): Noise => {
  const perm = new Uint8Array(512);
  for (let index = 0; index < 512; index++) perm[index] = table[index & 255] & 255;
  return { perm };
};

/** Noise over a uniformly random permutation of 0–255 (Fisher–Yates) drawn from `source`. */
export const fromSource = (source: Source): Noise => {
  const table = new Uint8Array(256);
  for (let index = 0; index < 256; index++) table[index] = index;
  for (let index = 255; index > 0; index--) {
    const whole = Math.floor(source.nextDouble() * (index + 1));
    const swap = table[index];
    table[index] = table[whole];
    table[whole] = swap;
  }
  return fromTable(table);
};

/**
 * Noise from an integer seed, through a keyed hash (SplitMix32), so the same
 * seed gives the same noise everywhere without a generator to hand.
 */
export const fromSeed = (seed: number): Noise => {
  let state = seed >>> 0;
  return fromSource({
    nextDouble: () => {
      state = (state + 0x9e3779b9) >>> 0;
      let currentState = state;
      currentState = Math.imul(currentState ^ (currentState >>> 16), 0x85ebca6b);
      currentState = Math.imul(currentState ^ (currentState >>> 13), 0xc2b2ae35);
      return ((currentState ^ (currentState >>> 16)) >>> 0) / 4294967296;
    },
  });
};

/** Ken Perlin's reference permutation, as three.js's `ImprovedNoise` uses. */
export const improved: Noise = fromTable([
  151, 160, 137, 91, 90, 15, 131, 13, 201, 95, 96, 53, 194, 233, 7, 225, 140, 36, 103, 30, 69, 142,
  8, 99, 37, 240, 21, 10, 23, 190, 6, 148, 247, 120, 234, 75, 0, 26, 197, 62, 94, 252, 219, 203,
  117, 35, 11, 32, 57, 177, 33, 88, 237, 149, 56, 87, 174, 20, 125, 136, 171, 168, 68, 175, 74, 165,
  71, 134, 139, 48, 27, 166, 77, 146, 158, 231, 83, 111, 229, 122, 60, 211, 133, 230, 220, 105, 92,
  41, 55, 46, 245, 40, 244, 102, 143, 54, 65, 25, 63, 161, 1, 216, 80, 73, 209, 76, 132, 187, 208,
  89, 18, 169, 200, 196, 135, 130, 116, 188, 159, 86, 164, 100, 109, 198, 173, 186, 3, 64, 52, 217,
  226, 250, 124, 123, 5, 202, 38, 147, 118, 126, 255, 82, 85, 212, 207, 206, 59, 227, 47, 16, 58,
  17, 182, 189, 28, 42, 223, 183, 170, 213, 119, 248, 152, 2, 44, 154, 163, 70, 221, 153, 101, 155,
  167, 43, 172, 9, 129, 22, 39, 253, 19, 98, 108, 110, 79, 113, 224, 232, 178, 185, 112, 104, 218,
  246, 97, 228, 251, 34, 242, 193, 238, 210, 144, 12, 191, 179, 162, 241, 81, 51, 145, 235, 249, 14,
  239, 107, 49, 192, 214, 31, 181, 199, 106, 157, 184, 84, 204, 176, 115, 121, 50, 45, 127, 4, 150,
  254, 138, 236, 205, 93, 222, 114, 67, 29, 24, 72, 243, 141, 128, 195, 78, 66, 215, 61, 156, 180,
]);

// three.js's `MathUtils.lerp` form, so `perlin3` matches `ImprovedNoise` to the bit.
const lerp = (first: number, second: number, time: number): number =>
  (1 - time) * first + time * second;

/** Perlin's quintic fade, `6t⁵ − 15t⁴ + 10t³`: continuous second derivative at lattice points. */
const fade = (time: number): number => time * time * time * (time * (time * 6 - 15) + 10);

/** Hermite smoothstep, `3t² − 2t³`. */
const smooth = (time: number): number => time * time * (3 - 2 * time);

/**
 * Value noise in 2D: hashed lattice values in [0, 1], blended with a
 * smoothstep. Cheap and blocky; in [0, 1].
 */
export const value2 = (noise: Noise, xCoord: number, yCoord: number): number => {
  const perm = noise.perm;
  const fx = Math.floor(xCoord);
  const fy = Math.floor(yCoord);
  const firstMasked = fx & 255;
  const secondMasked = fy & 255;
  const sx = smooth(xCoord - fx);
  const sy = smooth(yCoord - fy);
  const firstSum = perm[firstMasked] + secondMasked;
  const secondSum = perm[firstMasked + 1] + secondMasked;
  return (
    lerp(
      lerp(perm[perm[firstSum]], perm[perm[secondSum]], sx),
      lerp(perm[perm[firstSum + 1]], perm[perm[secondSum + 1]], sx),
      sy,
    ) / 255
  );
};

/** Value noise in 3D; in [0, 1]. */
export const value3 = (noise: Noise, xCoord: number, yCoord: number, zCoord: number): number => {
  const perm = noise.perm;
  const fx = Math.floor(xCoord);
  const fy = Math.floor(yCoord);
  const fz = Math.floor(zCoord);
  const firstMasked = fx & 255;
  const secondMasked = fy & 255;
  const thirdMasked = fz & 255;
  const sx = smooth(xCoord - fx);
  const sy = smooth(yCoord - fy);
  const sz = smooth(zCoord - fz);
  const firstSum = perm[firstMasked] + secondMasked;
  const secondSum = perm[firstMasked + 1] + secondMasked;
  const AA = perm[firstSum] + thirdMasked;
  const AB = perm[firstSum + 1] + thirdMasked;
  const BA = perm[secondSum] + thirdMasked;
  const BB = perm[secondSum + 1] + thirdMasked;
  return (
    lerp(
      lerp(lerp(perm[AA], perm[BA], sx), lerp(perm[AB], perm[BB], sx), sy),
      lerp(lerp(perm[AA + 1], perm[BA + 1], sx), lerp(perm[AB + 1], perm[BB + 1], sx), sy),
      sz,
    ) / 255
  );
};

/** Dot product of the position with one of Perlin's twelve edge gradients, chosen by `hash`. */
// The sign `grad` gives `u` and `v` for each hash, as ±1. Multiplying by it
// negates exactly as `-u` does (−0 included), without a branch on random
// bits that the CPU mispredicts half the time.
const SIGN_U = Float64Array.from({ length: 16 }, (_, h) => ((h & 1) === 0 ? 1 : -1));
const SIGN_V = Float64Array.from({ length: 16 }, (_, h) => ((h & 2) === 0 ? 1 : -1));

const grad = (hash: number, xCoord: number, yCoord: number, zCoord: number): number => {
  const masked = hash & 15;
  const uCoord = masked < 8 ? xCoord : yCoord;
  const vCoord = masked < 4 ? yCoord : masked === 12 || masked === 14 ? xCoord : zCoord;
  return uCoord * SIGN_U[masked] + vCoord * SIGN_V[masked];
};

/**
 * Perlin's improved gradient noise in 3D (2002), as three.js's
 * `ImprovedNoise`; with `improved`, identical to it. Zero at lattice points;
 * in [−1, 1].
 */
export const perlin3 = (noise: Noise, xCoord: number, yCoord: number, zCoord: number): number => {
  const perm = noise.perm;
  const fx = Math.floor(xCoord);
  const fy = Math.floor(yCoord);
  const fz = Math.floor(zCoord);
  const firstMasked = fx & 255;
  const secondMasked = fy & 255;
  const thirdMasked = fz & 255;
  xCoord -= fx;
  yCoord -= fy;
  zCoord -= fz;
  const x1 = xCoord - 1;
  const y1 = yCoord - 1;
  const z1 = zCoord - 1;
  const firstFadeValue = fade(xCoord);
  const secondFadeValue = fade(yCoord);
  const fadeValue = fade(zCoord);
  const firstSum = perm[firstMasked] + secondMasked;
  const AA = perm[firstSum] + thirdMasked;
  const AB = perm[firstSum + 1] + thirdMasked;
  const secondSum = perm[firstMasked + 1] + secondMasked;
  const BA = perm[secondSum] + thirdMasked;
  const BB = perm[secondSum + 1] + thirdMasked;
  return lerp(
    lerp(
      lerp(
        grad(perm[AA], xCoord, yCoord, zCoord),
        grad(perm[BA], x1, yCoord, zCoord),
        firstFadeValue,
      ),
      lerp(grad(perm[AB], xCoord, y1, zCoord), grad(perm[BB], x1, y1, zCoord), firstFadeValue),
      secondFadeValue,
    ),
    lerp(
      lerp(
        grad(perm[AA + 1], xCoord, yCoord, z1),
        grad(perm[BA + 1], x1, yCoord, z1),
        firstFadeValue,
      ),
      lerp(grad(perm[AB + 1], xCoord, y1, z1), grad(perm[BB + 1], x1, y1, z1), firstFadeValue),
      secondFadeValue,
    ),
    fadeValue,
  );
};

/** Perlin's improved noise on the plane `z = 0`: `perlin3(noise, x, y, 0)`, at a quarter of the cost. */
export const perlin2 = (noise: Noise, xCoord: number, yCoord: number): number => {
  const perm = noise.perm;
  const fx = Math.floor(xCoord);
  const fy = Math.floor(yCoord);
  const firstMasked = fx & 255;
  const secondMasked = fy & 255;
  xCoord -= fx;
  yCoord -= fy;
  const x1 = xCoord - 1;
  const y1 = yCoord - 1;
  const fadeValue = fade(xCoord);
  const firstSum = perm[firstMasked] + secondMasked;
  const secondSum = perm[firstMasked + 1] + secondMasked;
  return lerp(
    lerp(
      grad(perm[perm[firstSum]], xCoord, yCoord, 0),
      grad(perm[perm[secondSum]], x1, yCoord, 0),
      fadeValue,
    ),
    lerp(
      grad(perm[perm[firstSum + 1]], xCoord, y1, 0),
      grad(perm[perm[secondSum + 1]], x1, y1, 0),
      fadeValue,
    ),
    fade(yCoord),
  );
};

// The twelve edge midpoints of a cube, Gustavson's `grad3`, flattened.
const GRAD3 = new Float64Array([
  1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1, 0, 1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, -1, 0, 1, 1, 0, -1, 1,
  0, 1, -1, 0, -1, -1,
]);

const F2 = 0.5 * (Math.sqrt(3) - 1);
const G2 = (3 - Math.sqrt(3)) / 6;

const corner2 = (gi: number, xCoord: number, yCoord: number): number => {
  let difference = 0.5 - xCoord * xCoord - yCoord * yCoord;
  if (difference < 0) return 0;
  difference *= difference;
  const product = gi * 3;
  return difference * difference * (GRAD3[product] * xCoord + GRAD3[product + 1] * yCoord);
};

/**
 * Simplex noise in 2D (Gustavson's reference implementation, as three.js's
 * `SimplexNoise.noise`): fewer lattice lookups than Perlin and no axis-aligned
 * artefacts. In [−1, 1].
 */
export const simplex2 = (noise: Noise, xCoord: number, yCoord: number): number => {
  const perm = noise.perm;
  const firstProduct = (xCoord + yCoord) * F2;
  const firstWhole = Math.floor(xCoord + firstProduct);
  const secondWhole = Math.floor(yCoord + firstProduct);
  const secondProduct = (firstWhole + secondWhole) * G2;
  const x0 = xCoord - (firstWhole - secondProduct);
  const y0 = yCoord - (secondWhole - secondProduct);
  const i1 = x0 > y0 ? 1 : 0;
  const j1 = 1 - i1;
  const x1 = x0 - i1 + G2;
  const y1 = y0 - j1 + G2;
  const x2 = x0 - 1 + 2 * G2;
  const y2 = y0 - 1 + 2 * G2;
  const ii = firstWhole & 255;
  const jj = secondWhole & 255;
  return (
    70 *
    (corner2(perm[ii + perm[jj]] % 12, x0, y0) +
      corner2(perm[ii + i1 + perm[jj + j1]] % 12, x1, y1) +
      corner2(perm[ii + 1 + perm[jj + 1]] % 12, x2, y2))
  );
};

const G3 = 1 / 6;

const corner3 = (gi: number, xCoord: number, yCoord: number, zCoord: number): number => {
  let difference = 0.6 - xCoord * xCoord - yCoord * yCoord - zCoord * zCoord;
  if (difference < 0) return 0;
  difference *= difference;
  const product = gi * 3;
  return (
    difference *
    difference *
    (GRAD3[product] * xCoord + GRAD3[product + 1] * yCoord + GRAD3[product + 2] * zCoord)
  );
};

/** Simplex noise in 3D, as three.js's `SimplexNoise.noise3d`. Just inside [−1, 1]. */
export const simplex3 = (noise: Noise, xCoord: number, yCoord: number, zCoord: number): number => {
  const perm = noise.perm;
  const quotient = (xCoord + yCoord + zCoord) / 3;
  const firstWhole = Math.floor(xCoord + quotient);
  const secondWhole = Math.floor(yCoord + quotient);
  const thirdWhole = Math.floor(zCoord + quotient);
  const product = (firstWhole + secondWhole + thirdWhole) * G3;
  const x0 = xCoord - (firstWhole - product);
  const y0 = yCoord - (secondWhole - product);
  const z0 = zCoord - (thirdWhole - product);
  // Which of the six tetrahedra of the skewed cube the point is in: the
  // second and third corners step along the largest, then the two largest, axes.
  let i1 = 0;
  let j1 = 0;
  let k1 = 0;
  let i2 = 0;
  let j2 = 0;
  let k2 = 0;
  if (x0 >= y0) {
    if (y0 >= z0) {
      i1 = 1;
      i2 = 1;
      j2 = 1;
    } else if (x0 >= z0) {
      i1 = 1;
      i2 = 1;
      k2 = 1;
    } else {
      k1 = 1;
      i2 = 1;
      k2 = 1;
    }
  } else if (y0 < z0) {
    k1 = 1;
    j2 = 1;
    k2 = 1;
  } else if (x0 < z0) {
    j1 = 1;
    j2 = 1;
    k2 = 1;
  } else {
    j1 = 1;
    i2 = 1;
    j2 = 1;
  }
  const ii = firstWhole & 255;
  const jj = secondWhole & 255;
  const kk = thirdWhole & 255;
  return (
    32 *
    (corner3(perm[ii + perm[jj + perm[kk]]] % 12, x0, y0, z0) +
      corner3(
        perm[ii + i1 + perm[jj + j1 + perm[kk + k1]]] % 12,
        x0 - i1 + G3,
        y0 - j1 + G3,
        z0 - k1 + G3,
      ) +
      corner3(
        perm[ii + i2 + perm[jj + j2 + perm[kk + k2]]] % 12,
        x0 - i2 + 2 * G3,
        y0 - j2 + 2 * G3,
        z0 - k2 + 2 * G3,
      ) +
      corner3(
        perm[ii + 1 + perm[jj + 1 + perm[kk + 1]]] % 12,
        x0 - 1 + 3 * G3,
        y0 - 1 + 3 * G3,
        z0 - 1 + 3 * G3,
      ))
  );
};

/** How octaves of a fractal sum scale. */
export interface Fractal {
  /** How many octaves to sum (4 unless stated). */
  readonly octaves?: number;
  /** Frequency multiplier from one octave to the next (2 unless stated). */
  readonly lacunarity?: number;
  /** Amplitude multiplier from one octave to the next (0.5 unless stated). */
  readonly gain?: number;
}

/**
 * Fractal Brownian motion in 2D: `octaves` copies of `sample` at rising
 * frequency and falling amplitude, divided by the total amplitude so the sum
 * keeps the sampler's range.
 */
export const fractal2 = (
  noise: Noise,
  sample: Sampler2,
  xCoord: number,
  yCoord: number,
  options: Fractal = {},
): number => {
  const octaves = options.octaves ?? 4;
  const lacunarity = options.lacunarity ?? 2;
  const gain = options.gain ?? 0.5;
  let sum = 0;
  let total = 0;
  let amplitude = 1;
  let frequency = 1;
  for (let offset = 0; offset < octaves; offset++) {
    sum += amplitude * sample(noise, xCoord * frequency, yCoord * frequency);
    total += amplitude;
    amplitude *= gain;
    frequency *= lacunarity;
  }
  return total === 0 ? 0 : sum / total;
};

/** Fractal Brownian motion in 3D; see `fractal2`. */
export const fractal3 = (
  noise: Noise,
  sample: Sampler3,
  xCoord: number,
  yCoord: number,
  zCoord: number,
  options: Fractal = {},
): number => {
  const octaves = options.octaves ?? 4;
  const lacunarity = options.lacunarity ?? 2;
  const gain = options.gain ?? 0.5;
  let sum = 0;
  let total = 0;
  let amplitude = 1;
  let frequency = 1;
  for (let offset = 0; offset < octaves; offset++) {
    sum += amplitude * sample(noise, xCoord * frequency, yCoord * frequency, zCoord * frequency);
    total += amplitude;
    amplitude *= gain;
    frequency *= lacunarity;
  }
  return total === 0 ? 0 : sum / total;
};
