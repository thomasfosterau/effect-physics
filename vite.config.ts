import { recommended } from "@effect/tsgo/oxlint-presets";
import effect from "@enfect/oxlint";
import { defineConfig } from "vite-plus";

const ignorePatterns = ["**/dist/**", "**/coverage/**", "**/node_modules/**", ".changeset/*.md"];

// Each package's type-check projects: its `src` first, then its tests.
const typeChecks = [
  "packages/effect-physics/tsconfig.json",
  "packages/effect-physics/tests/tsconfig.json",
] as const;

export default defineConfig({
  // Staged-file checks run by `vp staged` (pre-commit).
  staged: {
    "*.{js,ts,json,md,yaml,yml}": "vp check --fix",
  },
  fmt: {
    ignorePatterns,
  },
  lint: {
    ignorePatterns,
    // Type-aware linting through the tsrs that vite-plus bundles, patched by
    // `effect-tsgo patch --oxlint` (the `prepare` script) so that
    // `@effect/tsgo`'s `effecttsgo/*` rules run too.
    extends: [recommended, effect.configs.recommended],
    plugins: ["typescript", "unicorn", "oxc", "import", "vitest"],
    options: { typeAware: true, typeCheck: true },
    overrides: [
      {
        // Numeric kernels over fixed-layout typed arrays, called per vector
        // per frame: an `Array` pipeline would allocate on every call.
        files: ["packages/effect-physics/src/**"],
        rules: { "effect/imperative-loops": "off" },
      },
      {
        // Each geometry module's `make` allocates a buffer; none is a service.
        files: ["packages/effect-physics/src/**", "packages/*/tests/**"],
        rules: { "effect/no-service-constructor-imports": "off" },
      },
      {
        // `Color` exports its own `Record` schema, so `effect/Record` can't
        // take that name there.
        files: ["packages/effect-physics/src/Color.ts"],
        rules: { "effect/prefer-namespace-imports": "off" },
      },
      {
        // Dispatch on the Euler order inside per-vector kernels: a `Match`
        // pipeline would allocate on every call.
        files: [
          "packages/effect-physics/src/Euler.ts",
          "packages/effect-physics/src/Matrix4.ts",
          "packages/effect-physics/src/Quaternion.ts",
        ],
        rules: { "effect/prefer-match-over-switch": "off" },
      },
      {
        // A verbatim copy of slop-cricket's ragdoll solver, the reference
        // `Xpbd` is tested against: kept as written so the two can be diffed.
        files: ["packages/effect-physics/tests/reference/**"],
        rules: {
          "effect/avoid-non-null-assertion": "off",
          "effect/no-conditional-empty-object-spread": "off",
          "effect/prefer-option-over-null": "off",
        },
      },
      {
        // The allocation tests read V8's GC profiler, which only Node has.
        files: ["packages/effect-physics/tests/allocation.test.ts"],
        rules: { "effect/avoid-node-imports": "off" },
      },
      {
        // Benchmarks time plain loops over the kernels, and return their sink
        // from the test body so the work isn't optimised away.
        files: ["packages/*/tests/bench/**", "packages/*/tests/peers/**"],
        rules: {
          "effect/effect-run-in-body": "off",
          "effect/imperative-loops": "off",
        },
      },
      {
        // Scripts run by plain Node (the benchmark comparison, the peer
        // harnesses): effect ships no Node FileSystem, and
        // @effect/platform-node isn't a dependency.
        files: ["packages/*/tests/bench/compare.ts", "packages/*/tests/peers/**"],
        rules: {
          "effect/avoid-node-imports": "off",
          "effect/avoid-sync-fs": "off",
          "effect/use-filesystem-service": "off",
          "effect/use-path-service": "off",
          "effect/use-temp-file-scoped": "off",
        },
      },
      {
        files: ["**/tests/**"],
        rules: {
          // Tests walk fixed-size arrays and check each element.
          "effect/imperative-loops": "off",
          // Count the `assert*` helpers tests share as assertions.
          "vitest/expect-expect": [
            "warn",
            { assertFunctionNames: ["assert", "assert.*", "assert*"] },
          ],
        },
      },
    ],
  },
  run: {
    cache: true,
    tasks: {
      // The type gate of record: the Effect-patched tsc over each package's
      // source (with no Node or DOM types) and then its tests.
      check: {
        command: typeChecks.map((project) => `tsc -p ${project}`),
      },
      build: {
        command: "vp run -r build",
      },
      "test:unit": {
        command: "vp run -r test run",
      },
      // Every package's `tests/bench`; CI compares a PR against trunk with
      // .github/workflows/bench.yml.
      bench: {
        command: "vp run -r bench",
        cache: false,
      },
      fallow: {
        command: "vp exec fallow",
        cache: false,
      },
      "fallow:audit": {
        command: "vp exec fallow audit --base origin/trunk --quiet",
        cache: false,
      },
      // The Release workflow's version step: bumps versions, writes the
      // changelogs and refreshes the lockfile.
      "changeset:version": {
        command: "changeset version && vp fmt && vp install --lockfile-only",
        cache: false,
      },
      // The release job's publish script (.github/workflows/release.yml): pnpm
      // publishes each package whose version npm doesn't have yet (`-r` is what
      // checks the registry, so a re-run with nothing new is a no-op), under
      // OIDC trusted publishing; then `changeset git-tag` tags it and reports
      // the tag to `changesets/action`, which pushes it and creates the GitHub
      // release. A failed publish stops before tagging.
      release: {
        command: [
          "vp pm publish -r --access public --no-git-checks -- --ignore-scripts",
          "changeset git-tag",
        ],
        dependsOn: ["build"],
        cache: false,
      },
      // What `release` would publish, without publishing or tagging.
      "release:dry-run": {
        command: "vp pm publish -r --access public --dry-run --no-git-checks -- --ignore-scripts",
        dependsOn: ["build"],
        cache: false,
      },
      // The single CI command, in order, stopping at the first failure.
      ci: {
        command: [
          "vp check",
          "vp run check",
          "vp run test:unit",
          "vp run build",
          "pnpm audit --audit-level high",
        ],
        cache: false,
      },
      // The `latest` CI leg: only what depends on Node, so the Node-independent
      // gates run once.
      "ci:node": {
        command: ["vp run test:unit", "vp run build"],
        cache: false,
      },
    },
  },
});
