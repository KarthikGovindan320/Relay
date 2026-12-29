import { expect, it } from "vitest";
import { session, cookie, publicId, sign, otp } from "../server/session.js";
import { statusPage } from "../server/status.js";
import { seed } from "../src/domain/seed.js";
const id = crypto.randomUUID();
it("separates anonymous access, role sessions and single-version codes", () => {
  const user = {
    id,
    role: "b",
    mode: "demo",
    expires: Date.now() + 60000,
  } as const;
  const token = cookie("test", user, true);
  expect(token).toContain("; Secure");
  expect(cookie("test", user, false)).not.toContain("; Secure");
  expect(session("test", "other=x; " + token)).toEqual(user);
  for (const bad of [
    "",
    token.replace(".b.", ".a."),
    token.replace(".b.", ".bogus."),
    "relay=" + id + ".a.x",
  ])
    expect(session("test", bad)).toBeNull();
  expect(publicId("test", id + "." + sign("test", "share", id))).toBe(id);
  expect(publicId("test", token)).toBeNull();
  expect(otp("test", id, 1)).toMatch(/^\d{6}$/);
  expect(otp("test", "fixed", 1)).not.toBe(otp("test", "fixed", 2));
});
it("shows live counts without event details", () => {
  const state = seed(120, false);
  state.spaces.push({
    id: "extra",
    name: "<test>",
    capacity: 1,
    kind: "venue",
  });
  expect(statusPage(state)).toContain("2 of 3 free");
  expect(statusPage(state)).toContain("&lt;test&gt;");
  expect(statusPage(state)).toContain("In use");
  expect(statusPage(state)).not.toMatch(/Theatre|Film Club|Debate/);
  expect(statusPage({ ...state, now: 240 })).toContain("3 of 3 free");
  expect(statusPage({ ...state, now: 119 })).not.toContain("In use");
});
