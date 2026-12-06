---
"@thomasfosterau/effect-physics": patch
---

`Narrowphase.boxBox` reports the push that actually separates the boxes. It used the overlap's width, which is too small when one box spans the other along the chosen axis (a thin wall through a box).
