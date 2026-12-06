import { assert, describe, it } from "@effect/vitest";
import { hypot3, hypot4 } from "../src/internal/hypot.ts";

// The kernels replace `Math.hypot`, so they must agree with it to the bit,
// across magnitudes and at the special values.
describe("hypot", () => {
  it("matches Math.hypot bit for bit", () => {
    let seed = 7;
    const next = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const value = () => {
      const r = next();
      return r < 0.02 ? 0 : (next() - 0.5) * 2 ** Math.floor(r * 80 - 40);
    };
    for (let i = 0; i < 200_000; i++) {
      const a = value();
      const b = value();
      const c = value();
      const d = value();
      assert.isTrue(Object.is(hypot3(a, b, c), Math.hypot(a, b, c)));
      assert.isTrue(Object.is(hypot4(a, b, c, d), Math.hypot(a, b, c, d)));
    }
  });

  it("matches Math.hypot at zeros, infinities, NaN and the ends of the range", () => {
    const special = [0, -0, 1, -1, Infinity, -Infinity, Number.NaN, 1e308, 5e-324, 2 ** -1074];
    for (const a of special)
      for (const b of special)
        for (const c of special) {
          assert.isTrue(Object.is(hypot3(a, b, c), Math.hypot(a, b, c)));
          assert.isTrue(Object.is(hypot4(a, b, c, -a), Math.hypot(a, b, c, -a)));
        }
  });
});
