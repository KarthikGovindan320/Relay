import { transition } from "../src/domain/transition.js";
import { statusPage } from "../server/status.js";
import { schedule } from "../server/schedule.js";
import { expect, it } from "vitest";
import { dashboard } from "../server/dashboard.js";
import { seed } from "../src/domain/seed.js";
import { settle } from "../src/domain/standby.js";
import type { Role } from "../src/domain/campus.js";

const now = Date.UTC(2026, 11, 28, 18, 25) / 60_000;
const screen = (minute: number, all: boolean) => ({
  ...seed(minute, all),
  formKey: "form",
});
const view = {
  role: "a" as Role,
  otp: "123456",
  share: "https://relay.test/status?a=1&b=2",
};

it("renders a script-free dashboard in India time with a native role switch and resets", () => {
  const html = dashboard({ ...seed(now, false), formKey: "form" }, view);
  expect(html).toContain('<link rel="stylesheet" href="/dashboard.css">');
  expect(html).not.toMatch(/<script|<style| style=| onclick=/);
  expect(html).toContain("28 Dec, 23:55 IST");
  expect(html).toContain("Check in by 29 Dec, 00:05");
  expect(html).toContain('method="post" action="/api/demo"');
  expect(html).toContain('name="role" value="a" aria-pressed="true">Student A');
  expect(html).toContain(
    'name="role" value="b" aria-pressed="false">Student B',
  );
  expect(html).toContain(
    'name="role" value="warden" aria-pressed="false">Admin/Warden',
  );
  expect(html).toContain('method="post" action="/api/reset"');
  expect(html).toContain('name="stock" value="2"');
  expect(html).toContain('name="stock" value="3"');
  expect(html).toContain('href="https://relay.test/status?a=1&amp;b=2"');
  expect(html).toContain(
    `href="https://wa.me/?text=${encodeURIComponent(view.share)}"`,
  );
});

it.each(["javascript:alert(1)", "//relay.test"])(
  "omits unsafe share links (%s)",
  (share) => {
    const html = dashboard(
      { ...seed(now, false), formKey: "form" },
      { ...view, share },
    );
    expect(html).not.toContain("Read-only status");
    expect(html).not.toContain("wa.me");
  },
);

it.each([
  [false, "2 of 3", "Film Club"],
  [true, "3 of 3", "Theatre Club"],
] as const)(
  "shows real projector stock and the handoff with all free = %s",
  (allFree, availability, winner) => {
    const campus = screen(now, allFree);
    const html = dashboard(campus, view);
    expect(html).toContain("Seminar Hall 2");
    expect(html).toContain(`${availability}</strong> projectors free now`);
    expect(html).toContain(allFree ? "Gear ready" : "1 short");
    expect(html).toContain("Film Club");
    expect(html).toContain("Theatre Club");
    const result = settle(campus, campus.inventory, now + 10);
    const after = dashboard(
      {
        ...campus,
        now: now + 10,
        bookings: [...result.bookings],
        standby: [...result.standby],
      },
      view,
    );
    expect(after).toContain(`${winner} · Check in by 29 Dec, 00:15`);
    expect(after).toContain("0 of 3");
    expect(after).toContain("Booked");
    expect(after).toContain("On standby");
  },
);

it("only counts active loans and reflects checked-in and vacated rooms", () => {
  const campus = screen(now, false);
  campus.bookings = campus.bookings.map((b) => ({ ...b, checkedIn: true }));
  expect(dashboard(campus, view)).toContain("Checked in until 29 Dec, 01:55");
  const empty = dashboard({ ...campus, now: now + 120, standby: [] }, view);
  expect(empty).toContain("Available now");
  expect(empty).toContain("3 of 3");
  expect(empty).toContain("Off standby");
});

it("shows closed slots without publishing a private reason", () => {
  const state = transition(screen(now, false), {
    role: "warden",
    otp: "",
    command: {
      action: "cancel",
      close: "space",
      id: "holder",
      reason: "Maintenance",
    },
  });
  expect(statusPage(state)).toContain("Closed");
  expect(statusPage(state)).not.toContain("Maintenance");
  expect(schedule(state)).toContainEqual(
    expect.objectContaining({ status: "closed" }),
  );
  const html = dashboard(
    { ...state, formKey: "key" },
    { ...view, role: "warden" },
  );
  expect(html).toContain("Closed until");
  expect(html).toContain("Reopen space");
});
