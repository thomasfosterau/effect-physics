/**
 * `Math.hypot` for three and four numbers, computed exactly as V8 computes it
 * (each value over the largest, squares summed with Kahan compensation), so
 * results match it bit for bit. V8 doesn't inline the variadic builtin: a
 * call allocates and costs about three times as much.
 */

/** `Math.hypot(a, b, c)`, bit for bit. */
export const hypot3 = (a: number, b: number, c: number): number => {
  const x = Math.abs(a);
  const y = Math.abs(b);
  const z = Math.abs(c);
  // An infinite value wins over NaN; `Math.max` is NaN when any value is.
  if (x === Infinity || y === Infinity || z === Infinity) return Infinity;
  const max = Math.max(x, y, z);
  if (max !== max) return Number.NaN;
  if (max === 0) return 0;
  let sum = 0;
  let compensation = 0;
  let n = x / max;
  let summand = n * n - compensation;
  let next = sum + summand;
  compensation = next - sum - summand;
  sum = next;
  n = y / max;
  summand = n * n - compensation;
  next = sum + summand;
  compensation = next - sum - summand;
  sum = next;
  n = z / max;
  summand = n * n - compensation;
  sum += summand;
  return Math.sqrt(sum) * max;
};

/** `Math.hypot(a, b, c, d)`, bit for bit. */
export const hypot4 = (a: number, b: number, c: number, d: number): number => {
  const x = Math.abs(a);
  const y = Math.abs(b);
  const z = Math.abs(c);
  const w = Math.abs(d);
  if (x === Infinity || y === Infinity || z === Infinity || w === Infinity) return Infinity;
  const max = Math.max(x, y, z, w);
  if (max !== max) return Number.NaN;
  if (max === 0) return 0;
  let sum = 0;
  let compensation = 0;
  let n = x / max;
  let summand = n * n - compensation;
  let next = sum + summand;
  compensation = next - sum - summand;
  sum = next;
  n = y / max;
  summand = n * n - compensation;
  next = sum + summand;
  compensation = next - sum - summand;
  sum = next;
  n = z / max;
  summand = n * n - compensation;
  next = sum + summand;
  compensation = next - sum - summand;
  sum = next;
  n = w / max;
  summand = n * n - compensation;
  sum += summand;
  return Math.sqrt(sum) * max;
};
