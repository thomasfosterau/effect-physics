/**
 * Colours, as three.js's `Color`, laid out `[r, g, b]` in linear-light sRGB
 * (the space lighting is done in). Hex numbers, CSS strings and HSL are
 * read and written as sRGB unless a colour space is given.
 */
import * as HashMap from "effect/HashMap";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import {
  alloc,
  type Floats,
  type Precision,
  equals as equalsN,
  type ReadonlyFloats,
} from "./Floats.ts";
import { clamp, euclideanModulo } from "./MathUtils.ts";

/** Three numbers, r, g and b, linear, usually 0–1. */
export type Color = Floats;

/** A colour as an immutable record of linear channels, for APIs, messages and saves. */
export const Record = Schema.Struct({ r: Schema.Finite, g: Schema.Finite, b: Schema.Finite });

/** A colour as an immutable record of linear channels, for APIs, messages and saves. */
export type Record = typeof Record.Type;

export const SRGBColorSpace = "srgb";
export const LinearSRGBColorSpace = "srgb-linear";
export const NoColorSpace = "";

/** How channel values given to or read from a colour are encoded. */
export type ColorSpace = typeof SRGBColorSpace | typeof LinearSRGBColorSpace | typeof NoColorSpace;

/** One sRGB-encoded channel (0–1) to linear light. */
export const srgbToLinear = (c: number): number =>
  c < 0.04045 ? c * 0.0773993808 : Math.pow(c * 0.9478672986 + 0.0521327014, 2.4);

/** One linear channel (0–1) to sRGB encoding. */
export const linearToSrgb = (c: number): number =>
  c < 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 0.41666) - 0.055;

const NAMED = HashMap.make(
  ["black", 0x000000],
  ["white", 0xffffff],
  ["red", 0xff0000],
  ["green", 0x008000],
  ["lime", 0x00ff00],
  ["blue", 0x0000ff],
  ["yellow", 0xffff00],
  ["cyan", 0x00ffff],
  ["magenta", 0xff00ff],
  ["grey", 0x808080],
  ["gray", 0x808080],
  ["silver", 0xc0c0c0],
  ["orange", 0xffa500],
  ["navy", 0x000080],
  ["maroon", 0x800000],
  ["purple", 0x800080],
  ["teal", 0x008080],
  ["olive", 0x808000],
  ["brown", 0xa52a2a],
  ["gold", 0xffd700],
  ["pink", 0xffc0cb],
  ["skyblue", 0x87ceeb],
);

/** A new colour from linear channels, white unless given (`f64` unless stated). */
export const make = (r = 1, g = 1, b = 1, precision: Precision = "f64"): Color =>
  set(alloc(3, precision), r, g, b);

export const clone = (c: ReadonlyFloats): Color => make(c[0], c[1], c[2]);

/** Sets the linear channels. */
export const set = (out: Color, r: number, g: number, b: number): Color => {
  out[0] = r;
  out[1] = g;
  out[2] = b;
  return out;
};

export const setScalar = (out: Color, s: number): Color => set(out, s, s, s);

export const copy = (out: Color, c: ReadonlyFloats): Color => set(out, c[0], c[1], c[2]);

export const fromArray = (out: Color, array: ReadonlyFloats, offset = 0): Color =>
  set(out, array[offset], array[offset + 1], array[offset + 2]);

export const toArray = <A extends Floats>(c: ReadonlyFloats, array: A, offset = 0): A => {
  array[offset] = c[0];
  array[offset + 1] = c[1];
  array[offset + 2] = c[2];
  return array;
};

export const toRecord = (c: ReadonlyFloats): Record => ({ r: c[0], g: c[1], b: c[2] });

export const fromRecord = (out: Color, r: Record): Color => set(out, r.r, r.g, r.b);

/** Channels 0–1, linear unless `colorSpace` says sRGB. */
export const setRGB = (
  out: Color,
  r: number,
  g: number,
  b: number,
  colorSpace: ColorSpace = LinearSRGBColorSpace,
): Color =>
  colorSpace === SRGBColorSpace
    ? set(out, srgbToLinear(r), srgbToLinear(g), srgbToLinear(b))
    : set(out, r, g, b);

/** An sRGB hex number such as `0xff8800`. */
export const setHex = (out: Color, hex: number, colorSpace: ColorSpace = SRGBColorSpace): Color => {
  const h = Math.floor(hex);
  return setRGB(out, ((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255, colorSpace);
};

const hue2rgb = (p: number, q: number, t0: number) => {
  const t = t0 < 0 ? t0 + 1 : t0 > 1 ? t0 - 1 : t0;
  if (t < 1 / 6) return p + (q - p) * 6 * t;
  if (t < 1 / 2) return q;
  if (t < 2 / 3) return p + (q - p) * 6 * (2 / 3 - t);
  return p;
};

/** Hue, saturation and lightness, 0–1 each, of the channels in `colorSpace` (linear unless stated, as three.js). */
export const setHSL = (
  out: Color,
  h0: number,
  s0: number,
  l0: number,
  colorSpace: ColorSpace = LinearSRGBColorSpace,
): Color => {
  const h = euclideanModulo(h0, 1);
  const s = clamp(s0, 0, 1);
  const l = clamp(l0, 0, 1);
  if (s === 0) return setRGB(out, l, l, l, colorSpace);
  const p = l <= 0.5 ? l * (1 + s) : l + s - l * s;
  const q = 2 * l - p;
  return setRGB(
    out,
    hue2rgb(q, p, h + 1 / 3),
    hue2rgb(q, p, h),
    hue2rgb(q, p, h - 1 / 3),
    colorSpace,
  );
};

/**
 * Parses `"#rgb"`, `"#rrggbb"`, `"rgb(…)"`, `"hsl(…)"` or a common colour
 * name into `out`. Returns false, leaving `out` as it was, for anything else.
 */
export const setStyle = (
  out: Color,
  style: string,
  colorSpace: ColorSpace = SRGBColorSpace,
): boolean => {
  const s = style.trim();
  const fn = /^(\w+)\(([^)]*)\)$/.exec(s);
  if (fn) {
    const [a = "0", b = "0", c = "0"] = fn[2].split(/[\s,/]+/).filter(Boolean);
    const num = (p: string, scale: number) =>
      p.endsWith("%") ? parseFloat(p) / 100 : parseFloat(p) / scale;
    const name = fn[1];
    if (name === "rgb" || name === "rgba") {
      setRGB(
        out,
        Math.min(1, num(a, 255)),
        Math.min(1, num(b, 255)),
        Math.min(1, num(c, 255)),
        colorSpace,
      );
      return true;
    }
    if (name === "hsl" || name === "hsla") {
      setHSL(out, parseFloat(a) / 360, num(b, 100), num(c, 100), colorSpace);
      return true;
    }
    return false;
  }
  const hex = /^#([A-Fa-f\d]+)$/.exec(s);
  if (hex) {
    const h = hex[1];
    if (h.length === 3) {
      setRGB(
        out,
        parseInt(h[0], 16) / 15,
        parseInt(h[1], 16) / 15,
        parseInt(h[2], 16) / 15,
        colorSpace,
      );
      return true;
    }
    if (h.length === 6 || h.length === 8) {
      setHex(out, parseInt(h.slice(0, 6), 16), colorSpace);
      return true;
    }
    return false;
  }
  return Option.match(HashMap.get(NAMED, s.toLowerCase()), {
    onNone: () => false,
    onSome: (named) => {
      setHex(out, named, colorSpace);
      return true;
    },
  });
};

/** The channels encoded in `colorSpace` (linear unless stated), written as `[r, g, b]`. */
export const getRGB = (
  out: Floats,
  c: ReadonlyFloats,
  colorSpace: ColorSpace = LinearSRGBColorSpace,
): Floats =>
  colorSpace === SRGBColorSpace
    ? set(out, linearToSrgb(c[0]), linearToSrgb(c[1]), linearToSrgb(c[2]))
    : set(out, c[0], c[1], c[2]);

const _rgb = new Float64Array(3);

/** As a hex number, sRGB unless stated. */
export const getHex = (c: ReadonlyFloats, colorSpace: ColorSpace = SRGBColorSpace): number => {
  getRGB(_rgb, c, colorSpace);
  return (
    (Math.round(clamp(_rgb[0] * 255, 0, 255)) << 16) |
    (Math.round(clamp(_rgb[1] * 255, 0, 255)) << 8) |
    Math.round(clamp(_rgb[2] * 255, 0, 255))
  );
};

/** As six hex digits, such as `"ff8800"`. */
export const getHexString = (c: ReadonlyFloats, colorSpace: ColorSpace = SRGBColorSpace): string =>
  getHex(c, colorSpace).toString(16).padStart(6, "0");

/** As a CSS `rgb(…)` string, sRGB unless stated. */
export const getStyle = (c: ReadonlyFloats, colorSpace: ColorSpace = SRGBColorSpace): string => {
  getRGB(_rgb, c, colorSpace);
  return `rgb(${Math.round(_rgb[0] * 255)},${Math.round(_rgb[1] * 255)},${Math.round(_rgb[2] * 255)})`;
};

/** Hue, saturation and lightness (0–1 each) of the channels in `colorSpace`, written as `[h, s, l]`. */
export const getHSL = (
  out: Floats,
  c: ReadonlyFloats,
  colorSpace: ColorSpace = LinearSRGBColorSpace,
): Floats => {
  getRGB(_rgb, c, colorSpace);
  const r = _rgb[0],
    g = _rgb[1],
    b = _rgb[2];
  const hi = Math.max(r, g, b);
  const lo = Math.min(r, g, b);
  const l = (lo + hi) / 2;
  if (lo === hi) return set(out, 0, 0, l);
  const delta = hi - lo;
  const s = l <= 0.5 ? delta / (hi + lo) : delta / (2 - hi - lo);
  const h =
    hi === r
      ? (g - b) / delta + (g < b ? 6 : 0)
      : hi === g
        ? (b - r) / delta + 2
        : (r - g) / delta + 4;
  return set(out, h / 6, s, l);
};

const _hsl = new Float64Array(3);
const _hsl2 = new Float64Array(3);

/** `c` with its hue, saturation and lightness shifted. */
export const offsetHSL = (
  out: Color,
  c: ReadonlyFloats,
  h: number,
  s: number,
  l: number,
): Color => {
  getHSL(_hsl, c);
  return setHSL(out, _hsl[0] + h, _hsl[1] + s, _hsl[2] + l);
};

/** Linear-light `c` converted to sRGB-encoded channels. */
export const convertLinearToSRGB = (out: Color, c: ReadonlyFloats): Color =>
  set(out, linearToSrgb(c[0]), linearToSrgb(c[1]), linearToSrgb(c[2]));

/** sRGB-encoded `c` converted to linear-light channels. */
export const convertSRGBToLinear = (out: Color, c: ReadonlyFloats): Color =>
  set(out, srgbToLinear(c[0]), srgbToLinear(c[1]), srgbToLinear(c[2]));

export const add = (out: Color, a: ReadonlyFloats, b: ReadonlyFloats): Color =>
  set(out, a[0] + b[0], a[1] + b[1], a[2] + b[2]);

export const addScalar = (out: Color, c: ReadonlyFloats, s: number): Color =>
  set(out, c[0] + s, c[1] + s, c[2] + s);

/** `a − b`, floored at zero per channel. */
export const sub = (out: Color, a: ReadonlyFloats, b: ReadonlyFloats): Color =>
  set(out, Math.max(0, a[0] - b[0]), Math.max(0, a[1] - b[1]), Math.max(0, a[2] - b[2]));

export const multiply = (out: Color, a: ReadonlyFloats, b: ReadonlyFloats): Color =>
  set(out, a[0] * b[0], a[1] * b[1], a[2] * b[2]);

export const multiplyScalar = (out: Color, c: ReadonlyFloats, s: number): Color =>
  set(out, c[0] * s, c[1] * s, c[2] * s);

/** The colour a fraction `t` of the way from `a` to `b`, in linear light (three.js's `lerpColors`). */
export const lerp = (out: Color, a: ReadonlyFloats, b: ReadonlyFloats, t: number): Color =>
  set(out, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t);

/** The colour a fraction `t` of the way from `a` to `b` in hue, saturation and lightness. */
export const lerpHSL = (out: Color, a: ReadonlyFloats, b: ReadonlyFloats, t: number): Color => {
  getHSL(_hsl, a);
  getHSL(_hsl2, b);
  return setHSL(
    out,
    _hsl[0] + (_hsl2[0] - _hsl[0]) * t,
    _hsl[1] + (_hsl2[1] - _hsl[1]) * t,
    _hsl[2] + (_hsl2[2] - _hsl[2]) * t,
  );
};

export const equals = (a: ReadonlyFloats, b: ReadonlyFloats): boolean => equalsN(a, b, 3);
