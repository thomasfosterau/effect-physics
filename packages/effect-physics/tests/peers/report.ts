/**
 * Turns the harnesses' results into a Markdown table:
 * `node tests/peers/report.ts <results dir>`. Each cell is a library's time per
 * call, how many times effect-physics' time it is, and the library that ran it;
 * ⚠️ marks a result that doesn't agree with effect-physics', so the case isn't
 * comparing like work.
 */
import { readdirSync, readFileSync } from "node:fs";
import { cpus } from "node:os";
import { join } from "node:path";
import { argv } from "node:process";
import * as Array from "effect/Array";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Order from "effect/Order";
import * as Schema from "effect/Schema";
import { Run } from "./run.ts";

const ours = "effect-physics";
// Adaptive integrators stop at their own tolerances and contact solvers at their own
// precision; everything else should agree closely.
const tolerance = (name: string) =>
  name.startsWith("ode.rk45") || name.startsWith("narrowphase.") ? 1e-4 : 1e-8;

const [dir = "results"] = argv.slice(2);
const files: ReadonlyArray<string> = readdirSync(dir);
const runs = Array.sort(
  Array.map(
    Array.filter(files, (file) => file.endsWith(".json")),
    (file: string) => Schema.decodeSync(Run)(readFileSync(join(dir, file), "utf8")),
  ),
  // effect-physics first, then the others by name.
  Order.mapInput(
    Order.Tuple([Order.Boolean, Order.String]),
    (run: Run) => [run.library !== ours, run.library] as const,
  ),
);

const resultOf = (run: Run, name: string) =>
  Array.findFirst(run.results, (result) => result.case === name);

const formatTime = (ms: number) =>
  ms >= 1000
    ? `${(ms / 1000).toFixed(2)} s`
    : ms >= 1
      ? `${ms.toFixed(2)} ms`
      : `${(ms * 1000).toFixed(1)} µs`;

const reference = Array.findFirst(runs, (run) => run.library === ours);
const names = Option.match(reference, {
  onNone: () =>
    Array.dedupe(Array.flatMap(runs, (run) => Array.map(run.results, (result) => result.case))),
  onSome: (run) => Array.map(run.results, (result) => result.case),
});

const agrees = (name: string, value: Option.Option<number>, expected: Option.Option<number>) =>
  Option.match(Option.all([value, expected]), {
    onNone: () => true,
    onSome: ([vCoord, exponent]) =>
      Math.abs(vCoord - exponent) <= tolerance(name) * Math.max(1, Math.abs(exponent)),
  });

const row = (name: string) => {
  const base = Option.flatMap(reference, (run) => resultOf(run, name));
  const times = Array.map(runs, (run) => Option.map(resultOf(run, name), (result) => result.ms));
  const fastest = Array.reduce(times, Number.POSITIVE_INFINITY, (min, time) =>
    Option.match(time, { onNone: () => min, onSome: (ms) => Math.min(min, ms) }),
  );
  const cells = Array.map(runs, (run) =>
    Option.match(resultOf(run, name), {
      onNone: () => "–",
      onSome: (result) => {
        const time = formatTime(result.ms);
        const shown = result.ms === fastest ? `**${time}**` : time;
        return Option.match(base, {
          onNone: () => shown,
          onSome: (other) =>
            run.library === ours
              ? shown
              : `${shown} · ${(result.ms / other.ms).toFixed(2)}× · ${result.via}${agrees(name, result.value, other.value) ? "" : " ⚠️"}`,
        });
      },
    }),
  );
  return `| ${name} | ${cells.join(" | ")} |`;
};

// The geometric mean over the shared cases of a library's time over ours.
const geometricMean = (run: Run) =>
  Option.flatMap(reference, (ref) => {
    const ratios = Array.getSomes(
      Array.map(ref.results, (result) =>
        Option.map(resultOf(run, result.case), (value) => Math.log(value.ms / result.ms)),
      ),
    );
    return Array.isReadonlyArrayNonEmpty(ratios)
      ? Option.some(
          Math.exp(Array.reduce(ratios, 0, (total, ratio) => total + ratio) / ratios.length),
        )
      : Option.none();
  });

const overall = Array.getSomes(
  Array.map(
    Array.filter(runs, (run) => run.library !== ours),
    (run) => Option.map(geometricMean(run), (gain) => `${run.library} ${gain.toFixed(2)}×`),
  ),
);

const lines = [
  "### effect-physics against Python, Rust and Julia",
  "",
  "Each cell is the median time per call, that time as a multiple of effect-physics' (below 1× the other library is faster) and the library that ran it. The fastest in each row is bold. ⚠️ marks a result that disagrees with effect-physics', so that case isn't comparing like work. The rigid-body scenes have no checksum: each engine has its own solver, so they compare the cost of a similar scene, not the same arithmetic.",
  "",
  ...(Array.isReadonlyArrayEmpty(overall)
    ? []
    : [`Geometric mean over all cases: ${overall.join(", ")}.`, ""]),
  `| Case | ${Array.map(runs, (run) => run.library).join(" | ")} |`,
  `| --- | ${Array.map(runs, () => "---:").join(" | ")} |`,
  ...Array.map(names, row),
  "",
  ...Array.map(runs, (run) => `- **${run.library}**: ${run.version}`),
  `- One runner (${cpus()[0]?.model ?? "unknown CPU"}), one thread each.`,
];

Effect.runSync(Console.log(lines.join("\n")));
