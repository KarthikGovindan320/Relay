import { expect, it } from "vitest";
import * as fc from "fast-check";
import { Rejection, type Context } from "../src/domain/campus.js";
import { seed, emptyDesk } from "../src/domain/seed.js";
import { submit } from "../src/domain/requests.js";

const court = {
  action: "book",
  space: "squash",
  pool: "",
  quantity: 0,
  start: 100,
  duration: 60,
  title: "",
  people: 0,
} satisfies Context["command"];
const gear = { ...court, space: "", pool: "projector", quantity: 2 };
const venue = { ...gear, space: "seminar", title: "Meeting", people: 100 };

it.each([
  { space: "unknown" },
  { people: 3 },
  { space: "" },
  { quantity: 1 },
  { pool: "unknown", quantity: 1 },
  { pool: "camera" },
  { ...gear, quantity: 4 },
  { ...gear, quantity: 1.5 },
  { start: 97 },
  { start: 1541 },
  { start: 100.5 },
  { duration: 120 },
  { ...gear, duration: 90 },
  { ...gear, duration: 300 },
  { ...venue, title: "   " },
  { ...venue, people: 0 },
  { ...venue, people: 101 },
  { ...venue, people: 1.5 },
])("rejects invalid requests before allocating %o", (fields) => {
  const state = seed(100, true);
  const apply = () => submit(state, "a", { ...court, ...fields });
  expect(apply).toThrow(Rejection);
  expect(apply).toThrow(expect.objectContaining({ status: 422 }));
  expect(state).toEqual(seed(100, true));
});

it("limits booking to student roles", () => {
  expect(() => submit(seed(100, true), "warden", court)).toThrow(
    expect.objectContaining({ status: 403 }),
  );
});

it("holds no resources for a venue, checks capacity inclusively and records the event", () => {
  const state = seed(100, true);
  const next = submit(state, "b", {
    ...venue,
    space: "auditorium",
    people: 400,
    duration: 240,
  });
  expect(next.bookings).toEqual(state.bookings);
  expect(next.standby).toEqual(state.standby);
  expect(next.pending).toMatchObject([
    { space: "auditorium", owner: "b", pool: "projector", end: 340 },
  ]);
  expect(next.events["p-0000000001"]).toEqual({
    title: "Meeting",
    people: 400,
  });
  expect(next.notices.map((notice) => notice.recipient)).toEqual([
    "b",
    "warden",
  ]);
  expect(() => submit(next, "b", { ...venue, space: "auditorium" })).toThrow(
    /already/,
  );
  expect(state).toEqual(seed(100, true));
});

it("clamps two-minute form drift and allows a start exactly 24 hours away", () => {
  const now = submit(seed(100, true), "a", { ...court, start: 98 });
  expect(now.bookings.at(-1)).toMatchObject({
    start: 100,
    end: 160,
    checkInBy: 110,
    pool: null,
  });
  const later = submit(seed(100, true), "a", { ...court, start: 1540 });
  expect(later.bookings.at(-1)).toMatchObject({ start: 1540, end: 1600 });
});

it("grants gear alone and rejects overlapping repeats even with a different quantity", () => {
  return fc.assert(
    fc.property(
      fc.integer({ min: 1, max: 4 }),
      fc.integer({ min: 0, max: 59 }),
      (hours, drift) => {
        const next = submit(seed(100, true), "a", {
          ...gear,
          duration: hours * 60,
        });
        expect(next.bookings.at(-1)).toMatchObject({
          space: null,
          unitIds: ["P1", "P2"],
          end: 100 + hours * 60,
        });
        expect(() =>
          submit(next, "a", { ...gear, quantity: 1, start: 100 + drift }),
        ).toThrow(/already/);
      },
    ),
  );
});

it.each([
  [court, "Space is busy."],
  [gear, "Available units: 1."],
] as const)(
  "queues a competing request with a private explanation for %o",
  (request, reason) => {
    const held = submit(seed(100, true), "a", request);
    const queued = submit({ ...held, version: 1 }, "b", request);
    expect(queued.bookings).toEqual(held.bookings);
    expect(queued.standby.at(-1)).toMatchObject({
      plan: { owner: "b", id: "p-0000000002" },
      enqueuedAt: 100,
    });
    expect(queued.notices.slice(-2)).toEqual(
      ["b", "warden"].map((recipient) => ({
        recipient,
        message: `p-0000000002 · Approved standby. ${reason}`,
      })),
    );
    expect(() => submit(queued, "b", request)).toThrow(/already/);
  },
);

it("counts three accepted requests per owner across snapshots and resets on the next demo day", () => {
  let state = seed(100, true);
  for (let index = 0; index < 3; index++)
    state = submit({ ...state, version: index }, "a", {
      ...court,
      start: 100 + index * 60,
    });
  const saved = structuredClone(state);
  expect(() => submit(saved, "a", gear)).toThrow(/Daily limit/);
  expect(submit(saved, "b", gear).bookings.at(-1)?.owner).toBe("b");
  const tomorrow = submit({ ...saved, now: 1540 }, "a", {
    ...court,
    start: 1540,
  });
  expect(tomorrow.bookings.at(-1)?.start).toBe(1540);
});

it("bounds complete plans to the original desk lifetime, even after refreshing", () => {
  const desk = { ...emptyDesk(100, "Club"), now: 160 };
  expect(submit(desk, "a", { ...court, start: 1480 }).bookings[0]?.end).toBe(
    1540,
  );
  for (const request of [court, venue, gear])
    expect(() => submit(desk, "a", { ...request, start: 1481 })).toThrow(
      "expires",
    );
});

it("resolves Now at submission after the user spends time on a form", () => {
  const state = { ...emptyDesk(100, "Desk"), now: 109 };
  expect(
    submit(state, "a", { ...court, start: "now" }).bookings[0],
  ).toMatchObject({ start: 109, end: 169 });
});
