# effect-physics

An experimental library for geometry and physics with [Effect](https://effect.website).

> [!CAUTION]
> Experimental and pre-1.0, largely written with Claude Code. Nothing is published yet, and the API will change.

| Package                                                     | What it is                                                                                                     |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| [`@thomasfosterau/effect-physics`](packages/effect-physics) | three.js-style geometry: vectors, quaternions, matrices, bounds, rays, frustums and colours, over typed arrays |

```ts
import { Matrix4, Quaternion, Vector3 } from "@thomasfosterau/effect-physics";

// Allocate once, then reuse: every operation writes into its first argument.
const world = Matrix4.make();
const spin = Quaternion.setFromAxisAngle(Quaternion.make(), [0, 1, 0], Math.PI / 4);
Matrix4.compose(world, [0, 2, 0], spin, [1, 1, 1]);

const p = Vector3.applyMatrix4(Vector3.make(), [1, 0, 0], world);
Vector3.toRecord(p); // { x: 0.707…, y: 2, z: -0.707… }
```

ODE integrators, noise, collision and position-based dynamics come next. See [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md) to contribute; agents also read [AGENTS.md](AGENTS.md).

## License

[MIT](LICENSE.md)
