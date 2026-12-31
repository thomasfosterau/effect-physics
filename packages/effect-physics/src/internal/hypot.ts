/**
 * `Math.hypot` for three and four numbers, computed exactly as V8 computes it
 * (each value over the largest, squares summed with Kahan compensation), so
 * results match it bit for bit. V8 doesn't inline the variadic builtin: a
 * call allocates and costs about three times as much.
 */

/** `Math.hypot(a, b, c)`, bit for bit. */
export const hypot3 = (first: number, second: number, third: number): number => {
  const magnitude = Math.abs(first);
  const yCoord = Math.abs(second);
  const zCoord = Math.abs(third);
  // An infinite value wins over NaN; `Math.max` is NaN when any value is.
  if (magnitude === Infinity || yCoord === Infinity || zCoord === Infinity) return Infinity;
  const max = Math.max(magnitude, yCoord, zCoord);
  if (max !== max) return Number.NaN;
  if (max === 0) return 0;
  let sum = 0;
  let compensation = 0;
  let quotient = magnitude / max;
  let summand = quotient * quotient - compensation;
  let next = sum + summand;
  compensation = next - sum - summand;
  sum = next;
  quotient = yCoord / max;
  summand = quotient * quotient - compensation;
  next = sum + summand;
  compensation = next - sum - summand;
  sum = next;
  quotient = zCoord / max;
  summand = quotient * quotient - compensation;
  sum += summand;
  return Math.sqrt(sum) * max;
};

/** `Math.hypot(a, b, c, d)`, bit for bit. */
export const hypot4 = (first: number, second: number, third: number, distance: number): number => {
  const magnitude = Math.abs(first);
  const yCoord = Math.abs(second);
  const zCoord = Math.abs(third);
  const wCoord = Math.abs(distance);
  if (magnitude === Infinity || yCoord === Infinity || zCoord === Infinity || wCoord === Infinity)
    return Infinity;
  const max = Math.max(magnitude, yCoord, zCoord, wCoord);
  if (max !== max) return Number.NaN;
  if (max === 0) return 0;
  let sum = 0;
  let compensation = 0;
  let quotient = magnitude / max;
  let summand = quotient * quotient - compensation;
  let next = sum + summand;
  compensation = next - sum - summand;
  sum = next;
  quotient = yCoord / max;
  summand = quotient * quotient - compensation;
  next = sum + summand;
  compensation = next - sum - summand;
  sum = next;
  quotient = zCoord / max;
  summand = quotient * quotient - compensation;
  next = sum + summand;
  compensation = next - sum - summand;
  sum = next;
  quotient = wCoord / max;
  summand = quotient * quotient - compensation;
  sum += summand;
  return Math.sqrt(sum) * max;
};
