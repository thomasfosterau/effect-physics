// Inputs shared by the benchmarks: a deterministic stand-in for uniform
// noise on [−0.5, 0.5), so every run times the same work.
const frac = (x: number) => x - Math.floor(x);

/** `frac(sin(k) · 43758.5453) − 0.5`, the same formula the peer harnesses use. */
export const hash = (k: number): number => frac(Math.sin(k) * 43758.5453) - 0.5;

/** `n` values `hash(offset + 1)`, `hash(offset + 2)`, …. */
export const hashes = (n: number, offset = 0): Float64Array =>
  Float64Array.from({ length: n }, (_, i) => hash(offset + i + 1));
