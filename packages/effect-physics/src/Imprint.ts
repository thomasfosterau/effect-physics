/**
 * Ground that keeps the marks of what pressed on it: a grid of cells, each
 * recording how far it has been pushed in and how broken its surface is.
 * A contact pressing harder than the soil bears sinks a dent; repeated
 * loads below that fatigue and crumble the crust; sliding and twisting
 * scrape the top and wear the turf off. Damage builds up and never heals
 * by itself (`settle` models rolling or a night's rest).
 */
import type { Floats } from "./Floats.ts";

/** Channel offsets within a cell: dent depth (mm), rough, bare, scrape (each 0–1). */
export const DENT = 0;
export const ROUGH = 1;
export const BARE = 2;
export const SCRAPE = 3;
/** Floats per cell. */
export const CHANNELS = 4;

/**
 * A grid over the ground plane (x, z). Cells are square, `cell` metres; rows
 * run along +z from `originZ`, columns along +x from `originX`; `data` holds
 * `CHANNELS` floats per cell, row by row.
 */
export interface Imprint {
  readonly columns: number;
  readonly rows: number;
  readonly cell: number;
  readonly originX: number;
  readonly originZ: number;
  readonly data: Float32Array<ArrayBuffer>;
  /** Goes up each time the marks change, for whoever uploads or caches them. */
  version: number;
}

export const make = (opts: {
  readonly columns: number;
  readonly rows: number;
  readonly cell: number;
  readonly originX: number;
  readonly originZ: number;
}): Imprint => ({
  columns: opts.columns,
  rows: opts.rows,
  cell: opts.cell,
  originX: opts.originX,
  originZ: opts.originZ,
  data: new Float32Array(opts.columns * opts.rows * CHANNELS),
  version: 0,
});

export const clear = (imprint: Imprint): Imprint => {
  imprint.data.fill(0);
  imprint.version++;
  return imprint;
};

/** Copies `from`'s marks into `to` (the same size of grid). */
export const copy = (to: Imprint, from: Imprint): Imprint => {
  to.data.set(from.data);
  to.version++;
  return to;
};

/** How the ground takes a load. */
export interface Soil {
  /** Pressure it bears before it starts to give, kPa. */
  readonly yieldKPa: number;
  /** Millimetres of sinkage per unit of excess stress, on fresh ground. */
  readonly sinkMm: number;
  /** The deepest a hole gets, mm. */
  readonly maxDepthMm: number;
  /** 0–1: how readily a crushed top turns to loose crumbs (dry ground crumbles, damp ground squashes). */
  readonly crumble: number;
  /** 0–1: grass cover there is to wear off. */
  readonly turf: number;
}

/** Something pressing on the ground: an elliptical patch. */
export interface Contact {
  /** Middle of the patch. */
  readonly x: number;
  readonly z: number;
  /** Direction of the patch's long axis, `atan2(dx, dz)`. */
  readonly heading: number;
  /** Full length and width of the patch, metres. */
  readonly length: number;
  readonly width: number;
  /** Peak force pressing down, newtons. */
  readonly force: number;
  /** Metres it slid while pressing (ending at x, z), along `slipHeading` or else `heading`. */
  readonly slip?: number;
  readonly slipHeading?: number;
  /** Radians it turned on the spot (a pivot on the front of the patch). */
  readonly twist?: number;
  /** 0–1: studs or spikes punching the crust. */
  readonly studs?: number;
}

/**
 * Presses `contact` into the ground. The pressure under the patch is a
 * paraboloid peaking at twice the mean; a slide sweeps the patch along its
 * way. Returns whether any cell changed.
 */
export const stamp = (imprint: Imprint, contact: Contact, soil: Soil): boolean => {
  const slip = contact.slip ?? 0;
  const twist = Math.abs(contact.twist ?? 0);
  const studs = contact.studs ?? 0;
  const sh = contact.slipHeading ?? contact.heading;
  const fx = Math.sin(contact.heading);
  const fz = Math.cos(contact.heading);
  const a = contact.length / 2;
  const b = contact.width / 2;
  const meanKPa = contact.force / (Math.PI * a * b) / 1000;
  const sx = Math.sin(sh) * slip;
  const sz = Math.cos(sh) * slip;
  const x0 = contact.x - sx;
  const z0 = contact.z - sz;
  // The box round the swept ellipse.
  const ex = Math.sqrt((a * fx) ** 2 + (b * fz) ** 2);
  const ez = Math.sqrt((a * fz) ** 2 + (b * fx) ** 2);
  const { cell, columns, originX, originZ } = imprint;
  const col0 = Math.max(0, Math.floor((Math.min(contact.x, x0) - ex - originX) / cell));
  const col1 = Math.min(columns - 1, Math.ceil((Math.max(contact.x, x0) + ex - originX) / cell));
  const row0 = Math.max(0, Math.floor((Math.min(contact.z, z0) - ez - originZ) / cell));
  const row1 = Math.min(
    imprint.rows - 1,
    Math.ceil((Math.max(contact.z, z0) + ez - originZ) / cell),
  );
  if (col0 > col1 || row0 > row1) return false;
  const d = imprint.data;
  const slide = slip / Math.max(contact.length, 0.05);
  const slip2 = slip * slip;
  const { yieldKPa, sinkMm, maxDepthMm, crumble, turf } = soil;
  const pierceScale = studs * 0.02 * (0.3 + 0.7 * crumble);
  let touched = false;
  for (let row = row0; row <= row1; row++) {
    const z = originZ + (row + 0.5) * cell;
    for (let col = col0; col <= col1; col++) {
      const x = originX + (col + 0.5) * cell;
      // Nearest point of the slide's path, then the patch around it.
      let ox = x - x0;
      let oz = z - z0;
      if (slip > 0) {
        let t = (ox * sx + oz * sz) / slip2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        ox -= sx * t;
        oz -= sz * t;
      }
      const u = (ox * fx + oz * fz) / a;
      const v = (ox * fz - oz * fx) / b;
      const r2 = u * u + v * v;
      if (r2 >= 1) continue;
      const i = (row * columns + col) * CHANNELS;
      const rough = d[i + ROUGH];
      const p = 2 * meanKPa * (1 - r2);
      // Broken ground bears less.
      const stress = p / (yieldKPa * (1 - 0.45 * rough));
      // Past the yield it gives at once; below it, load after load still
      // fatigues the crust, steeply with the stress.
      const excess = stress > 1 ? stress - 1 : 0;
      const sub = stress < 1 ? stress : 1;
      const fatigue = 0.02 * sub * sub * sub;
      const dent = d[i + DENT];
      d[i + DENT] = Math.min(
        maxDepthMm,
        dent + sinkMm * (excess + 0.3 * fatigue) * (1 + rough) * (1 - dent / maxDepthMm),
      );
      const front = u > -0.1 ? 1 : 0.3;
      const pierce = pierceScale * sub;
      d[i + ROUGH] = Math.min(
        1,
        rough +
          (crumble * (0.08 * excess + fatigue) + pierce) * (0.6 + rough * crumble) +
          twist * 0.05 * front * crumble,
      );
      const smear = Math.min(1, slide * 0.7 + twist * 0.25 * front);
      d[i + SCRAPE] = Math.min(1, d[i + SCRAPE] + smear * 0.5);
      d[i + BARE] = Math.min(
        1,
        d[i + BARE] + turf * (smear * 0.35 + 0.04 * excess + 0.5 * fatigue + pierce * 0.5),
      );
      touched = true;
    }
  }
  if (touched) imprint.version++;
  return touched;
};

const at = (imprint: Imprint, col: number, row: number, channel: number) => {
  const c = col < 0 ? 0 : col >= imprint.columns ? imprint.columns - 1 : col;
  const r = row < 0 ? 0 : row >= imprint.rows ? imprint.rows - 1 : row;
  return imprint.data[(r * imprint.columns + c) * CHANNELS + channel];
};

/** One channel at (x, z), bilinearly filtered between cell centres. */
export const channelAt = (imprint: Imprint, x: number, z: number, channel: number): number => {
  const fx = (x - imprint.originX) / imprint.cell - 0.5;
  const fz = (z - imprint.originZ) / imprint.cell - 0.5;
  const c = Math.floor(fx);
  const r = Math.floor(fz);
  const tx = fx - c;
  const tz = fz - r;
  const top = at(imprint, c, r, channel) * (1 - tx) + at(imprint, c + 1, r, channel) * tx;
  const bottom =
    at(imprint, c, r + 1, channel) * (1 - tx) + at(imprint, c + 1, r + 1, channel) * tx;
  return top * (1 - tz) + bottom * tz;
};

/** Floats `sample` writes: dent, rough, bare, scrape, then the slope (rise per metre) along x and z. */
export const SAMPLE = 6;

/**
 * The ground under a patch of `radius` round (x, z): each channel averaged
 * over five taps, and the slope of the dented surface across the patch.
 * Writes zeros outside the grid. Returns `out`.
 */
export const sample = <T extends Floats>(
  out: T,
  imprint: Imprint,
  x: number,
  z: number,
  radius = 0,
): T => {
  const inside =
    x >= imprint.originX &&
    z >= imprint.originZ &&
    x <= imprint.originX + imprint.columns * imprint.cell &&
    z <= imprint.originZ + imprint.rows * imprint.cell;
  if (!inside) {
    for (let k = 0; k < SAMPLE; k++) out[k] = 0;
    return out;
  }
  const r = Math.max(radius, imprint.cell * 0.5);
  for (let ch = 0; ch < CHANNELS; ch++)
    out[ch] =
      (channelAt(imprint, x, z, ch) +
        channelAt(imprint, x + r, z, ch) +
        channelAt(imprint, x - r, z, ch) +
        channelAt(imprint, x, z + r, ch) +
        channelAt(imprint, x, z - r, ch)) /
      5;
  // A dent is a hollow: the surface is lower where it is deeper (mm to m).
  out[4] = -(channelAt(imprint, x + r, z, DENT) - channelAt(imprint, x - r, z, DENT)) / (2000 * r);
  out[5] = -(channelAt(imprint, x, z + r, DENT) - channelAt(imprint, x, z - r, DENT)) / (2000 * r);
  return out;
};

/**
 * The ground settling: rolling or a night's rest presses dents back
 * towards flat (`flatten` of their depth), and loose crumbs are swept away
 * (`sweep` of the rough). Scrapes and bare turf stay.
 */
export const settle = (imprint: Imprint, flatten: number, sweep: number): Imprint => {
  const d = imprint.data;
  for (let i = 0; i < d.length; i += CHANNELS) {
    d[i + DENT] = d[i + DENT] * (1 - flatten);
    d[i + ROUGH] = d[i + ROUGH] * (1 - sweep);
  }
  imprint.version++;
  return imprint;
};
