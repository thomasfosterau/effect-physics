---
"@thomasfosterau/effect-physics": patch
---

`Broadphase.sweepAndPrune` is about 40% faster: it gathers the bounds into sorted order before sweeping, and skips the x test the sort already guarantees. It reports the same pairs in the same order.
