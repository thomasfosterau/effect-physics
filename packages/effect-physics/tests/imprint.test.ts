import { assert, describe, it } from "@effect/vitest";
import * as Imprint from "../src/Imprint.ts";

const grid = () =>
  Imprint.make({ columns: 64, rows: 64, cell: 0.02, originX: -0.64, originZ: -0.64 });
const DRY: Imprint.Soil = { yieldKPa: 500, sinkMm: 0.5, maxDepthMm: 30, crumble: 1, turf: 0.3 };
const DAMP: Imprint.Soil = { yieldKPa: 200, sinkMm: 1.5, maxDepthMm: 30, crumble: 0.15, turf: 0.3 };
const BOOT: Imprint.Contact = {
  x: 0,
  z: 0,
  heading: 0,
  length: 0.29,
  width: 0.105,
  force: 5000,
  studs: 1,
};

const max = (imp: Imprint.Imprint, ch: number) => {
  let size = 0;
  for (let index = ch; index < imp.data.length; index += Imprint.CHANNELS)
    size = Math.max(size, imp.data[index]);
  return size;
};

describe("stamp", () => {
  it("dents soft ground deeper, and dry ground crumbles more", () => {
    const dry = grid();
    const damp = grid();
    for (let position = 0; position < 20; position++) {
      Imprint.stamp(dry, BOOT, DRY);
      Imprint.stamp(damp, BOOT, DAMP);
    }
    assert.isAbove(max(damp, Imprint.DENT), max(dry, Imprint.DENT) * 2);
    assert.isAbove(max(dry, Imprint.ROUGH), max(damp, Imprint.ROUGH));
  });

  it("never digs deeper than the soil's limit", () => {
    const imp = grid();
    for (let position = 0; position < 2000; position++)
      Imprint.stamp(imp, { ...BOOT, force: 20000 }, DAMP);
    assert.isAtMost(max(imp, Imprint.DENT), DAMP.maxDepthMm);
  });

  it("only scrapes where the contact slid, along its slide", () => {
    const imp = grid();
    Imprint.stamp(imp, { ...BOOT, force: 500, studs: 0, slip: 0.3, slipHeading: 0 }, DRY);
    assert.isAbove(Imprint.channelAt(imp, 0, -0.2, Imprint.SCRAPE), 0.05);
    assert.strictEqual(Imprint.channelAt(imp, 0.2, 0, Imprint.SCRAPE), 0);
  });

  it("ignores a contact off the grid", () => {
    const imp = grid();
    assert.isFalse(Imprint.stamp(imp, { ...BOOT, x: 5 }, DRY));
    assert.strictEqual(imp.version, 0);
  });
});

describe("sample", () => {
  it("finds the slope down into a hollow", () => {
    const imp = grid();
    for (let position = 0; position < 10; position++) Imprint.stamp(imp, BOOT, DAMP);
    const out = Imprint.sample(new Float64Array(Imprint.SAMPLE), imp, -0.04, 0, 0.02);
    assert.isAbove(out[Imprint.DENT], 0.5);
    // Deeper towards +x: the ground falls that way.
    assert.isBelow(out[4], 0);
  });

  it("is flat outside the grid", () => {
    const out = Imprint.sample([1, 1, 1, 1, 1, 1], grid(), 3, 3);
    assert.deepStrictEqual(out, [0, 0, 0, 0, 0, 0]);
  });
});

describe("settle", () => {
  it("flattens dents and sweeps crumbs but keeps scrapes", () => {
    const imp = grid();
    Imprint.stamp(imp, { ...BOOT, slip: 0.1 }, DAMP);
    const scrape = max(imp, Imprint.SCRAPE);
    const dent = max(imp, Imprint.DENT);
    Imprint.settle(imp, 0.5, 1);
    assert.closeTo(max(imp, Imprint.DENT), dent / 2, 1e-6);
    assert.strictEqual(max(imp, Imprint.ROUGH), 0);
    assert.strictEqual(max(imp, Imprint.SCRAPE), scrape);
  });
});
