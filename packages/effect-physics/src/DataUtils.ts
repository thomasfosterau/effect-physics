/** Half-float (16-bit) conversion, for rgba16float textures and read-backs. */
const f32 = new Float32Array(1);
const u32 = new Uint32Array(f32.buffer);

/** `value` as half float bits, truncated (as three.js did), clamped to ±65504. */
export const toHalfFloat = (value: number): number => {
  f32[0] = Math.max(-65504, Math.min(65504, value));
  const u32Entry = u32[0];
  const sign = (u32Entry >>> 16) & 0x8000;
  const exp = (u32Entry >>> 23) & 0xff;
  let mant = u32Entry & 0x7fffff;
  if (exp === 0xff) return sign | 0x7c00 | (mant ? 0x200 : 0); // Inf or NaN
  const sum = exp - 127 + 15;
  if (sum >= 0x1f) return sign | 0x7c00; // too big: infinity
  if (sum <= 0) {
    if (sum < -10) return sign; // too small: zero
    mant |= 0x800000;
    return sign | (mant >>> (14 - sum));
  }
  return sign | (sum << 10) | (mant >>> 13);
};

/** The value of half float bits `h`. */
export const fromHalfFloat = (h: number): number => {
  const sign = h & 0x8000 ? -1 : 1;
  const exp = (h >>> 10) & 0x1f;
  const mant = h & 0x3ff;
  if (exp === 0) return sign * Math.pow(2, -14) * (mant / 1024);
  if (exp === 0x1f) return mant ? NaN : sign * Infinity;
  return sign * Math.pow(2, exp - 15) * (1 + mant / 1024);
};
