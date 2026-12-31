// Inputs shared by the benchmarks: a deterministic stand-in for uniform
// noise on [−0.5, 0.5), so every run times the same work.
const frac = (xCoord: number) => xCoord - Math.floor(xCoord);

/** `frac(sin(k) · 43758.5453) − 0.5`, the same formula the peer harnesses use. */
export const hash = (position: number): number => frac(Math.sin(position) * 43758.5453) - 0.5;

/** `n` values `hash(offset + 1)`, `hash(offset + 2)`, …. */
export const hashes = (count: number, offset = 0): Float64Array =>
  Float64Array.from({ length: count }, (_, index) => hash(offset + index + 1));
