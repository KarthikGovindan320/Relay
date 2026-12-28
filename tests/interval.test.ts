import { expect, it } from "vitest";
import * as fc from "fast-check";
import { overlaps } from "../src/domain/interval.js";
it("matches intersection length for positive duration intervals", () => {
  return fc.assert(
    fc.property(
      fc.integer(),
      fc.integer(),
      fc.integer({ min: 1, max: 100 }),
      (x, y, n) => {
        const a = { start: x, end: x + n },
          b = { start: y, end: y + n };
        expect(overlaps(a, b)).toBe(Math.abs(x - y) < n);
        expect(overlaps(a, b)).toBe(overlaps(b, a));
      },
    ),
  );
});
it("admits adjacent bookings but rejects partial overlap", () => {
  const a = { start: 0, end: 60 };
  expect(overlaps(a, { start: 60, end: 90 })).toBe(false);
  expect(overlaps(a, { start: 59, end: 90 })).toBe(true);
});
