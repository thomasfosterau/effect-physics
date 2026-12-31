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
  const firstQuotient = contact.length / 2;
  const secondQuotient = contact.width / 2;
  const meanKPa = contact.force / (Math.PI * firstQuotient * secondQuotient) / 1000;
  const sx = Math.sin(sh) * slip;
  const sz = Math.cos(sh) * slip;
  const x0 = contact.x - sx;
  const z0 = contact.z - sz;
  // The box round the swept ellipse.
  const ex = Math.sqrt((firstQuotient * fx) ** 2 + (secondQuotient * fz) ** 2);
  const ez = Math.sqrt((firstQuotient * fz) ** 2 + (secondQuotient * fx) ** 2);
  const { cell, columns, originX, originZ } = imprint;
  const col0 = Math.max(0, Math.floor((Math.min(contact.x, x0) - ex - originX) / cell));
  const col1 = Math.min(columns - 1, Math.ceil((Math.max(contact.x, x0) + ex - originX) / cell));
  const row0 = Math.max(0, Math.floor((Math.min(contact.z, z0) - ez - originZ) / cell));
  const row1 = Math.min(
    imprint.rows - 1,
    Math.ceil((Math.max(contact.z, z0) + ez - originZ) / cell),
  );
  if (col0 > col1 || row0 > row1) return false;
  const data = imprint.data;
  const slide = slip / Math.max(contact.length, 0.05);
  const slip2 = slip * slip;
  const { yieldKPa, sinkMm, maxDepthMm, crumble, turf } = soil;
  const pierceScale = studs * 0.02 * (0.3 + 0.7 * crumble);
  let touched = false;
  for (let row = row0; row <= row1; row++) {
    const sum = originZ + (row + 0.5) * cell;
    for (let col = col0; col <= col1; col++) {
      const xCoord = originX + (col + 0.5) * cell;
      // Nearest point of the slide's path, then the patch around it.
      let ox = xCoord - x0;
      let oz = sum - z0;
      if (slip > 0) {
        let time = (ox * sx + oz * sz) / slip2;
        time = time < 0 ? 0 : time > 1 ? 1 : time;
        ox -= sx * time;
        oz -= sz * time;
      }
      const quotient = (ox * fx + oz * fz) / firstQuotient;
      const vCoord = (ox * fz - oz * fx) / secondQuotient;
      const r2 = quotient * quotient + vCoord * vCoord;
      if (r2 >= 1) continue;
      const firstProduct = (row * columns + col) * CHANNELS;
      const rough = data[firstProduct + ROUGH];
      const secondProduct = 2 * meanKPa * (1 - r2);
      // Broken ground bears less.
      const stress = secondProduct / (yieldKPa * (1 - 0.45 * rough));
      // Past the yield it gives at once; below it, load after load still
      // fatigues the crust, steeply with the stress.
      const excess = stress > 1 ? stress - 1 : 0;
      const sub = stress < 1 ? stress : 1;
      const fatigue = 0.02 * sub * sub * sub;
      const dent = data[firstProduct + DENT];
      data[firstProduct + DENT] = Math.min(
        maxDepthMm,
        dent + sinkMm * (excess + 0.3 * fatigue) * (1 + rough) * (1 - dent / maxDepthMm),
      );
      const front = quotient > -0.1 ? 1 : 0.3;
      const pierce = pierceScale * sub;
      data[firstProduct + ROUGH] = Math.min(
        1,
        rough +
          (crumble * (0.08 * excess + fatigue) + pierce) * (0.6 + rough * crumble) +
          twist * 0.05 * front * crumble,
      );
      const smear = Math.min(1, slide * 0.7 + twist * 0.25 * front);
      data[firstProduct + SCRAPE] = Math.min(1, data[firstProduct + SCRAPE] + smear * 0.5);
      data[firstProduct + BARE] = Math.min(
        1,
        data[firstProduct + BARE] +
          turf * (smear * 0.35 + 0.04 * excess + 0.5 * fatigue + pierce * 0.5),
      );
      touched = true;
    }
  }
  if (touched) imprint.version++;
  return touched;
};

const at = (imprint: Imprint, col: number, row: number, channel: number) => {
  const firstDifference = col < 0 ? 0 : col >= imprint.columns ? imprint.columns - 1 : col;
  const secondDifference = row < 0 ? 0 : row >= imprint.rows ? imprint.rows - 1 : row;
  return imprint.data[(secondDifference * imprint.columns + firstDifference) * CHANNELS + channel];
};

/** One channel at (x, z), bilinearly filtered between cell centres. */
export const channelAt = (
  imprint: Imprint,
  xCoord: number,
  zCoord: number,
  channel: number,
): number => {
  const fx = (xCoord - imprint.originX) / imprint.cell - 0.5;
  const fz = (zCoord - imprint.originZ) / imprint.cell - 0.5;
  const firstWhole = Math.floor(fx);
  const secondWhole = Math.floor(fz);
  const tx = fx - firstWhole;
  const tz = fz - secondWhole;
  const top =
    at(imprint, firstWhole, secondWhole, channel) * (1 - tx) +
    at(imprint, firstWhole + 1, secondWhole, channel) * tx;
  const bottom =
    at(imprint, firstWhole, secondWhole + 1, channel) * (1 - tx) +
    at(imprint, firstWhole + 1, secondWhole + 1, channel) * tx;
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
  xCoord: number,
  zCoord: number,
  radius = 0,
): T => {
  const inside =
    xCoord >= imprint.originX &&
    zCoord >= imprint.originZ &&
    xCoord <= imprint.originX + imprint.columns * imprint.cell &&
    zCoord <= imprint.originZ + imprint.rows * imprint.cell;
  if (!inside) {
    for (let position = 0; position < SAMPLE; position++) out[position] = 0;
    return out;
  }
  const largest = Math.max(radius, imprint.cell * 0.5);
  for (let ch = 0; ch < CHANNELS; ch++)
    out[ch] =
      (channelAt(imprint, xCoord, zCoord, ch) +
        channelAt(imprint, xCoord + largest, zCoord, ch) +
        channelAt(imprint, xCoord - largest, zCoord, ch) +
        channelAt(imprint, xCoord, zCoord + largest, ch) +
        channelAt(imprint, xCoord, zCoord - largest, ch)) /
      5;
  // A dent is a hollow: the surface is lower where it is deeper (mm to m).
  out[4] =
    -(
      channelAt(imprint, xCoord + largest, zCoord, DENT) -
      channelAt(imprint, xCoord - largest, zCoord, DENT)
    ) /
    (2000 * largest);
  out[5] =
    -(
      channelAt(imprint, xCoord, zCoord + largest, DENT) -
      channelAt(imprint, xCoord, zCoord - largest, DENT)
    ) /
    (2000 * largest);
  return out;
};

/**
 * The ground settling: rolling or a night's rest presses dents back
 * towards flat (`flatten` of their depth), and loose crumbs are swept away
 * (`sweep` of the rough). Scrapes and bare turf stay.
 */
export const settle = (imprint: Imprint, flatten: number, sweep: number): Imprint => {
  const data = imprint.data;
  for (let index = 0; index < data.length; index += CHANNELS) {
    data[index + DENT] = data[index + DENT] * (1 - flatten);
    data[index + ROUGH] = data[index + ROUGH] * (1 - sweep);
  }
  imprint.version++;
  return imprint;
};
