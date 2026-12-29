import { it, expect } from "vitest";
import { command, type Role, type Campus } from "../src/domain/campus.js";
import { seed } from "../src/domain/seed.js";
import { dashboard } from "../server/dashboard.js";

const now = 30_000_000;
const otp = "004982";
function render(role: Role, state: Campus) {
  return dashboard(
    { ...state, formKey: "form" },
    { role, otp, share: "https://relay.test/share" },
  );
}

function scenario() {
  const campus = seed(now, false);
  campus.version = 72;
  campus.pending.push({
    id: "new",
    owner: "b",
    start: now + 60,
    end: now + 120,
    space: "auditorium",
    pool: "av-kit",
    quantity: 1,
  });
  campus.events["new"] = { title: "Talent show", people: 195 };
  campus.notices.push(
    { recipient: "a", message: "Student A receipt" },
    { recipient: "b", message: "Student B receipt" },
    { recipient: "warden", message: "Desk receipt" },
  );
  campus.strikes.push({ id: "old", owner: "b" });
  return campus;
}

// Check actual successful fields, including the first option of each native select.
function submissions(html: string) {
  return Array.from(
    html.matchAll(
      /<form method="post" action="\/api\/action"[^>]*>(.*?)<\/form>/gs,
    ),
    ([form]) => {
      const fields = new Map<string, string>();
      for (const [tag] of form.matchAll(
        /<input[^>]*>|<select.*?<\/select>/gs,
      )) {
        const name = /name="([^"]+)"/.exec(tag)?.[1];
        if (!name || fields.has(name))
          throw new Error("Missing or duplicate name");
        fields.set(name, /value="([^"]*)"/.exec(tag)?.[1] ?? "");
      }
      expect(fields.get("version")).toBe("72");
      fields.delete("version");
      expect(fields.get("scope")).toBe("form");
      fields.delete("scope");
      if (fields.has("code")) fields.set("code", otp);
      if (/Override reason|Maintenance reason/.test(form))
        fields.set("reason", "Flooding");
      if (fields.has("tags")) fields.set("tags", "P3");
      if (fields.has("title")) fields.set("title", "Concert");
      return command.parse(Object.fromEntries(fields));
    },
  );
}

it("gives Student A just the active check-in, their cancellation and a valid space-only request", () => {
  const html = render("a", scenario());
  expect(html).toContain("Debate Society");
  expect(html).toContain("Student A receipt");
  expect(html).not.toMatch(
    /004982|Talent show|Student B receipt|Desk receipt|Missed check-ins|override/i,
  );
  expect(submissions(html)).toEqual([
    { action: "checkin", id: "holder", code: otp },
    { action: "cancel", id: "holder", reason: "" },
    {
      action: "book",
      space: "seminar",
      title: "Concert",
      people: 1,
      start: "now",
      duration: 60,
      pool: "",
      quantity: 0,
    },
  ]);
});

it("gives Student B only their pending and standby requests, alerts and strikes", () => {
  const html = render("b", scenario());
  expect(html).not.toMatch(
    /Debate Society|004982|Student A receipt|Desk receipt|name="code"/,
  );
  expect(html).toContain("Talent show");
  expect(html).toContain("Student B receipt");
  expect(html).toContain("Missed check-ins · 1");
  expect(submissions(html)).toEqual([
    { action: "cancel", id: "new", reason: "" },
    { action: "cancel", id: "film", reason: "" },
    expect.objectContaining({ action: "book" }),
  ]);
});

it("shows the warden all plans, desk alerts, approval, reasoned overrides, clock and OTP", () => {
  const html = render("warden", scenario());
  expect(html).toContain(otp);
  expect(html).toContain("Desk receipt");
  expect(html).toContain("195 attending");
  expect(html).toContain("Equipment loan");
  expect(html).toContain("Equipment IDs · P3");
  expect(html).toContain('name="reason" required maxlength="120"');
  expect(submissions(html)).toEqual([
    { action: "advance", minutes: 10 },
    {
      action: "maintenance",
      space: "seminar",
      start: "now",
      duration: 60,
      reason: "Flooding",
    },
    { action: "approve", id: "new" },
    ...["new", "holder"].map((id) => ({
      action: "cancel",
      id,
      reason: "Flooding",
    })),
    { action: "custody", id: "loan", step: "issue", tags: "P3" },
    ...["loan", "theatre", "film"].map((id) => ({
      action: "cancel",
      id,
      reason: "Flooding",
    })),
  ]);
});

it("offers check-in only in the booking window and only once", () => {
  const campus = seed(now, true);
  for (const time of [now - 1, now + 10])
    expect(render("a", { ...campus, now: time })).not.toContain('name="code"');
  campus.bookings = campus.bookings.map((b) => ({ ...b, checkedIn: true }));
  expect(render("a", campus)).not.toContain('name="code"');
  campus.bookings = [];
  expect(render("a", campus)).toContain("No active plans.");
});

it("lists India half-hours for one day, bounded durations, capacities and gear", () => {
  const html = render("a", seed(now, true));
  const start =
    /<select name="start" required>(.*?)<\/select>/s.exec(html)?.[1] ?? "";
  const values = Array.from(start.matchAll(/value="(\d+)"/g), (match) =>
    Number(match[1]),
  );
  expect(values).toEqual(
    Array.from({ length: 48 }, (_, i) => now + (i + 1) * 30),
  );
  const durations =
    /<select name="duration"[^>]*>(.*?)<\/select>/s.exec(html)?.[1] ?? "";
  expect(
    Array.from(durations.matchAll(/value="(\d+)"/g), (match) =>
      Number(match[1]),
    ),
  ).toEqual([60, 120, 180, 240]);
  expect(html).toContain("Badminton Court 1 · up to 4");
  expect(html).toContain("Library Study Room · up to 6");
  expect(html).toContain("60-minute bookings only");
  expect(html).toContain('value="">Equipment only');
  expect(html).toContain('value="projector">Projector · 3 total');
  expect(html).toContain('value="camera">Camera · 1 total');
  expect(html).toContain('value="av-kit">AV kit · 1 total');
});

it("escapes untrusted plan fields, catalogs, notices and IDs in every HTML context", () => {
  const campus = scenario();
  const unsafe = `<img src=x onerror="bad()"> & '`;
  const safe = "&lt;img src=x onerror=&quot;bad()&quot;&gt; &amp; &#39;";
  campus.notices.push({ recipient: "b", message: unsafe });
  campus.events["film"] = { title: unsafe, people: 50 };
  campus.spaces.push({ id: unsafe, name: unsafe, capacity: 12, kind: "venue" });
  campus.inventory.push({ id: "X", pool: unsafe });
  campus.pending = campus.pending.map((p) => ({ ...p, id: unsafe }));
  const html = render("b", campus);
  expect(html).not.toContain("<img");
  expect(html).toContain(`<h3 id="plan-1">${safe}</h3>`);
  expect(html).toContain(`<p>${safe}</p>`);
  expect(html).toContain(`name="id" value="${safe}"`);
  expect(html).toContain(`value="${safe}">${safe} · up to 12`);
  expect(html).toContain(`value="${safe}">${safe} · 1 total`);
  expect(html).toContain("Space booking");
});

it("links each repeated action to its own plan heading", () => {
  const html = render("warden", scenario());
  const articles = [
    ...html.matchAll(/<article aria-labelledby="([^"]+)">(.*?)<\/article>/gs),
  ];
  expect(articles).toHaveLength(5);
  expect(new Set(articles.map(([, heading]) => heading)).size).toBe(5);
  for (const [article, heading] of articles) {
    expect(article).toContain(`<h3 id="${String(heading)}">`);
    expect(article).toContain(
      `aria-describedby="${String(heading)}">Override and cancel`,
    );
  }
});

it("stops offering starts that cannot fit before desk expiry", () => {
  const s = { ...seed(100, true), deskName: "Arts", now: 1480 };
  const html = render("a", s);
  expect(html).toContain("Finish by");
  expect(html).not.toContain('value="1500"');
  expect(render("a", { ...s, now: 1481 })).toContain("Bookings closed");
});
