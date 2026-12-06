---
"@thomasfosterau/effect-physics": patch
---

`Xpbd` contacts are cheaper: a capsule's inverse inertia uses its symmetry about its axis, friction measures a contact's slide with one relative turn instead of two pose round trips, and the contact kernels take plain square roots. Results change only by rounding.
