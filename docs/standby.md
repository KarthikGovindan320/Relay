# Whole-plan allocation

`allocate(plan, inventory, busy)` in [allocation.ts](../src/domain/allocation.ts) works on one snapshot. Pass a `PlanRequest`, physical units with globally unique IDs and all existing holds with `space`, `unitIds`, `start` and `end`. The caller resolves identities, space IDs and pool IDs before allocation. Times are integer epoch minutes and intervals include the start and exclude the end. Invalid intervals, counts and resource combinations throw `RangeError`.

A court alone uses a null pool and zero units. Equipment alone uses a null space. A plan with both needs every part for the full interval. A busy space takes precedence over a shortage when both apply. Free IDs in the requested pool are sorted by JavaScript string order and each ID counts once. Success returns `{ ok: true, booking }`. A conflict returns `{ ok: false, reason: "space-busy" }` or `{ ok: false, reason: "pool-shortage", available }`. Neither conflict reserves anything.

[Allocation tests](../tests/allocation.test.ts) cover adjacency, partial overlap, independent resources, invalid inputs and a generated check for distinct free units and inventory order independence.

## Standby and missed check-ins

Call `settle({ bookings, standby }, inventory, now)` from [standby.ts](../src/domain/standby.ts) with the current bookings and **approved entries only**. Each entry is `{ plan, enqueuedAt }`. Supply unique plan IDs across both lists, integer enqueue minutes and a nondecreasing clock. The caller owns validation of stored records, approvals and command deduplication. Pending requests hold nothing.

1. A booking gets ten minutes from its effective start to check in, capped at its end. Run settlement before accepting a check-in. At or after `checkInBy`, each unchecked booking leaves the schedule and emits one `{ id, owner }` strike. A checked-in booking leaves at its end without a strike.
2. Scan by enqueue minute, then plan ID in ascending string order. An ended request leaves as a `lapsed` ID without a strike. Each remaining request competes for the interval from the later of its requested start and now until its original end.
3. A successful request enters both `bookings` and `promoted` immediately, so later requests see its full allocation. Its grace begins at the new start. An infeasible entry retains its original plan and queue position. The private `skipped` list pairs its ID with the conflict observed at its turn. Keep this reason with the organizer's receipt. Repeated shortages can starve large requests.

Persist the returned `bookings` and `standby` as the next active schedule. Commit them together with strikes keyed by booking ID, promotions and any receipts under the same campus lock. Repeating settlement on the new state at the same minute emits no further strikes or promotions. Replaying a stale input produces the same decisions, so durable exactly-once recording depends on that transaction. A skip describes current availability and may change between scans. Keep owners, skips and strikes out of public responses.

[Standby tests](../tests/standby.test.ts) cover the two- and three-projector outcomes, simultaneous releases, checked-in and lapsed plans, fresh and shortened grace, tie-breaking, and generated FIFO queues with replay checks.
