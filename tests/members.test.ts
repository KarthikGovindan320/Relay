import { it, expect } from "vitest";
import { memberName, seats, invite, canSettle } from "../src/domain/members.js";
import { emptyDesk, seed } from "../src/domain/seed.js";
import { transition } from "../src/domain/transition.js";
import { dashboard } from "../server/dashboard.js";
import { passes, redeem } from "../server/session.js";

it("keeps all 100 seats distinct and earlier passes stable", () => {
  const now = Math.floor(Date.now() / 60_000);
  const user = {
    role: "warden",
    mode: "desk",
    expires: Date.now() + 86400000,
    id: crypto.randomUUID(),
  } as const;
  let state = emptyDesk(now, "Sports");
  const original = passes("secret", user, state);
  for (let i = 3; i <= 100; i++) state = invite(state, "Member " + String(i));
  const tokens = passes("secret", user, state);
  expect(tokens.slice(0, 2)).toEqual(original);
  expect(
    new Set(tokens.map((token) => redeem("secret", token).role)).size,
  ).toBe(100);
  expect(seats(state)).toHaveLength(100);
  expect(memberName(state, "seat-98")).toBe("Member 100");
  expect(() => invite(state, "One too many")).toThrow("100 students");
  expect(
    dashboard(
      { ...state, formKey: "scope" },
      {
        role: "warden",
        otp: () => "000000",
        passes: tokens,
        share: "https://relay.test/share",
      },
    ),
  ).toContain("Desk capacity reached");
});
it("allows only staff to add distinct aliases to a shared desk", () => {
  const state = emptyDesk(100, "Sports");
  const command = { action: "invite", name: "Mira Patel" } as const;
  const ctx = { role: "warden", command, otp: "" } as const;
  expect(() => transition(state, { ...ctx, role: "a" })).toThrow("Warden");
  expect(() => transition(seed(100, false), ctx)).toThrow("shared desk");
  const next = transition(state, ctx);
  expect(next.version).toBe(1);
  for (const alias of ["mira   PATEL", "Student A", "Admin/Warden"])
    expect(() => invite(next, alias)).toThrow("distinct");
  expect(memberName(state, "seat-1")).toBe("seat-1");
  expect(memberName(next, "seat-1")).toBe("Mira Patel");
  expect(canSettle({ action: "tick", now: 1440 })).toBe(true);
});
