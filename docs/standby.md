# Whole-plan allocation

`allocate(plan, inventory, busy)` in [allocation.ts](../src/domain/allocation.ts) works on one snapshot. Pass a `PlanRequest`, physical units with globally unique IDs and all existing holds with `space`, `unitIds`, `start` and `end`. The caller resolves identities, space IDs and pool IDs before allocation. Times are integer epoch minutes and intervals include the start and exclude the end. Invalid intervals, counts and resource combinations throw `RangeError`.

A court alone uses a null pool and zero units. Equipment alone uses a null space. A plan with both needs every part for the full interval. A busy space takes precedence over a shortage when both apply. Free IDs in the requested pool are sorted by JavaScript string order and each ID counts once. Success returns `{ ok: true, booking }`. A conflict returns `{ ok: false, reason: "space-busy" }` or `{ ok: false, reason: "pool-shortage", available }`. Neither conflict reserves anything.

[Allocation tests](../tests/allocation.test.ts) cover adjacency, partial overlap, independent resources, invalid inputs and a generated check for distinct free units and inventory order independence.
