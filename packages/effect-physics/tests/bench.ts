// A minimal benchmark harness: warm up, then time single runs until a budget
// is spent and report the median. Run a bench file with
// `node tests/<name>.bench.ts`, or every one with `vp run bench`.
import * as Arr from "effect/Array";
import * as Order from "effect/Order";

const print = (line: string): void => {
  process.stdout.write(`${line}\n`);
};

export const heading = (title: string): void => print(title);

export const bench = (name: string, run: () => void, budgetMs = 500): void => {
  for (let i = 0; i < 20; i++) run();
  const samples: Array<number> = [];
  const end = performance.now() + budgetMs;
  while (performance.now() < end) {
    const start = performance.now();
    run();
    samples.push(performance.now() - start);
  }
  const sorted = Arr.sort(samples, Order.Number);
  const median = sorted[Math.floor(sorted.length / 2)];
  print(`  ${name.padEnd(40)} ${(median * 1000).toFixed(1).padStart(10)} µs`);
};
