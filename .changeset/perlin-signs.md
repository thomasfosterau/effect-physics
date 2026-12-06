---
"@thomasfosterau/effect-physics": patch
---

`Noise.perlin2`, `perlin3` and their fractals are faster: the gradient signs come from a table rather than branches on random hash bits. Results are unchanged to the bit.
