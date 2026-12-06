---
"@thomasfosterau/effect-physics": patch
---

Xpbd reuses each correction's inverse-inertia products instead of computing them twice, about 15% faster on a heap of logs. Results now match slop-cricket's ragdoll to within rounding (about 1e-12 a frame) rather than to the bit.
