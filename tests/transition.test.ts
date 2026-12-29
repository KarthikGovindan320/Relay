import { assert, expect, it } from "vitest";
import {
  Rejection,
  type Campus,
  type Context,
  type Role,
} from "../src/domain/campus.js";
import { seed } from "../src/domain/seed.js";
import { transition } from "../src/domain/transition.js";

type Command = Context["command"];
const otp = "012345";
const venue = {
  action: "book",
  space: "auditorium",
  pool: "camera",
  quantity: 1,
  start: 100,
  duration: 60,
  title: "Movie night",
  people: 90,
} satisfies Command;
const first = "p-0000000001";
const approve = { action: "approve", id: first } satisfies Command;
const checkIn = {
  action: "checkin",
  id: "holder",
  code: otp,
} satisfies Command;
const cancel = { action: "cancel", id: "holder", reason: "" } satisfies Command;

function apply(state: Campus, role: Role, command: Command) {
  const ctx = { role, command, otp };
  const before = structuredClone({ state, ctx });
  const next = transition(state, ctx);
  expect({ state, ctx }).toEqual(before);
  expect(next.version).toBe(state.version + 1);
  expect(next.notices.slice(0, state.notices.length)).toEqual(state.notices);
  return next;
}

function reject(
  state: Campus,
  role: Role,
  command: Command,
  status: Rejection["status"],
) {
  const before = structuredClone(state);
  const attempt = () => transition(state, { role, command, otp });
  expect(attempt).toThrow(Rejection);
  expect(attempt).toThrow(expect.objectContaining({ status }));
  expect(state).toEqual(before);
}

function outcome(state: Campus, owner: string, message: string) {
  const copies = state.notices.filter((notice) => notice.message === message);
  expect(copies.map((notice) => notice.recipient)).toEqual([owner, "warden"]);
}

it.each([
  [false, "film", "b", "theatre", "theatre", "Available units: 2."],
  [true, "theatre", "theatre", "film", "b", "Space is busy."],
] as const)(
  "settles the demo at exactly ten minutes with all units free = %s",
  (free, winner, owner, waiting, other, reason) => {
    const initial = seed(100, free);
    reject(initial, "b", { action: "advance", minutes: 10 }, 403);
    const next = apply(initial, "warden", { action: "advance", minutes: 10 });
    expect(next.now).toBe(110);
    expect(next.bookings.at(-1)).toMatchObject({
      id: winner,
      start: 110,
      checkInBy: 120,
    });
    expect(next.standby).toEqual([
      initial.standby.find(({ plan }) => plan.id === waiting),
    ]);
    expect(next.strikes).toEqual([{ id: "holder", owner: "a" }]);
    outcome(next, "a", "holder · Missed check-in. Strike recorded.");
    outcome(next, other, `${waiting} · Skipped on standby. ${reason}`);
    outcome(
      next,
      owner,
      `${winner} · Promoted from standby. Booking confirmed.`,
    );
    const repeat = apply(next, "a", { action: "tick", now: 105 });
    expect(repeat).toEqual({ ...next, version: 2 });
    const expired = apply(repeat, "a", { action: "tick", now: 120 });
    expect(expired.strikes).toEqual([...next.strikes, { id: winner, owner }]);
  },
);

it("rechecks the whole pending bundle and gives late approvals only the remaining interval", () => {
  const pending = apply(seed(100, true), "a", venue);
  reject(pending, "b", approve, 403);
  reject({ ...pending, now: 160 }, "warden", approve, 409);
  const later = apply(pending, "a", { action: "tick", now: 155 });
  const granted = apply(later, "warden", approve);
  expect(granted.pending).toEqual([]);
  expect(granted.bookings.at(-1)).toMatchObject({
    id: first,
    owner: "a",
    space: "auditorium",
    unitIds: ["C1"],
    start: 155,
    end: 160,
    checkInBy: 160,
  });
  outcome(granted, "a", `${first} · Booking confirmed.`);
  reject(granted, "warden", approve, 409);
});

it("queues approval when equipment was taken and promotes the whole plan on owner cancellation", () => {
  const pending = apply(seed(100, true), "a", venue);
  const held = apply(pending, "b", { ...venue, space: "" });
  const queued = apply(held, "warden", approve);
  expect(queued.pending).toEqual([]);
  expect(queued.bookings).toEqual(held.bookings);
  expect(queued.standby.at(-1)).toMatchObject({
    plan: { id: first, owner: "a" },
  });
  outcome(queued, "a", `${first} · Approved standby. Available units: 0.`);
  const next = apply(queued, "b", { ...cancel, id: "p-0000000002" });
  expect(next.bookings.at(-1)).toMatchObject({
    id: first,
    space: "auditorium",
    unitIds: ["C1"],
  });
  outcome(next, "b", "p-0000000002 · Cancelled by owner.");
  outcome(next, "a", `${first} · Promoted from standby. Booking confirmed.`);
});

it("requires a reason for overrides and delivers it only to the holder and warden", () => {
  const state = seed(100, false);
  reject(state, "b", cancel, 403);
  reject(state, "warden", { ...cancel, reason: "   " }, 422);
  const next = apply(state, "warden", {
    ...cancel,
    reason: "Duplicate reservation",
  });
  expect(next.strikes).toEqual([]);
  expect(next.bookings.at(-1)?.id).toBe("film");
  outcome(next, "a", "holder · Cancelled by warden. Duplicate reservation");
  reject(next, "a", cancel, 409);
});

it("allows owners to withdraw standby and pending plans", () => {
  const pending = apply(seed(100, true), "a", venue);
  const withdrawn = apply(pending, "a", { ...cancel, id: first });
  expect(withdrawn.pending).toEqual([]);
  const next = apply(withdrawn, "b", { ...cancel, id: "film" });
  expect(next.standby.map((entry) => entry.plan.id)).toEqual(["theatre"]);
  expect(next.bookings).toEqual(pending.bookings);
});

it("does not refund daily quota for cancelled requests after serialization", () => {
  let state = seed(100, true);
  for (let i = 0; i < 3; i++) {
    const pending = apply(state, "a", venue);
    const [request] = pending.pending;
    assert.isDefined(request);
    state = apply(pending, "a", { ...cancel, id: request.id });
  }
  const saved = JSON.parse(JSON.stringify(state)) as Campus;
  expect(saved).toEqual(state);
  reject(saved, "a", venue, 409);
});

it("checks ownership, OTP and the half-open check-in window before confirming once", () => {
  const state = seed(100, false);
  reject(state, "b", checkIn, 403);
  reject(state, "warden", checkIn, 403);
  reject(state, "a", { ...checkIn, code: "123456" }, 403);
  reject(state, "a", { ...checkIn, id: "film" }, 409);
  reject({ ...state, now: 99 }, "a", checkIn, 409);
  reject({ ...state, now: 110 }, "a", checkIn, 409);
  const next = apply(state, "a", checkIn);
  expect(next.bookings[0]?.checkedIn).toBe(true);
  expect(next.bookings[1]).toEqual(state.bookings[1]);
  outcome(next, "a", "holder · Checked in.");
  reject(next, "a", checkIn, 409);
  expect(
    apply({ ...state, now: 109 }, "a", checkIn).bookings[0]?.checkedIn,
  ).toBe(true);
});

it("retires checked-in bookings, pending plans and standby without strikes or duplicate notices", () => {
  const checked = apply(seed(100, true), "a", checkIn);
  const pending = apply(checked, "b", venue);
  const ended = apply(pending, "b", { action: "tick", now: 220 });
  expect(ended).toMatchObject({
    bookings: [],
    pending: [],
    standby: [],
    strikes: [],
  });
  outcome(ended, "a", "holder · Booking ended.");
  outcome(ended, "b", "film · Standby request expired.");
  outcome(ended, "b", "p-0000000002 · Request expired before approval.");
  expect(apply(ended, "a", { action: "tick", now: 221 }).notices).toEqual(
    ended.notices,
  );
});

it("keeps a closed space out of circulation until reopened, then promotes the first fit", () => {
  const state = seed(100, false);
  const close = {
    ...cancel,
    close: "space",
    reason: "Electrical repairs",
  } as const;
  reject(state, "a", close, 403);
  reject(state, "warden", { ...close, id: "loan" }, 409);
  const closed = apply(state, "warden", close);
  expect(closed.standby).toHaveLength(2);
  expect(closed.bookings.at(-1)).toMatchObject({
    owner: "warden",
    space: "seminar",
    unitIds: [],
    end: 220,
  });
  outcome(closed, "a", "holder · Space closed by warden. Electrical repairs");
  const id = "closed-1";
  reject(closed, "warden", { ...close, id }, 409);
  const reopened = apply(closed, "warden", {
    ...cancel,
    id,
    reason: "Repair complete",
  });
  expect(reopened.bookings.at(-1)?.id).toBe("film");
  expect(
    apply(closed, "warden", { action: "tick", now: 220 }).bookings,
  ).toEqual([]);
});
