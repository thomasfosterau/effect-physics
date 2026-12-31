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
      const nextValue = next();
      return nextValue < 0.02 ? 0 : (next() - 0.5) * 2 ** Math.floor(nextValue * 80 - 40);
    };
    for (let index = 0; index < 200_000; index++) {
      const first = value();
      const second = value();
      const third = value();
      const distance = value();
      assert.isTrue(Object.is(hypot3(first, second, third), Math.hypot(first, second, third)));
      assert.isTrue(
        Object.is(
          hypot4(first, second, third, distance),
          Math.hypot(first, second, third, distance),
        ),
      );
    }
  });

  it("matches Math.hypot at zeros, infinities, NaN and the ends of the range", () => {
    const special = [0, -0, 1, -1, Infinity, -Infinity, Number.NaN, 1e308, 5e-324, 2 ** -1074];
    for (const amount of special)
      for (const bound of special)
        for (const code of special) {
          assert.isTrue(Object.is(hypot3(amount, bound, code), Math.hypot(amount, bound, code)));
          assert.isTrue(
            Object.is(
              hypot4(amount, bound, code, -amount),
              Math.hypot(amount, bound, code, -amount),
            ),
          );
        }
  });
});
