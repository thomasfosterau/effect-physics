---
"@thomasfosterau/effect-physics": patch
---

`Matrix4.multiply`, `Matrix4.invert` and `Matrix3.multiply` are faster (about 1.5× and 1.8× for the 4×4s): they write the result's elements directly rather than through a 17-argument call to `set`, which V8 doesn't inline. Results are unchanged to the bit.
