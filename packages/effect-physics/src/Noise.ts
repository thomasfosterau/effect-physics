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
  for (let i = 0; i < 512; i++) perm[i] = table[i & 255] & 255;
  return { perm };
};

/** Noise over a uniformly random permutation of 0–255 (Fisher–Yates) drawn from `source`. */
export const fromSource = (source: Source): Noise => {
  const table = new Uint8Array(256);
  for (let i = 0; i < 256; i++) table[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(source.nextDouble() * (i + 1));
    const swap = table[i];
    table[i] = table[j];
    table[j] = swap;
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
      let z = state;
      z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
      z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
      return ((z ^ (z >>> 16)) >>> 0) / 4294967296;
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
const lerp = (a: number, b: number, t: number): number => (1 - t) * a + t * b;

/** Perlin's quintic fade, `6t⁵ − 15t⁴ + 10t³`: continuous second derivative at lattice points. */
const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);

/** Hermite smoothstep, `3t² − 2t³`. */
const smooth = (t: number): number => t * t * (3 - 2 * t);

/**
 * Value noise in 2D: hashed lattice values in [0, 1], blended with a
 * smoothstep. Cheap and blocky; in [0, 1].
 */
export const value2 = (noise: Noise, x: number, y: number): number => {
  const p = noise.perm;
  const fx = Math.floor(x);
  const fy = Math.floor(y);
  const X = fx & 255;
  const Y = fy & 255;
  const sx = smooth(x - fx);
  const sy = smooth(y - fy);
  const a = p[X] + Y;
  const b = p[X + 1] + Y;
  return lerp(lerp(p[p[a]], p[p[b]], sx), lerp(p[p[a + 1]], p[p[b + 1]], sx), sy) / 255;
};

/** Value noise in 3D; in [0, 1]. */
export const value3 = (noise: Noise, x: number, y: number, z: number): number => {
  const p = noise.perm;
  const fx = Math.floor(x);
  const fy = Math.floor(y);
  const fz = Math.floor(z);
  const X = fx & 255;
  const Y = fy & 255;
  const Z = fz & 255;
  const sx = smooth(x - fx);
  const sy = smooth(y - fy);
  const sz = smooth(z - fz);
  const A = p[X] + Y;
  const B = p[X + 1] + Y;
  const AA = p[A] + Z;
  const AB = p[A + 1] + Z;
  const BA = p[B] + Z;
  const BB = p[B + 1] + Z;
  return (
    lerp(
      lerp(lerp(p[AA], p[BA], sx), lerp(p[AB], p[BB], sx), sy),
      lerp(lerp(p[AA + 1], p[BA + 1], sx), lerp(p[AB + 1], p[BB + 1], sx), sy),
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

const grad = (hash: number, x: number, y: number, z: number): number => {
  const h = hash & 15;
  const u = h < 8 ? x : y;
  const v = h < 4 ? y : h === 12 || h === 14 ? x : z;
  return u * SIGN_U[h] + v * SIGN_V[h];
};

/**
 * Perlin's improved gradient noise in 3D (2002), as three.js's
 * `ImprovedNoise`; with `improved`, identical to it. Zero at lattice points;
 * in [−1, 1].
 */
export const perlin3 = (noise: Noise, x: number, y: number, z: number): number => {
  const p = noise.perm;
  const fx = Math.floor(x);
  const fy = Math.floor(y);
  const fz = Math.floor(z);
  const X = fx & 255;
  const Y = fy & 255;
  const Z = fz & 255;
  x -= fx;
  y -= fy;
  z -= fz;
  const x1 = x - 1;
  const y1 = y - 1;
  const z1 = z - 1;
  const u = fade(x);
  const v = fade(y);
  const w = fade(z);
  const A = p[X] + Y;
  const AA = p[A] + Z;
  const AB = p[A + 1] + Z;
  const B = p[X + 1] + Y;
  const BA = p[B] + Z;
  const BB = p[B + 1] + Z;
  return lerp(
    lerp(
      lerp(grad(p[AA], x, y, z), grad(p[BA], x1, y, z), u),
      lerp(grad(p[AB], x, y1, z), grad(p[BB], x1, y1, z), u),
      v,
    ),
    lerp(
      lerp(grad(p[AA + 1], x, y, z1), grad(p[BA + 1], x1, y, z1), u),
      lerp(grad(p[AB + 1], x, y1, z1), grad(p[BB + 1], x1, y1, z1), u),
      v,
    ),
    w,
  );
};

/** Perlin's improved noise on the plane `z = 0`: `perlin3(noise, x, y, 0)`, at a quarter of the cost. */
export const perlin2 = (noise: Noise, x: number, y: number): number => {
  const p = noise.perm;
  const fx = Math.floor(x);
  const fy = Math.floor(y);
  const X = fx & 255;
  const Y = fy & 255;
  x -= fx;
  y -= fy;
  const x1 = x - 1;
  const y1 = y - 1;
  const u = fade(x);
  const A = p[X] + Y;
  const B = p[X + 1] + Y;
  return lerp(
    lerp(grad(p[p[A]], x, y, 0), grad(p[p[B]], x1, y, 0), u),
    lerp(grad(p[p[A + 1]], x, y1, 0), grad(p[p[B + 1]], x1, y1, 0), u),
    fade(y),
  );
};

// The twelve edge midpoints of a cube, Gustavson's `grad3`, flattened.
const GRAD3 = new Float64Array([
  1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1, 0, 1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, -1, 0, 1, 1, 0, -1, 1,
  0, 1, -1, 0, -1, -1,
]);

const F2 = 0.5 * (Math.sqrt(3) - 1);
const G2 = (3 - Math.sqrt(3)) / 6;

const corner2 = (gi: number, x: number, y: number): number => {
  let t = 0.5 - x * x - y * y;
  if (t < 0) return 0;
  t *= t;
  const g = gi * 3;
  return t * t * (GRAD3[g] * x + GRAD3[g + 1] * y);
};

/**
 * Simplex noise in 2D (Gustavson's reference implementation, as three.js's
 * `SimplexNoise.noise`): fewer lattice lookups than Perlin and no axis-aligned
 * artefacts. In [−1, 1].
 */
export const simplex2 = (noise: Noise, x: number, y: number): number => {
  const p = noise.perm;
  const s = (x + y) * F2;
  const i = Math.floor(x + s);
  const j = Math.floor(y + s);
  const t = (i + j) * G2;
  const x0 = x - (i - t);
  const y0 = y - (j - t);
  const i1 = x0 > y0 ? 1 : 0;
  const j1 = 1 - i1;
  const x1 = x0 - i1 + G2;
  const y1 = y0 - j1 + G2;
  const x2 = x0 - 1 + 2 * G2;
  const y2 = y0 - 1 + 2 * G2;
  const ii = i & 255;
  const jj = j & 255;
  return (
    70 *
    (corner2(p[ii + p[jj]] % 12, x0, y0) +
      corner2(p[ii + i1 + p[jj + j1]] % 12, x1, y1) +
      corner2(p[ii + 1 + p[jj + 1]] % 12, x2, y2))
  );
};

const G3 = 1 / 6;

const corner3 = (gi: number, x: number, y: number, z: number): number => {
  let t = 0.6 - x * x - y * y - z * z;
  if (t < 0) return 0;
  t *= t;
  const g = gi * 3;
  return t * t * (GRAD3[g] * x + GRAD3[g + 1] * y + GRAD3[g + 2] * z);
};

/** Simplex noise in 3D, as three.js's `SimplexNoise.noise3d`. Just inside [−1, 1]. */
export const simplex3 = (noise: Noise, x: number, y: number, z: number): number => {
  const p = noise.perm;
  const s = (x + y + z) / 3;
  const i = Math.floor(x + s);
  const j = Math.floor(y + s);
  const k = Math.floor(z + s);
  const t = (i + j + k) * G3;
  const x0 = x - (i - t);
  const y0 = y - (j - t);
  const z0 = z - (k - t);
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
  const ii = i & 255;
  const jj = j & 255;
  const kk = k & 255;
  return (
    32 *
    (corner3(p[ii + p[jj + p[kk]]] % 12, x0, y0, z0) +
      corner3(p[ii + i1 + p[jj + j1 + p[kk + k1]]] % 12, x0 - i1 + G3, y0 - j1 + G3, z0 - k1 + G3) +
      corner3(
        p[ii + i2 + p[jj + j2 + p[kk + k2]]] % 12,
        x0 - i2 + 2 * G3,
        y0 - j2 + 2 * G3,
        z0 - k2 + 2 * G3,
      ) +
      corner3(
        p[ii + 1 + p[jj + 1 + p[kk + 1]]] % 12,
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
  x: number,
  y: number,
  options: Fractal = {},
): number => {
  const octaves = options.octaves ?? 4;
  const lacunarity = options.lacunarity ?? 2;
  const gain = options.gain ?? 0.5;
  let sum = 0;
  let total = 0;
  let amplitude = 1;
  let frequency = 1;
  for (let o = 0; o < octaves; o++) {
    sum += amplitude * sample(noise, x * frequency, y * frequency);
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
  x: number,
  y: number,
  z: number,
  options: Fractal = {},
): number => {
  const octaves = options.octaves ?? 4;
  const lacunarity = options.lacunarity ?? 2;
  const gain = options.gain ?? 0.5;
  let sum = 0;
  let total = 0;
  let amplitude = 1;
  let frequency = 1;
  for (let o = 0; o < octaves; o++) {
    sum += amplitude * sample(noise, x * frequency, y * frequency, z * frequency);
    total += amplitude;
    amplitude *= gain;
    frequency *= lacunarity;
  }
  return total === 0 ? 0 : sum / total;
};
