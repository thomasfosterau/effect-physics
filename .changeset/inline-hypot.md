---
"@thomasfosterau/effect-physics": patch
---

Faster lengths and normalisation: `Math.hypot` calls are replaced by inline three- and four-argument versions that compute it exactly as V8 does, so results are unchanged to the bit. Xpbd steps 15–25% faster, capsule–box contact twice as fast.
