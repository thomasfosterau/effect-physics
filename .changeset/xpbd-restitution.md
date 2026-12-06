---
"@thomasfosterau/effect-physics": minor
---

`Xpbd` bodies can bounce: give `addCapsule` or `addSphere` a `restitution` (0 to 1), and contacts with the ground or another body give back that share of the closing speed (Müller et al.'s velocity pass), while resting bodies stay still. `World.impact` holds the hardest each body hit during the last `step`, for sounds, marks and damage.
