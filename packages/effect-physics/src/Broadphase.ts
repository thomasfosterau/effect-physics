/**
 * Broad-phase collision: from many axis-aligned bounds held as columns, the
 * pairs whose bounds overlap, for the narrow phase (`Narrowphase`) to test. Two
 * methods: a uniform spatial hash, best for many similar-sized objects
 * spread out, and sweep-and-prune along x, best for objects that move a
 * little each frame (its sort order carries over). Each keeps its storage
 * between calls and grows it only when a frame needs more.
 */
import type { ReadonlyVector3Columns } from "./Vector3Columns.ts";

/** Many axis-aligned boxes, as columns: `min` and `max` corners per row. */
export interface Bounds {
  readonly min: ReadonlyVector3Columns;
  readonly max: ReadonlyVector3Columns;
}

/** Overlapping pairs `(first[i], second[i])` for `i < count`, with `first[i] < second[i]`. */
export interface Pairs {
  count: number;
  first: Uint32Array;
  second: Uint32Array;
}

/** An empty list of pairs with room for `capacity` before it grows. */
export const makePairs = (capacity = 64): Pairs => ({
  count: 0,
  first: new Uint32Array(capacity),
  second: new Uint32Array(capacity),
});

const push = (pairs: Pairs, value: number, amount: number): void => {
  if (pairs.count === pairs.first.length) {
    const first = new Uint32Array(pairs.first.length * 2);
    const second = new Uint32Array(pairs.first.length * 2);
    first.set(pairs.first);
    second.set(pairs.second);
    pairs.first = first;
    pairs.second = second;
  }
  pairs.first[pairs.count] = value < amount ? value : amount;
  pairs.second[pairs.count] = value < amount ? amount : value;
  pairs.count++;
};

const overlaps = (bounds: Bounds, index: number, innerIndex: number): boolean => {
  const { max, min } = bounds;
  return (
    min.x[index] <= max.x[innerIndex] &&
    min.x[innerIndex] <= max.x[index] &&
    min.y[index] <= max.y[innerIndex] &&
    min.y[innerIndex] <= max.y[index] &&
    min.z[index] <= max.z[innerIndex] &&
    min.z[innerIndex] <= max.z[index]
  );
};

/** Every overlapping pair among the first `count` rows, by testing all of them: for reference and small sets. */
export const bruteForce = (out: Pairs, bounds: Bounds, count: number): Pairs => {
  out.count = 0;
  for (let index = 0; index < count; index++)
    for (let innerIndex = index + 1; innerIndex < count; innerIndex++)
      if (overlaps(bounds, index, innerIndex)) push(out, index, innerIndex);
  return out;
};

/** A spatial hash over cubic cells, with the storage it reuses between calls. */
export interface SpatialHash {
  /** The cell edge: about the size of a typical object. */
  readonly cellSize: number;
  /** Bucket starts, one more than the number of buckets (a power of two). */
  starts: Uint32Array;
  /** Per entry: the object, and its cell's integer coordinates. */
  objects: Uint32Array;
  cells: Int32Array;
}

/** A spatial hash with cells `cellSize` across. */
export const makeSpatialHash = (cellSize: number, buckets = 4096): SpatialHash => {
  let size = 1;
  while (size < buckets) size *= 2;
  return {
    cellSize,
    starts: new Uint32Array(size + 1),
    objects: new Uint32Array(256),
    cells: new Int32Array(256 * 3),
  };
};

const bucketOf = (xCoord: number, yCoord: number, zCoord: number, mask: number): number =>
  ((Math.imul(xCoord, 73856093) ^ Math.imul(yCoord, 19349663) ^ Math.imul(zCoord, 83492791)) >>>
    0) &
  mask;

/**
 * Every overlapping pair among the first `count` rows, through the hash: each
 * box goes into every cell it covers, and a pair is reported once, from the
 * cell holding the low corner of the two boxes' overlap.
 */
export const spatialHash = (
  out: Pairs,
  hash: SpatialHash,
  bounds: Bounds,
  count: number,
): Pairs => {
  out.count = 0;
  const { starts } = hash;
  // Count the entries per bucket, lay the buckets out back to back, then fill
  // each, using `starts[b]` as its cursor and restoring it after.
  starts.fill(0);
  const entries = place(hash, bounds, count, false);
  for (let bound = 1; bound < starts.length; bound++) starts[bound] += starts[bound - 1];
  if (hash.objects.length < entries) {
    hash.objects = new Uint32Array(entries * 2);
    hash.cells = new Int32Array(entries * 6);
  }
  place(hash, bounds, count, true);
  for (let bound = starts.length - 1; bound > 0; bound--) starts[bound] = starts[bound - 1];
  starts[0] = 0;
  for (let bound = 0; bound < starts.length - 1; bound++)
    collect(out, hash, bounds, starts[bound], starts[bound + 1]);
  return out;
};

/**
 * Visits every cell each box covers: counting into `starts[bucket + 1]`, or,
 * with `fill`, writing the entry at bucket cursor `starts[bucket]`. Returns
 * the number of entries.
 */
const place = (hash: SpatialHash, bounds: Bounds, count: number, fill: boolean): number => {
  const { cells, objects, starts } = hash;
  const mask = starts.length - 2;
  const cellSize = hash.cellSize;
  const { max, min } = bounds;
  let entries = 0;
  for (let index = 0; index < count; index++) {
    const x1 = Math.floor(max.x[index] / cellSize);
    const y1 = Math.floor(max.y[index] / cellSize);
    const z1 = Math.floor(max.z[index] / cellSize);
    for (let xCoord = Math.floor(min.x[index] / cellSize); xCoord <= x1; xCoord++)
      for (let yCoord = Math.floor(min.y[index] / cellSize); yCoord <= y1; yCoord++)
        for (let zCoord = Math.floor(min.z[index] / cellSize); zCoord <= z1; zCoord++) {
          entries++;
          const bucket = bucketOf(xCoord, yCoord, zCoord, mask);
          if (!fill) {
            starts[bucket + 1]++;
            continue;
          }
          const exponent = starts[bucket]++;
          objects[exponent] = index;
          cells[exponent * 3] = xCoord;
          cells[exponent * 3 + 1] = yCoord;
          cells[exponent * 3 + 2] = zCoord;
        }
  }
  return entries;
};

/** The pairs among entries `from` to `to` (one bucket) that share a cell and first overlap there. */
const collect = (out: Pairs, hash: SpatialHash, bounds: Bounds, from: number, to: number): void => {
  const { cells, objects } = hash;
  for (let exponent = from; exponent < to; exponent++)
    for (let factor = exponent + 1; factor < to; factor++) {
      const cell = cells[exponent * 3];
      const yCoord = cells[exponent * 3 + 1];
      const zCoord = cells[exponent * 3 + 2];
      // Another cell that hashed into this bucket.
      if (
        cells[factor * 3] !== cell ||
        cells[factor * 3 + 1] !== yCoord ||
        cells[factor * 3 + 2] !== zCoord
      )
        continue;
      const firstObject = objects[exponent];
      const secondObject = objects[factor];
      if (
        overlaps(bounds, firstObject, secondObject) &&
        firstCell(hash, bounds, firstObject, secondObject, cell, yCoord, zCoord)
      )
        push(out, firstObject, secondObject);
    }
};

/** Whether cell `(x, y, z)` holds the low corner of boxes `index` and `innerIndex`'s overlap. */
const firstCell = (
  hash: SpatialHash,
  bounds: Bounds,
  index: number,
  innerIndex: number,
  xCoord: number,
  yCoord: number,
  zCoord: number,
): boolean => {
  const cellSize = hash.cellSize;
  const { min } = bounds;
  return (
    Math.floor(Math.max(min.x[index], min.x[innerIndex]) / cellSize) === xCoord &&
    Math.floor(Math.max(min.y[index], min.y[innerIndex]) / cellSize) === yCoord &&
    Math.floor(Math.max(min.z[index], min.z[innerIndex]) / cellSize) === zCoord
  );
};

/**
 * Sweep-and-prune state: the rows' order by `min.x`, kept between calls, and
 * the bounds gathered into that order, so the sweep reads memory in sequence.
 */
export interface SweepAndPrune {
  order: Uint32Array;
  count: number;
  /** `min.x`, `max.x`, `min.y`, `max.y`, `min.z`, `max.z` of the rows in sorted order, back to back. */
  sorted: Float64Array;
}

/** Sweep-and-prune with no rows sorted yet. */
export const makeSweepAndPrune = (): SweepAndPrune => ({
  order: new Uint32Array(64),
  count: 0,
  sorted: new Float64Array(6 * 64),
});

/**
 * Every overlapping pair among the first `count` rows: sort by `min.x`
 * (insertion sort from last call's order, so nearly linear when things move
 * a little), then sweep, testing each box against the ones whose x extent it
 * reaches.
 */
export const sweepAndPrune = (
  out: Pairs,
  sweep: SweepAndPrune,
  bounds: Bounds,
  count: number,
): Pairs => {
  out.count = 0;
  if (sweep.count !== count) {
    if (sweep.order.length < count) {
      sweep.order = new Uint32Array(count * 2);
      sweep.sorted = new Float64Array(count * 12);
    }
    for (let index = 0; index < count; index++) sweep.order[index] = index;
    sweep.count = count;
  }
  const { order } = sweep;
  sortBy(order, bounds.min.x, count);
  const sorted = gather(sweep, bounds, count);
  const orderLength = sweep.order.length;
  for (let index = 0; index < count; index++) {
    const reach = sorted[orderLength + index];
    const loY = sorted[2 * orderLength + index];
    const hiY = sorted[3 * orderLength + index];
    const loZ = sorted[4 * orderLength + index];
    const hiZ = sorted[5 * orderLength + index];
    // Sorted by min.x, so every row reached overlaps row i along x.
    for (
      let innerIndex = index + 1;
      innerIndex < count && !(sorted[innerIndex] > reach);
      innerIndex++
    )
      if (
        sorted[2 * orderLength + innerIndex] <= hiY &&
        loY <= sorted[3 * orderLength + innerIndex] &&
        sorted[4 * orderLength + innerIndex] <= hiZ &&
        loZ <= sorted[5 * orderLength + innerIndex]
      )
        push(out, order[index], order[innerIndex]);
  }
  return out;
};

/** The rows' bounds copied into sorted order, six runs of `order.length`. */
const gather = (sweep: SweepAndPrune, bounds: Bounds, count: number): Float64Array => {
  const { order, sorted } = sweep;
  const orderLength = order.length;
  const { max, min } = bounds;
  for (let index = 0; index < count; index++) {
    const row = order[index];
    sorted[index] = min.x[row];
    sorted[orderLength + index] = max.x[row];
    sorted[2 * orderLength + index] = min.y[row];
    sorted[3 * orderLength + index] = max.y[row];
    sorted[4 * orderLength + index] = min.z[row];
    sorted[5 * orderLength + index] = max.z[row];
  }
  return sorted;
};

/** Insertion sort of `order`'s first `count` rows by `key`: nearly linear when nearly sorted. */
const sortBy = (order: Uint32Array, key: ArrayLike<number>, count: number): void => {
  for (let index = 1; index < count; index++) {
    const row = order[index];
    const keyEntry = key[row];
    let difference = index - 1;
    while (difference >= 0 && key[order[difference]] > keyEntry) {
      order[difference + 1] = order[difference];
      difference--;
    }
    order[difference + 1] = row;
  }
};
