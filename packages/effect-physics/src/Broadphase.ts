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

const push = (pairs: Pairs, a: number, b: number): void => {
  if (pairs.count === pairs.first.length) {
    const first = new Uint32Array(pairs.first.length * 2);
    const second = new Uint32Array(pairs.first.length * 2);
    first.set(pairs.first);
    second.set(pairs.second);
    pairs.first = first;
    pairs.second = second;
  }
  pairs.first[pairs.count] = a < b ? a : b;
  pairs.second[pairs.count] = a < b ? b : a;
  pairs.count++;
};

const overlaps = (bounds: Bounds, i: number, j: number): boolean => {
  const { max, min } = bounds;
  return (
    min.x[i] <= max.x[j] &&
    min.x[j] <= max.x[i] &&
    min.y[i] <= max.y[j] &&
    min.y[j] <= max.y[i] &&
    min.z[i] <= max.z[j] &&
    min.z[j] <= max.z[i]
  );
};

/** Every overlapping pair among the first `count` rows, by testing all of them: for reference and small sets. */
export const bruteForce = (out: Pairs, bounds: Bounds, count: number): Pairs => {
  out.count = 0;
  for (let i = 0; i < count; i++)
    for (let j = i + 1; j < count; j++) if (overlaps(bounds, i, j)) push(out, i, j);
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

const bucketOf = (x: number, y: number, z: number, mask: number): number =>
  ((Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) >>> 0) & mask;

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
  for (let b = 1; b < starts.length; b++) starts[b] += starts[b - 1];
  if (hash.objects.length < entries) {
    hash.objects = new Uint32Array(entries * 2);
    hash.cells = new Int32Array(entries * 6);
  }
  place(hash, bounds, count, true);
  for (let b = starts.length - 1; b > 0; b--) starts[b] = starts[b - 1];
  starts[0] = 0;
  for (let b = 0; b < starts.length - 1; b++) collect(out, hash, bounds, starts[b], starts[b + 1]);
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
  const s = hash.cellSize;
  const { max, min } = bounds;
  let entries = 0;
  for (let i = 0; i < count; i++) {
    const x1 = Math.floor(max.x[i] / s);
    const y1 = Math.floor(max.y[i] / s);
    const z1 = Math.floor(max.z[i] / s);
    for (let x = Math.floor(min.x[i] / s); x <= x1; x++)
      for (let y = Math.floor(min.y[i] / s); y <= y1; y++)
        for (let z = Math.floor(min.z[i] / s); z <= z1; z++) {
          entries++;
          const bucket = bucketOf(x, y, z, mask);
          if (!fill) {
            starts[bucket + 1]++;
            continue;
          }
          const e = starts[bucket]++;
          objects[e] = i;
          cells[e * 3] = x;
          cells[e * 3 + 1] = y;
          cells[e * 3 + 2] = z;
        }
  }
  return entries;
};

/** The pairs among entries `from` to `to` (one bucket) that share a cell and first overlap there. */
const collect = (out: Pairs, hash: SpatialHash, bounds: Bounds, from: number, to: number): void => {
  const { cells, objects } = hash;
  for (let e = from; e < to; e++)
    for (let f = e + 1; f < to; f++) {
      const x = cells[e * 3];
      const y = cells[e * 3 + 1];
      const z = cells[e * 3 + 2];
      // Another cell that hashed into this bucket.
      if (cells[f * 3] !== x || cells[f * 3 + 1] !== y || cells[f * 3 + 2] !== z) continue;
      const i = objects[e];
      const j = objects[f];
      if (overlaps(bounds, i, j) && firstCell(hash, bounds, i, j, x, y, z)) push(out, i, j);
    }
};

/** Whether cell `(x, y, z)` holds the low corner of boxes `i` and `j`'s overlap. */
const firstCell = (
  hash: SpatialHash,
  bounds: Bounds,
  i: number,
  j: number,
  x: number,
  y: number,
  z: number,
): boolean => {
  const s = hash.cellSize;
  const { min } = bounds;
  return (
    Math.floor(Math.max(min.x[i], min.x[j]) / s) === x &&
    Math.floor(Math.max(min.y[i], min.y[j]) / s) === y &&
    Math.floor(Math.max(min.z[i], min.z[j]) / s) === z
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
    for (let i = 0; i < count; i++) sweep.order[i] = i;
    sweep.count = count;
  }
  const { order } = sweep;
  sortBy(order, bounds.min.x, count);
  const sorted = gather(sweep, bounds, count);
  const n = sweep.order.length;
  for (let i = 0; i < count; i++) {
    const reach = sorted[n + i];
    const loY = sorted[2 * n + i];
    const hiY = sorted[3 * n + i];
    const loZ = sorted[4 * n + i];
    const hiZ = sorted[5 * n + i];
    // Sorted by min.x, so every row reached overlaps row i along x.
    for (let j = i + 1; j < count && !(sorted[j] > reach); j++)
      if (
        sorted[2 * n + j] <= hiY &&
        loY <= sorted[3 * n + j] &&
        sorted[4 * n + j] <= hiZ &&
        loZ <= sorted[5 * n + j]
      )
        push(out, order[i], order[j]);
  }
  return out;
};

/** The rows' bounds copied into sorted order, six runs of `order.length`. */
const gather = (sweep: SweepAndPrune, bounds: Bounds, count: number): Float64Array => {
  const { order, sorted } = sweep;
  const n = order.length;
  const { max, min } = bounds;
  for (let i = 0; i < count; i++) {
    const row = order[i];
    sorted[i] = min.x[row];
    sorted[n + i] = max.x[row];
    sorted[2 * n + i] = min.y[row];
    sorted[3 * n + i] = max.y[row];
    sorted[4 * n + i] = min.z[row];
    sorted[5 * n + i] = max.z[row];
  }
  return sorted;
};

/** Insertion sort of `order`'s first `count` rows by `key`: nearly linear when nearly sorted. */
const sortBy = (order: Uint32Array, key: ArrayLike<number>, count: number): void => {
  for (let i = 1; i < count; i++) {
    const row = order[i];
    const k = key[row];
    let j = i - 1;
    while (j >= 0 && key[order[j]] > k) {
      order[j + 1] = order[j];
      j--;
    }
    order[j + 1] = row;
  }
};
