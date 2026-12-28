import { it, expect } from "vitest";
import { role, command, Rejection } from "../src/domain/campus.js";
it("accepts only known roles and closed command shapes", () => {
  expect(role.parse("warden")).toBe("warden");
  expect(role.safeParse("admin").success).toBe(false);
  expect(command.parse({ action: "advance", minutes: "10" })).toEqual({
    action: "advance",
    minutes: 10,
  });
  expect(
    command.safeParse({ action: "approve", id: "p1", role: "warden" }).success,
  ).toBe(false);
  expect(new Rejection(409, "Busy")).toMatchObject({
    status: 409,
    message: "Busy",
  });
});
import { seed, labels, type Change } from "../src/domain/seed.js";
import { settle } from "../src/domain/standby.js";
it.each([
  [false, "film"],
  [true, "theatre"],
] as const)("demonstrates the inventory counterfactual %s", (free, winner) => {
  const campus = seed(100, free);
  const choose: Change = (state, ctx) => ({
    ...state,
    notices: [{ recipient: ctx.role, message: labels[ctx.role] }],
  });
  expect(
    choose(campus, {
      role: "b",
      command: { action: "tick", now: 110 },
      otp: "",
    }).notices[0]?.message,
  ).toBe("Student B");
  expect(
    settle(campus, campus.inventory, 110).promoted.map((p) => p.id),
  ).toEqual([winner]);
});
