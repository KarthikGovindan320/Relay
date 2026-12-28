import { Rejection, type Campus, type Context } from "./campus.js";
import type { Booking, Unit } from "./allocation.js";

/** Physical custody outlives a reservation until the desk checks the tags back in. */
export function loans(state: Campus): Booking[] {
  return state.loans ?? [];
}
/** Keep unreturned items out of the available pool, including after their due date. */
export function onShelf(state: Campus): Unit[] {
  const held = new Set(loans(state).flatMap((b) => b.unitIds));
  return state.inventory.filter((u) => !held.has(u.id));
}
/** An overdue borrower must return the equipment before requesting more resources. */
export function requireClearance(state: Campus, owner: string): void {
  if (loans(state).some((b) => b.owner === owner && b.end <= state.now))
    throw new Rejection(409, "Return overdue equipment at the desk first.");
}
function issue(state: Campus, id: string): Booking {
  const booking = state.bookings.find((b) => b.id === id);
  if (!booking?.checkedIn || !booking.unitIds.length)
    throw new Rejection(409, "Check in a booking with equipment first.");
  requireClearance(state, booking.owner);
  const free = new Set(onShelf(state).map((u) => u.id));
  if (!booking.unitIds.every((tag) => free.has(tag)))
    throw new Rejection(409, "Equipment is still out on loan.");
  return booking;
}
type Desk = Extract<Context["command"], { action: "custody" }>;
/** Require the complete physical tag list for both handoff and return. */
export function custody(state: Campus, command: Desk): Campus {
  const { id, step, tags } = command;
  const held = loans(state);
  const booking =
    step === "issue" ? issue(state, id) : held.find((b) => b.id === id);
  if (!booking) throw new Rejection(409, "No outstanding loan.");
  const expected = booking.unitIds.toSorted().join(",");
  if (
    tags
      .toUpperCase()
      .split(/[\s,]+/)
      .sort()
      .join(",") !== expected
  )
    throw new Rejection(422, "Verify all equipment tags at the desk.");
  const message =
    id + " · " + (step === "issue" ? "Issued " : "Returned ") + expected;
  return {
    ...state,
    loans:
      step === "issue" ? [...held, booking] : held.filter((b) => b.id !== id),
    notices: [
      ...state.notices,
      { recipient: booking.owner, message },
      { recipient: "warden", message },
    ],
  };
}
