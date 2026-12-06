---
"@thomasfosterau/effect-physics": patch
---

`Narrowphase.capsuleBox` finds the core's closest point to the box exactly, piece by piece between the box's face and centre crossings, rather than by a 48-step golden-section search: two to three times as fast, with depths that agree to rounding.
