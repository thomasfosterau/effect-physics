# Contributing

Read the [README](../README.md) first. Agents should also read [AGENTS.md](../AGENTS.md).

## Workflow

- Branch off the default branch (`trunk`) and open a pull request into it; never commit to it directly. Open a draft PR as soon as you start, so others can see the work.
- It is your job to get the PR green, reviewed and free of conflicts. Rebase rather than merging the default branch in; PRs are squash-merged with a conventional prefix (`feat:`, `fix:`, `docs:`, `chore:`, `refactor:`).
- Found something out of scope? File an issue and carry on. Keep issue bodies evergreen: update the body with context, rationale and the proposed fix rather than appending comments.
- Dependabot keeps dependencies current; update one by hand only when your change needs it.

## Toolchain

[Vite+](https://viteplus.dev) (`vp`) manages Node and pnpm; use it rather than calling them directly (`vp exec <bin>`, not `npx`). The repository is a pnpm workspace with one package so far, `packages/effect-physics`; later physics packages sit beside it. Workspace packages resolve each other's TypeScript source through the `effect-physics-source` export condition, so nothing needs building before it is type-checked or tested.

| Command            | What it does                                                                             |
| ------------------ | ---------------------------------------------------------------------------------------- |
| `vp install`       | Dependencies, git hooks, and the Effect-patched `tsc`, Oxlint and tsrs (`prepare`)       |
| `vp check`         | Format, and type-aware lint with the Oxlint, `@effect/tsgo` and `@enfect/oxlint` rules   |
| `vp run check`     | The type gate: each package's `src` (no Node types), then its tests                      |
| `vp run test:unit` | Unit and property tests (Vitest through `@effect/vitest`)                                |
| `vp run build`     | `vp pack`: one ESM module and declaration file per public module                         |
| `vp run ci`        | All of the above, in order: the single CI command                                        |
| `vp run bench`     | Benchmarks (`tests/bench/*.bench.ts`); on a pull request, CI compares them with `trunk`  |
| `vp run fallow`    | [Fallow](https://docs.fallow.tools): dead code, dependencies, duplication and complexity |

Benchmarks are Vitest benchmark files, `tests/bench/*.bench.ts`, run natively rather than through Vite's module runner so its export getters aren't timed. Give each benchmark its own loop rather than a shared helper, so its call sites stay monomorphic, and consume each result. A benchmark that steps a simulation restores its state first, so a faster build times the same frame. The [Benchmarks workflow](../.github/workflows/bench.yml) runs the PR's benchmark files on the PR and on `trunk` in alternating rounds on one runner, and posts one comment comparing them; a change is flagged only beyond 15% (editing one module can shift an unchanged function's compiled code by around 10%) and the spread between rounds.

[`tests/peers`](../packages/effect-physics/tests/peers/README.md) times the same cases in effect-physics and in Python (NumPy, SciPy, PyGLM, FCL, MuJoCo), Rust (glam, parry, Rapier) and Julia (StaticArrays, OrdinaryDiffEq), weekly and on demand ([workflow](../.github/workflows/bench-peers.yml)).

The pre-commit hook ([.vite-hooks/pre-commit](../.vite-hooks/pre-commit)) runs `vp staged` and then `vp run fallow:audit`, which fails only on findings the change introduces against `origin/trunk`. Fallow's findings are guidance; trace "unused" code before deleting it (`vp exec fallow dead-code --trace <file>:<export>`).

### Dependencies

Dependabot ([dependabot.yml](../.github/dependabot.yml)) opens every update weekly, on Wednesday morning Melbourne time: the named runtime sets (`effect` and the like) each in one PR, and every other development dependency in the single `toolchain` group. Security updates skip the schedule and open as soon as an advisory lands, one PR each. Vite+ selects Node.js from `.node-version` and pnpm from `packageManager`; pnpm's own switching is off (`runtimeOnFail` / `pmOnFail`), so one version of each is installed and used.

Every external version lives in the catalog in [pnpm-workspace.yaml](../pnpm-workspace.yaml) (`catalogMode: strict`); `package.json` files reference only `catalog:` (or `catalog:peers` for peer ranges). `effect-tsgo patch` supports only specific TypeScript, Oxlint and tsrs versions, so move `vite-plus`, `typescript` and `@effect/tsgo` together.

CI ([ci.yml](../.github/workflows/ci.yml)) runs `vp run ci`, which ends with `pnpm audit --audit-level high`, on Node `lts`, and `vp run ci:node` (the suites and builds) on `latest`. Workflows pin each action to a full commit SHA with its version in a comment (`uses: actions/checkout@<sha> # v7.0.1`); Dependabot updates both. `uvx zizmor --offline .github` audits the workflows.

The package must run on every runtime (Node, Bun, Deno, browsers, web workers, Cloudflare Workers): no Node built-ins and no DOM types in `packages/effect-physics/src`.

### Layout and conventions

Geometry follows three.js's names and maths, but as functions over storage rather than classes: each type is a fixed run of numbers (`Vector3` is `[x, y, z]`, `Matrix4` is 16 numbers column-major), held in any `Float32Array`, `Float64Array`, plain array or subarray view. Every operation takes its result buffer first (`Vector3.add(out, a, b)`), returns it, and allows `out` to be one of the inputs, so a hot loop allocates nothing. Batch forms over structure-of-arrays columns live in `<Type>Columns` modules. Each type also has an immutable `Record` schema for APIs, messages and saves, with `toRecord` and `fromRecord`.

When a function has a three.js counterpart, the parity tests compare the two on generated inputs (`three` is a test-only dependency). Keep three.js's behaviour unless a deliberate difference is documented on the function.

### Changesets

Every change to a published package's behaviour or its emitted `.d.ts` (doc comments included, as a `patch`) carries a changeset: `pnpm changeset`. README, guides, CI and tooling need none. Never version or publish by hand: the Release workflow opens the `chore: version packages` PR, and merging it publishes ([PUBLISHING.md](PUBLISHING.md)).

## Coding guidelines

- Use Effect v4 idioms throughout, and prefer Effect's own modules (`Option`, `Result`, `Array`, `Match`, `Schema`, `Stream`, …) to re-inventing them. Exceptions: non-Effect APIs, adapted at the edge, and hot paths where a measurement shows plain code is needed. The geometry kernels are such a hot path: they use loops, `switch` and plain numbers, with the lint rules turned off for them in `vite.config.ts`. Read the installed `effect` package (`node_modules/effect/`) rather than guessing at its API.
- Exports follow Effect v4's layout: `index.ts` re-exports each module as a PascalCase namespace (`export * as Foo from "./Foo.ts"`), and each module is also importable through its own PascalCase subpath (`./Foo`).
- Fix lint findings rather than disabling rules; a rule is turned off only in config, scoped and with its reason.

### Comments

- A file-level comment only when it adds non-obvious context (under 50 words).
- Doc comments on exports where they help someone reading IntelliSense: what it's for, not a restatement of the signature.
- Inline comments only where the code can't explain itself: workarounds, performance, non-obvious decisions.
- Never reference GitHub issues, PRs or CI runs in code or docs; stable links to external documentation are fine.

### Tests

- Test logic, edge cases and regressions; don't test what the type system already enforces, or trivial code.
