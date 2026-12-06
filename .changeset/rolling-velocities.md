---
"@thomasfosterau/effect-physics": patch
---

Xpbd applies rolling resistance to velocities once per substep, rather than undoing each body's turn on every contact pass. A resting pile of logs no longer starts jittering, and the solve is a little cheaper.
