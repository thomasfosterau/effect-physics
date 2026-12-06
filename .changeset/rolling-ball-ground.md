---
"@thomasfosterau/effect-physics": minor
---

Add `Rolling`: a ball meeting the ground. `bounce` applies the impact impulse (restitution that falls off with impact speed, ploughing into soft ground, Coulomb friction against the contact slip that trades spin for speed), and `step` slides the ball until friction makes it roll, then slows it with rolling resistance and speed-proportional grass drag, runs it down slopes and winds pivoting spin down. `rollingDistance` and `rollingTime` give the closed forms on flat ground.
