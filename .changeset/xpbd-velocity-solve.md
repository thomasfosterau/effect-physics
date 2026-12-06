---
"@thomasfosterau/effect-physics": minor
---

`Xpbd` ends each substep with Müller et al.'s velocity solve for contacts (on unless `velocitySolve: false`): sliding friction, and each contact's normal velocity taken off, so a body pushed out of an overlap no longer flies off and one contact pass per substep holds a pile of logs. `World.rolls` and `rollCount` are now `contacts` and `contactCount`, with each contact's normal correction and levers.
