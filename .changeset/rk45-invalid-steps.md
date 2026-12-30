---
"@thomasfosterau/effect-physics": patch
---

`Ode.rk45` takes a smaller step when the error estimate is non-finite or the solution would overflow the state array. Failure leaves the last accepted state intact.

Invalid intervals and options now throw a `RangeError` before integration. In particular, `maxSteps` must be a positive integer and no longer accepts `Infinity`.

With purely relative tolerance, an exact zero component now contributes zero to the error estimate in both `Ode.rk45` and `Ode.rk45Step`.
