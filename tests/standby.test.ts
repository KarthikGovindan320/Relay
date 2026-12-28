import * as fc from "fast-check";
import { expect, it } from "vitest";
import type { Booking, PlanRequest } from "../src/domain/allocation.js";
import {
  settle,
  type Schedule,
  type StandbyEntry,
} from "../src/domain/standby.js";

const units = ["B", "A", "C"].map((id) => ({ id, pool: "projector" }));
const two = units.slice(0, 2);
const plan: PlanRequest = {
  id: "film",
  owner: "film club",
  space: "hall",
  pool: "projector",
  quantity: 2,
  start: 100,
  end: 160,
};
const holder: Booking = {
  ...plan,
  id: "original",
  owner: "debate club",
  checkedIn: false,
  checkInBy: 110,
  unitIds: ["A", "B"],
};
const first: StandbyEntry = {
  enqueuedAt: 80,
  plan: { ...plan, id: "theatre", owner: "theatre club", quantity: 3 },
};
const film = { enqueuedAt: 90, plan };
const schedule: Schedule = { bookings: [holder], standby: [film, first] };

it("keeps both requests queued one minute before the deadline", () => {
  expect(settle(schedule, two, 109)).toEqual({
    bookings: [holder],
    standby: [first, film],
    promoted: [],
    strikes: [],
    skipped: [
      { id: "theatre", reason: "space-busy" },
      { id: "film", reason: "space-busy" },
    ],
    lapsed: [],
  });
});

it("strikes once at minute ten and gives the first feasible group fresh grace", () => {
  const before = structuredClone(schedule);
  const next = settle(schedule, two, 110);
  const booking = {
    ...plan,
    start: 110,
    unitIds: ["A", "B"],
    checkedIn: false,
    checkInBy: 120,
  };
  expect(next).toEqual({
    bookings: [booking],
    standby: [first],
    promoted: [booking],
    strikes: [{ id: "original", owner: "debate club" }],
    skipped: [{ id: "theatre", reason: "pool-shortage", available: 2 }],
    lapsed: [],
  });
  expect(schedule).toEqual(before);
  expect(settle(next, two, 110)).toMatchObject({ strikes: [], promoted: [] });
  expect(settle(next, units, 119).bookings).toEqual([booking]);
  const later = settle(next, units, 120);
  expect(later.strikes).toEqual([{ id: "film", owner: "film club" }]);
  expect(later.promoted).toEqual([
    {
      ...first.plan,
      start: 120,
      unitIds: ["A", "B", "C"],
      checkedIn: false,
      checkInBy: 130,
    },
  ]);
});

it("awards the earlier request when three units are available at release", () => {
  const next = settle(schedule, units, 110);
  expect(next.promoted.map((b) => b.id)).toEqual(["theatre"]);
  expect(next.standby).toEqual([film]);
  expect(next.skipped).toEqual([{ id: "film", reason: "space-busy" }]);
});

it("protects checked-in plans and retires them at end without strikes", () => {
  const checked = { ...holder, checkedIn: true };
  const current = { ...schedule, bookings: [checked] };
  expect(settle(current, units, 110)).toMatchObject({
    strikes: [],
    bookings: [checked],
    promoted: [],
  });
  expect(settle(current, units, 160)).toEqual({
    bookings: [],
    standby: [],
    strikes: [],
    promoted: [],
    skipped: [],
    lapsed: ["theatre", "film"],
  });
});

it("caps late grace at end, including when the next sweep runs late", () => {
  const next = settle(schedule, two, 159);
  expect(next.promoted).toMatchObject([
    { id: "film", start: 159, checkInBy: 160 },
  ]);
  const after = settle(next, two, 162);
  expect(after.strikes).toEqual([{ id: "film", owner: "film club" }]);
  expect(after.lapsed).toEqual(["theatre"]);
  expect(settle(after, two, 163).strikes).toEqual([]);
});

it("breaks enqueue ties by ID and admits adjacent plans without starting grace early", () => {
  const future = {
    enqueuedAt: 91,
    plan: { ...plan, id: "next", start: 160, end: 200 },
  };
  const tied = { ...first, enqueuedAt: 90 };
  for (const standby of [
    [tied, film, future],
    [film, tied, future],
  ]) {
    const next = settle({ bookings: [], standby }, units, 95);
    expect(next.promoted).toMatchObject([
      { id: "film", start: 100, checkInBy: 110 },
      { id: "next", start: 160, checkInBy: 170 },
    ]);
    expect(next.standby).toEqual([tied]);
  }
});

it("rejects fractional clock values", () => {
  expect(() => settle(schedule, units, 109.9)).toThrow(RangeError);
});

it("fills a shared pool in FIFO order without losing skipped requests or assigning a unit twice", () => {
  return fc.assert(
    fc.property(
      fc.array(fc.integer({ min: 1, max: 4 }), { maxLength: 20 }),
      (quantities) => {
        const queue = quantities.map((quantity, index) => ({
          enqueuedAt: index,
          plan: { ...plan, id: String(index), space: null, quantity },
        }));
        const next = settle(
          { bookings: [], standby: queue.toReversed() },
          units,
          110,
        );
        let remaining = units.length;
        const granted = queue.filter(({ plan }) => {
          if (plan.quantity > remaining) return false;
          remaining -= plan.quantity;
          return true;
        });
        expect(next.promoted.map((b) => b.id)).toEqual(
          granted.map((e) => e.plan.id),
        );
        expect(next.standby).toEqual(queue.filter((e) => !granted.includes(e)));
        const ids = next.bookings.flatMap((b) => b.unitIds);
        expect(ids).toHaveLength(units.length - remaining);
        expect(new Set(ids).size).toBe(ids.length);
        const replay = settle(next, units, 110);
        expect(replay.bookings).toEqual(next.bookings);
        expect(replay.promoted).toEqual([]);
        expect(replay.strikes).toEqual([]);
      },
    ),
  );
});

it("releases all simultaneous no-shows before testing the first bundle", () => {
  const room = { ...holder, pool: null, quantity: 0, unitIds: [] };
  const gear = { ...holder, id: "gear", owner: "chess club", space: null };
  const next = settle({ bookings: [room, gear], standby: [film] }, two, 110);
  expect(next.strikes).toEqual([
    { id: "original", owner: "debate club" },
    { id: "gear", owner: "chess club" },
  ]);
  expect(next.promoted).toMatchObject([
    { id: "film", space: "hall", unitIds: ["A", "B"] },
  ]);
  expect(settle(next, two, 110).strikes).toEqual([]);
});
