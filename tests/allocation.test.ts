import * as fc from "fast-check";
import { expect, it } from "vitest";
import {
  allocate,
  type Busy,
  type PlanRequest,
  type Unit,
} from "../src/domain/allocation.js";

const plan: PlanRequest = {
  id: "film",
  owner: "club",
  start: 100,
  end: 160,
  space: "hall",
  pool: "projector",
  quantity: 2,
};
const inventory: Unit[] = [
  { id: "B", pool: "projector" },
  { id: "A", pool: "projector" },
  { id: "C", pool: "speaker" },
];
const hold: Busy = { space: "hall", unitIds: ["A"], start: 99, end: 101 };

it("assigns the whole plan across adjacent holds in stable unit order", () => {
  const busy = [
    { ...hold, end: 100 },
    { ...hold, start: 160, end: 170 },
  ];
  expect(allocate(plan, inventory, busy)).toEqual({
    ok: true,
    booking: { ...plan, unitIds: ["A", "B"], checkedIn: false, checkInBy: 110 },
  });
});

it("returns no partial grant or competing identity on either conflict", () => {
  expect(allocate(plan, inventory, [hold])).toEqual({
    ok: false,
    reason: "space-busy",
  });
  expect(allocate(plan, inventory, [{ ...hold, space: "court" }])).toEqual({
    ok: false,
    reason: "pool-shortage",
    available: 1,
  });
});

it("allows a court alone and limits check-in to its end", () => {
  const court = { ...plan, space: "court", pool: null, quantity: 0, end: 105 };
  expect(allocate(court, [], [hold])).toEqual({
    ok: true,
    booking: { ...court, unitIds: [], checkedIn: false, checkInBy: 105 },
  });
});

it("allows concurrent equipment-only requests with separate physical units", () => {
  const gear = { ...plan, space: null, quantity: 1 };
  expect(allocate(gear, inventory, [{ ...hold, space: null }])).toEqual({
    ok: true,
    booking: { ...gear, unitIds: ["B"], checkedIn: false, checkInBy: 110 },
  });
});

it.each([
  { start: 0.5 },
  { end: Infinity },
  { end: 100 },
  { end: 99 },
  { quantity: 1.5 },
  { quantity: -1 },
  { quantity: 0 },
  { pool: null },
  { space: null, pool: null, quantity: 0 },
])("rejects invalid plan fields %j", (fields) => {
  expect(() => allocate({ ...plan, ...fields }, inventory, [])).toThrow(
    RangeError,
  );
});

it("allocates exactly the requested number of distinct free units or none", () => {
  return fc.assert(
    fc.property(
      fc.array(fc.integer({ min: 0, max: 12 })),
      fc.array(fc.integer({ min: 0, max: 12 })),
      fc.integer({ min: 1, max: 8 }),
      (ids, occupied, quantity) => {
        const units = ids.map((id) => ({ id: String(id), pool: "projector" }));
        const busy = [{ ...hold, space: null, unitIds: occupied.map(String) }];
        const request = { ...plan, quantity };
        const result = allocate(request, units, busy);
        expect(allocate(request, units.toReversed(), busy)).toEqual(result);
        const free = new Set(
          ids.filter((id) => !occupied.includes(id)).map(String),
        );
        expect(result.ok).toBe(free.size >= quantity);
        if (result.ok) {
          const selected = result.booking.unitIds;
          expect(selected).toHaveLength(quantity);
          expect(new Set(selected).size).toBe(quantity);
          expect(selected.every((id) => free.has(id))).toBe(true);
        } else {
          expect(result).toEqual({
            ok: false,
            reason: "pool-shortage",
            available: free.size,
          });
        }
      },
    ),
  );
});

it("requires the same physical unit to be free throughout the plan", () => {
  const busy = [
    { space: null, unitIds: ["A"], start: 100, end: 130 },
    { space: null, unitIds: ["B"], start: 130, end: 160 },
  ];
  expect(allocate({ ...plan, quantity: 1 }, inventory, busy)).toEqual({
    ok: false,
    reason: "pool-shortage",
    available: 0,
  });
});
