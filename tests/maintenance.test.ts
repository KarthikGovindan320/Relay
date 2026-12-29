import { dashboard } from "../server/dashboard.js";
import { expect, it } from "vitest";
import { command, type Campus, type Context } from "../src/domain/campus.js";
import { emptyDesk } from "../src/domain/seed.js";
import { transition } from "../src/domain/transition.js";
import { statusPage } from "../server/status.js";
import { maintenanceForm } from "../server/dashboard-maintenance.js";
import { schedule } from "../server/schedule.js";

const desk = emptyDesk(100, "Sports");
const block = {
  action: "maintenance",
  space: "squash",
  start: "now",
  duration: 30,
  reason: "Replace window",
} as const;
function act(
  state: Campus,
  request: Context["command"],
  role: Context["role"] = "warden",
) {
  return transition(state, { command: request, role, otp: "" });
}
const court = {
  action: "book",
  space: "squash",
  start: "now",
  duration: 60,
  people: 2,
  title: "",
  pool: "",
  quantity: 0,
} as const;

it("validates the native form and limits the rendered scheduling window to the working desk", () => {
  expect(command.parse({ ...block, duration: "30" })).toEqual(block);
  const screen = { ...desk, formKey: "form", now: 1530 };
  const html = maintenanceForm(screen);
  expect(html).toContain('value="10"');
  expect(html).not.toContain('value="1560"');
  expect(maintenanceForm({ ...screen, now: 1540 })).toBe("");
  expect(maintenanceForm({ ...screen, now: 100 })).toContain('value="120"');
});

it("reserves only a known free space for a reasoned warden request inside the desk lifetime", () => {
  expect(() => act(desk, block, "b")).toThrow("Warden");
  for (const values of [
    { reason: "   " },
    { space: "camera" },
    { start: 99 },
    { duration: 0 },
    { start: 1530, duration: 11 },
  ])
    expect(() => act(desk, { ...block, ...values })).toThrow(
      expect.objectContaining({ status: 422 }),
    );
  const booked = act(desk, court, "a");
  expect(() => act(booked, { ...block, start: 159 })).toThrow(
    expect.objectContaining({ status: 409 }),
  );
  const adjacent = act(booked, { ...block, start: 160 });
  expect(adjacent.bookings).toHaveLength(2);
  expect(available(adjacent)).toBe("In use");
  expect(() => act(adjacent, { ...block, start: 170 })).toThrow("already");
  expect(
    act(desk, { ...block, start: 1530, duration: 10 }).bookings[0]?.end,
  ).toBe(1540);
});

function available(state: Campus) {
  return /<dt>Squash Court<\/dt><dd>([^<]+)<\/dd>/.exec(statusPage(state))?.[1];
}

it("starts and expires future maintenance on time without a strike or public reason", () => {
  const planned = act(desk, { ...block, start: 120 });
  expect(
    dashboard(
      { ...planned, formKey: "form" },
      { role: "warden", otp: "123456", share: "https://relay.test/status" },
    ),
  ).toContain("Maintenance scheduled");
  expect(available(planned)).toBe("Available");
  expect(maintenanceForm({ ...planned, formKey: "key" })).toContain(
    "Squash Court · free now",
  );
  expect(schedule(planned)).toEqual([
    expect.objectContaining({ status: "closed" }),
  ]);
  expect(planned.notices).toEqual([
    {
      recipient: "warden",
      message: "closed-1 · Maintenance · Squash Court · Replace window",
    },
  ]);
  const active = act(planned, { action: "tick", now: 149 });
  expect(available(active)).toBe("Closed");
  expect(maintenanceForm({ ...active, formKey: "key" })).toContain(
    "Squash Court · busy now",
  );
  expect(statusPage(active)).not.toContain(block.reason);
  const finished = act(active, { action: "tick", now: 150 });
  expect(available(finished)).toBe("Available");
  expect(finished.strikes).toEqual([]);
});

it("releases standby to the first eligible player on early reopening or scheduled expiry", () => {
  const closed = act(desk, block);
  const waiting = act(closed, court, "a");
  expect(waiting.standby).toHaveLength(1);
  const reopen = {
    action: "cancel",
    id: "closed-1",
    reason: "Repair complete",
  } as const;
  expect(() => act(waiting, reopen, "a")).toThrow("owner");
  for (const result of [
    act(waiting, reopen),
    act(waiting, { action: "tick", now: 130 }),
  ]) {
    expect(result.standby).toEqual([]);
    expect(result.bookings).toEqual([
      expect.objectContaining({
        owner: "a",
        space: "squash",
        start: result.now,
        end: 160,
      }),
    ]);
  }
});
