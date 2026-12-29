import { expect, it } from "vitest";
import { transition } from "../src/domain/transition.js";
import { seed } from "../src/domain/seed.js";
import { loans, onShelf } from "../src/domain/custody.js";
import { statusPage } from "../server/status.js";
import { dashboard } from "../server/dashboard.js";
import type { Campus, Role, Context } from "../src/domain/campus.js";

const step = (s: Campus, command: Context["command"], role: Role = "warden") =>
  transition(s, { role, otp: "123456", command });
const take = {
  action: "custody",
  id: "film",
  step: "issue",
  tags: "p2, P1",
} as const;
const give = { ...take, step: "return" } as const;
const view = (s: Campus, role: Role) =>
  dashboard(
    { ...s, formKey: "form" },
    { role, otp: "123456", share: "https://example.org/status" },
  );
it("keeps custody until the desk verifies all tags, including after expiry", () => {
  const state = step(seed(100, false), { action: "advance", minutes: 10 });
  expect(() => step(state, take)).toThrow("Check in");
  expect(() => step(state, give)).toThrow("No outstanding");
  const checked = step(
    state,
    { action: "checkin", id: "film", code: "123456" },
    "b",
  );
  expect(view(checked, "warden")).toContain("Verify handoff");
  expect(view(checked, "b")).not.toContain("Verify handoff");
  expect(() => step(checked, take, "b")).toThrow("Warden");
  expect(() => step(checked, { ...take, tags: "P1,P1" })).toThrow("Verify all");
  const issued = step(checked, take);
  expect(loans(issued)).toHaveLength(1);
  expect(() => step(issued, take)).toThrow("still out");
  expect(() =>
    step(issued, { action: "cancel", id: "film", reason: "Repair" }),
  ).toThrow("return");
  expect(view(issued, "warden")).toContain("Verify return");
  expect(view(issued, "b")).toContain("Due");
  expect(view(issued, "a")).not.toContain("Equipment on loan");
  const late = step(issued, { action: "tick", now: 220 });
  expect(statusPage(late)).toContain("1 of 3 free");
  expect(view(late, "b")).toContain("Overdue");
  const request = {
    action: "book",
    space: "",
    pool: "projector",
    quantity: 2,
    start: 220,
    duration: 60,
    title: "",
    people: 1,
  } as const;
  expect(() => step(late, request, "b")).toThrow("overdue");
  const waiting = step(late, request, "a");
  expect(waiting.standby).toHaveLength(1);
  const released = step(waiting, give);
  expect(onShelf(released)).toHaveLength(5);
  expect(released.bookings[0]?.owner).toBe("a");
  expect(
    step(released, { ...request, pool: "camera", quantity: 1 }, "b").bookings,
  ).toHaveLength(2);
});
it("does not offer a handoff for a space alone", () => {
  const state = step(
    seed(100, true),
    { action: "checkin", id: "holder", code: "123456" },
    "a",
  );
  expect(view(state, "warden")).not.toContain("Verify handoff");
});

it("closes a room during an event without releasing its issued tags", () => {
  const promoted = step(seed(100, false), { action: "advance", minutes: 10 });
  const checked = step(
    promoted,
    { action: "checkin", id: "film", code: "123456" },
    "b",
  );
  const issued = step(checked, take);
  const close = {
    action: "cancel",
    close: "space",
    id: "film",
    reason: "Leaking roof",
  } as const;
  expect(() => step(issued, close, "b")).toThrow("Warden");
  const closed = step(issued, close);
  expect(loans(closed)).toEqual(loans(issued));
  expect(view(closed, "b")).toContain("Leaking roof");
  expect(view(closed, "b")).toContain("Equipment on loan");
  expect(view(closed, "warden")).toContain("Verify return");
  expect(statusPage(closed)).toContain("0 of 3 free");
  expect(statusPage(closed)).not.toContain("Leaking roof");
  const returned = step(closed, give);
  expect(loans(returned)).toEqual([]);
  expect(statusPage(returned)).toContain("2 of 3 free");
  expect(returned.bookings).toContainEqual(
    expect.objectContaining({ owner: "warden", space: "seminar", unitIds: [] }),
  );
});
