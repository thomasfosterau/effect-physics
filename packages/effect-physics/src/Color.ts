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
export const srgbToLinear = (code: number): number =>
  code < 0.04045 ? code * 0.0773993808 : Math.pow(code * 0.9478672986 + 0.0521327014, 2.4);

/** One linear channel (0–1) to sRGB encoding. */
export const linearToSrgb = (code: number): number =>
  code < 0.0031308 ? code * 12.92 : 1.055 * Math.pow(code, 0.41666) - 0.055;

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
export const make = (radius = 1, gain = 1, bound = 1, precision: Precision = "f64"): Color =>
  set(alloc(3, precision), radius, gain, bound);

export const clone = (current: ReadonlyFloats): Color => make(current[0], current[1], current[2]);

/** Sets the linear channels. */
export const set = (out: Color, radius: number, gain: number, bound: number): Color => {
  out[0] = radius;
  out[1] = gain;
  out[2] = bound;
  return out;
};

export const setScalar = (out: Color, scale: number): Color => set(out, scale, scale, scale);

export const copy = (out: Color, current: ReadonlyFloats): Color =>
  set(out, current[0], current[1], current[2]);

export const fromArray = (out: Color, array: ReadonlyFloats, offset = 0): Color =>
  set(out, array[offset], array[offset + 1], array[offset + 2]);

export const toArray = <A extends Floats>(current: ReadonlyFloats, array: A, offset = 0): A => {
  array[offset] = current[0];
  array[offset + 1] = current[1];
  array[offset + 2] = current[2];
  return array;
};

export const toRecord = (current: ReadonlyFloats): Record => ({
  r: current[0],
  g: current[1],
  b: current[2],
});

export const fromRecord = (out: Color, result: Record): Color =>
  set(out, result.r, result.g, result.b);

/** Channels 0–1, linear unless `colorSpace` says sRGB. */
export const setRGB = (
  out: Color,
  radius: number,
  gain: number,
  bound: number,
  colorSpace: ColorSpace = LinearSRGBColorSpace,
): Color =>
  colorSpace === SRGBColorSpace
    ? set(out, srgbToLinear(radius), srgbToLinear(gain), srgbToLinear(bound))
    : set(out, radius, gain, bound);

/** An sRGB hex number such as `0xff8800`. */
export const setHex = (out: Color, hex: number, colorSpace: ColorSpace = SRGBColorSpace): Color => {
  const whole = Math.floor(hex);
  return setRGB(
    out,
    ((whole >> 16) & 255) / 255,
    ((whole >> 8) & 255) / 255,
    (whole & 255) / 255,
    colorSpace,
  );
};

const hue2rgb = (point: number, quotient: number, t0: number) => {
  const sum = t0 < 0 ? t0 + 1 : t0 > 1 ? t0 - 1 : t0;
  if (sum < 1 / 6) return point + (quotient - point) * 6 * sum;
  if (sum < 1 / 2) return quotient;
  if (sum < 2 / 3) return point + (quotient - point) * 6 * (2 / 3 - sum);
  return point;
};

/** Hue, saturation and lightness, 0–1 each, of the channels in `colorSpace` (linear unless stated, as three.js). */
export const setHSL = (
  out: Color,
  h0: number,
  s0: number,
  l0: number,
  colorSpace: ColorSpace = LinearSRGBColorSpace,
): Color => {
  const euclideanModuloValue = euclideanModulo(h0, 1);
  const firstClampValue = clamp(s0, 0, 1);
  const secondClampValue = clamp(l0, 0, 1);
  if (firstClampValue === 0)
    return setRGB(out, secondClampValue, secondClampValue, secondClampValue, colorSpace);
  const product =
    secondClampValue <= 0.5
      ? secondClampValue * (1 + firstClampValue)
      : secondClampValue + firstClampValue - secondClampValue * firstClampValue;
  const difference = 2 * secondClampValue - product;
  return setRGB(
    out,
    hue2rgb(difference, product, euclideanModuloValue + 1 / 3),
    hue2rgb(difference, product, euclideanModuloValue),
    hue2rgb(difference, product, euclideanModuloValue - 1 / 3),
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
  const trimText = style.trim();
  const fn = /^(\w+)\(([^)]*)\)$/.exec(trimText);
  if (fn) {
    const [left = "0", right = "0", character = "0"] = fn[2].split(/[\s,/]+/).filter(Boolean);
    const num = (path: string, scale: number) =>
      path.endsWith("%") ? parseFloat(path) / 100 : parseFloat(path) / scale;
    const name = fn[1];
    if (name === "rgb" || name === "rgba") {
      setRGB(
        out,
        Math.min(1, num(left, 255)),
        Math.min(1, num(right, 255)),
        Math.min(1, num(character, 255)),
        colorSpace,
      );
      return true;
    }
    if (name === "hsl" || name === "hsla") {
      setHSL(out, parseFloat(left) / 360, num(right, 100), num(character, 100), colorSpace);
      return true;
    }
    return false;
  }
  const hex = /^#([A-Fa-f\d]+)$/.exec(trimText);
  if (hex) {
    const hexEntry = hex[1];
    if (hexEntry.length === 3) {
      setRGB(
        out,
        parseInt(hexEntry[0], 16) / 15,
        parseInt(hexEntry[1], 16) / 15,
        parseInt(hexEntry[2], 16) / 15,
        colorSpace,
      );
      return true;
    }
    if (hexEntry.length === 6 || hexEntry.length === 8) {
      setHex(out, parseInt(hexEntry.slice(0, 6), 16), colorSpace);
      return true;
    }
    return false;
  }
  return Option.match(HashMap.get(NAMED, trimText.toLowerCase()), {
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
  current: ReadonlyFloats,
  colorSpace: ColorSpace = LinearSRGBColorSpace,
): Floats =>
  colorSpace === SRGBColorSpace
    ? set(out, linearToSrgb(current[0]), linearToSrgb(current[1]), linearToSrgb(current[2]))
    : set(out, current[0], current[1], current[2]);

const _rgb = new Float64Array(3);

/** As a hex number, sRGB unless stated. */
export const getHex = (
  current: ReadonlyFloats,
  colorSpace: ColorSpace = SRGBColorSpace,
): number => {
  getRGB(_rgb, current, colorSpace);
  return (
    (Math.round(clamp(_rgb[0] * 255, 0, 255)) << 16) |
    (Math.round(clamp(_rgb[1] * 255, 0, 255)) << 8) |
    Math.round(clamp(_rgb[2] * 255, 0, 255))
  );
};

/** As six hex digits, such as `"ff8800"`. */
export const getHexString = (
  current: ReadonlyFloats,
  colorSpace: ColorSpace = SRGBColorSpace,
): string => getHex(current, colorSpace).toString(16).padStart(6, "0");

/** As a CSS `rgb(…)` string, sRGB unless stated. */
export const getStyle = (
  current: ReadonlyFloats,
  colorSpace: ColorSpace = SRGBColorSpace,
): string => {
  getRGB(_rgb, current, colorSpace);
  return `rgb(${Math.round(_rgb[0] * 255)},${Math.round(_rgb[1] * 255)},${Math.round(_rgb[2] * 255)})`;
};

/** Hue, saturation and lightness (0–1 each) of the channels in `colorSpace`, written as `[h, s, l]`. */
export const getHSL = (
  out: Floats,
  current: ReadonlyFloats,
  colorSpace: ColorSpace = LinearSRGBColorSpace,
): Floats => {
  getRGB(_rgb, current, colorSpace);
  const firstRgbEntry = _rgb[0],
    secondRgbEntry = _rgb[1],
    thirdRgbEntry = _rgb[2];
  const hi = Math.max(firstRgbEntry, secondRgbEntry, thirdRgbEntry);
  const lo = Math.min(firstRgbEntry, secondRgbEntry, thirdRgbEntry);
  const firstQuotient = (lo + hi) / 2;
  if (lo === hi) return set(out, 0, 0, firstQuotient);
  const delta = hi - lo;
  const secondQuotient = firstQuotient <= 0.5 ? delta / (hi + lo) : delta / (2 - hi - lo);
  const sum =
    hi === firstRgbEntry
      ? (secondRgbEntry - thirdRgbEntry) / delta + (secondRgbEntry < thirdRgbEntry ? 6 : 0)
      : hi === secondRgbEntry
        ? (thirdRgbEntry - firstRgbEntry) / delta + 2
        : (firstRgbEntry - secondRgbEntry) / delta + 4;
  return set(out, sum / 6, secondQuotient, firstQuotient);
};

const _hsl = new Float64Array(3);
const _hsl2 = new Float64Array(3);

/** `current` with its hue, saturation and lightness shifted. */
export const offsetHSL = (
  out: Color,
  current: ReadonlyFloats,
  h: number,
  scale: number,
  length: number,
): Color => {
  getHSL(_hsl, current);
  return setHSL(out, _hsl[0] + h, _hsl[1] + scale, _hsl[2] + length);
};

/** Linear-light `current` converted to sRGB-encoded channels. */
export const convertLinearToSRGB = (out: Color, current: ReadonlyFloats): Color =>
  set(out, linearToSrgb(current[0]), linearToSrgb(current[1]), linearToSrgb(current[2]));

/** sRGB-encoded `current` converted to linear-light channels. */
export const convertSRGBToLinear = (out: Color, current: ReadonlyFloats): Color =>
  set(out, srgbToLinear(current[0]), srgbToLinear(current[1]), srgbToLinear(current[2]));

export const add = (out: Color, first: ReadonlyFloats, second: ReadonlyFloats): Color =>
  set(out, first[0] + second[0], first[1] + second[1], first[2] + second[2]);

export const addScalar = (out: Color, current: ReadonlyFloats, scale: number): Color =>
  set(out, current[0] + scale, current[1] + scale, current[2] + scale);

/** `a − b`, floored at zero per channel. */
export const sub = (out: Color, first: ReadonlyFloats, second: ReadonlyFloats): Color =>
  set(
    out,
    Math.max(0, first[0] - second[0]),
    Math.max(0, first[1] - second[1]),
    Math.max(0, first[2] - second[2]),
  );

export const multiply = (out: Color, first: ReadonlyFloats, second: ReadonlyFloats): Color =>
  set(out, first[0] * second[0], first[1] * second[1], first[2] * second[2]);

export const multiplyScalar = (out: Color, current: ReadonlyFloats, scale: number): Color =>
  set(out, current[0] * scale, current[1] * scale, current[2] * scale);

/** The colour a fraction `time` of the way from `first` to `second`, in linear light (three.js's `lerpColors`). */
export const lerp = (
  out: Color,
  first: ReadonlyFloats,
  second: ReadonlyFloats,
  time: number,
): Color =>
  set(
    out,
    first[0] + (second[0] - first[0]) * time,
    first[1] + (second[1] - first[1]) * time,
    first[2] + (second[2] - first[2]) * time,
  );

/** The colour a fraction `time` of the way from `first` to `second` in hue, saturation and lightness. */
export const lerpHSL = (
  out: Color,
  first: ReadonlyFloats,
  second: ReadonlyFloats,
  time: number,
): Color => {
  getHSL(_hsl, first);
  getHSL(_hsl2, second);
  return setHSL(
    out,
    _hsl[0] + (_hsl2[0] - _hsl[0]) * time,
    _hsl[1] + (_hsl2[1] - _hsl[1]) * time,
    _hsl[2] + (_hsl2[2] - _hsl[2]) * time,
  );
};

export const equals = (left: ReadonlyFloats, right: ReadonlyFloats): boolean =>
  equalsN(left, right, 3);
