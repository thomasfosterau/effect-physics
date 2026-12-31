/**
 * The storage every geometry type in this package is laid out in: a fixed
 * run of numbers in a typed array, an array, or a view into a larger buffer.
 */

/** Numbers a function writes into: its `out` argument. */
export interface Floats {
  [index: number]: number;
  readonly length: number;
}

/** Numbers a function only reads. */
export type ReadonlyFloats = ArrayLike<number>;

/** One component of many values, stored contiguously: the x column of a set of points, say. */
export type Column = Float32Array | Float64Array | Array<number>;

/** A component that can be read from a column, typed array or plain array alike. */
export type ReadonlyColumn = ArrayLike<number>;

/** The typed array kinds a column or value can be allocated as. */
export type Precision = "f32" | "f64";

/** Allocates `length` zeros in the given precision (`f64` unless stated). */
export const alloc = (length: number, precision: Precision = "f64"): Float32Array | Float64Array =>
  precision === "f32" ? new Float32Array(length) : new Float64Array(length);

/** Whether the first `length` numbers of `first` and `second` are exactly equal. */
export const equals = (first: ReadonlyFloats, second: ReadonlyFloats, length: number): boolean => {
  for (let index = 0; index < length; index++) if (first[index] !== second[index]) return false;
  return true;
};
