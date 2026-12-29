import { invite, returnsOnly, canSettle } from "./members.js";
import { maintenance } from "./maintenance.js";
import { custody, loans, onShelf } from "./custody.js";
import { Rejection, type Campus, type Context, type Role } from "./campus.js";
import {
  activePlans,
  admit,
  conflictReason,
  notices,
  submit,
} from "./requests.js";
import { settle } from "./standby.js";

type Command = Context["command"];
type Settlement = ReturnType<typeof settle>;

function requireWarden(role: Role): void {
  if (role !== "warden") throw new Rejection(403, "Warden access required.");
}

function approve(state: Campus, id: string): Campus {
  const plan = state.pending.find((item) => item.id === id);
  if (!plan || plan.end <= state.now)
    throw new Rejection(409, "This request is no longer awaiting approval.");
  const pending = state.pending.filter((item) => item.id !== id);
  return admit({ ...state, pending }, plan);
}

function checkIn(
  state: Campus,
  ctx: Context,
  command: Extract<Command, { action: "checkin" }>,
): Campus {
  const booking = state.bookings.find(({ id }) => id === command.id);
  if (!booking) throw new Rejection(409, "No active booking to check in.");
  if (booking.owner !== ctx.role)
    throw new Rejection(403, "Only the owner can check in.");
  if (booking.checkedIn) throw new Rejection(409, "Already checked in.");
  if (state.now < booking.start || state.now >= booking.checkInBy)
    throw new Rejection(409, "Outside the check-in window.");
  if (command.code !== ctx.otp)
    throw new Rejection(403, "Incorrect check-in code.");
  return {
    ...state,
    bookings: state.bookings.map((item) =>
      item === booking ? { ...item, checkedIn: true } : item,
    ),
    notices: [...state.notices, ...notices(booking, "Checked in.")],
  };
}

function queueNotices(
  state: Campus,
  result: Settlement,
  explain: boolean,
): Campus["notices"] {
  const skipped = new Map(result.skipped.map((skip) => [skip.id, skip]));
  const lapsed = new Set(result.lapsed);
  const updates: Campus["notices"] = [];
  for (const { plan } of state.standby) {
    const conflict = skipped.get(plan.id);
    if (conflict && explain)
      updates.push(
        ...notices(plan, `Skipped on standby. ${conflictReason(conflict)}`),
      );
    if (lapsed.has(plan.id))
      updates.push(...notices(plan, "Standby request expired."));
  }
  for (const booking of result.promoted)
    updates.push(
      ...notices(booking, "Promoted from standby. Booking confirmed."),
    );
  return updates;
}

function releaseNotices(state: Campus, result: Settlement): Campus["notices"] {
  const updates: Campus["notices"] = [];
  for (const strike of result.strikes)
    updates.push(...notices(strike, "Missed check-in. Strike recorded."));
  for (const booking of state.bookings)
    if (booking.checkedIn && booking.end <= state.now)
      updates.push(...notices(booking, "Booking ended."));
  return updates;
}

function sweep(state: Campus, released = false): Campus {
  const result = settle(state, onShelf(state), state.now);
  const updates = releaseNotices(state, result);
  // Routine clock ticks must not flood inboxes with unchanged conflicts.
  const explain = released || updates.length > 0 || result.promoted.length > 0;
  const pending = state.pending.filter((plan) => plan.end > state.now);
  for (const plan of state.pending)
    if (plan.end <= state.now)
      updates.push(...notices(plan, "Request expired before approval."));
  return {
    ...state,
    pending,
    bookings: [...result.bookings],
    standby: [...result.standby],
    strikes: [...state.strikes, ...result.strikes],
    notices: [
      ...state.notices,
      ...updates,
      ...queueNotices(state, result, explain),
    ],
  };
}

function cancellationMessage(
  role: Role,
  reason: string,
  close?: string,
): string {
  if (role === "warden" && !reason)
    throw new Rejection(422, "Enter a reason for the override.");
  if (close) {
    requireWarden(role);
    return "Space closed by warden.";
  }
  return role === "warden" ? "Cancelled by warden." : "Cancelled by owner.";
}
function closeSpace(state: Campus, planId: string): Campus["bookings"] {
  const held = state.bookings.find((b) => b.id === planId);
  if (!held?.space || held.owner === "warden")
    throw new Rejection(409, "Only a reserved space can be closed.");
  return [
    {
      ...held,
      id: "closed-" + String(state.version + 1),
      owner: "warden",
      checkedIn: true,
      pool: null,
      quantity: 0,
      unitIds: [],
    },
  ];
}
function cancel(
  state: Campus,
  role: Role,
  command: Extract<Command, { action: "cancel" }>,
): Campus {
  const plan = activePlans(state).find(({ id }) => id === command.id);
  if (!plan) throw new Rejection(409, "This request is no longer active.");
  if (role !== "warden" && role !== plan.owner)
    throw new Rejection(403, "Only the owner or warden can cancel.");
  // A closure replaces only the space hold. Issued tags stay in custody until verified.
  if (!command.close && loans(state).some((b) => b.id === plan.id))
    throw new Rejection(409, "Verify equipment return before cancellation.");
  const reason = command.reason.trim();
  const outcome = cancellationMessage(role, reason, command.close);
  const bookings = state.bookings.filter(({ id }) => id !== plan.id);
  const remaining = bookings.length < state.bookings.length;
  if (command.close) bookings.push(...closeSpace(state, plan.id));
  const next = {
    ...state,
    bookings,
    standby: state.standby.filter((entry) => entry.plan.id !== plan.id),
    pending: state.pending.filter(({ id }) => id !== plan.id),
    notices: [
      ...state.notices,
      ...notices(plan, `${outcome} ${reason}`.trim()),
    ],
  };
  return sweep(next, remaining);
}

type StaffCommand = Extract<
  Command,
  { action: "invite" | "maintenance" | "approve" | "custody" | "advance" }
>;
function staffAction(state: Campus, role: Role, command: StaffCommand): Campus {
  requireWarden(role);
  switch (command.action) {
    case "invite":
      return invite(state, command.name);
    case "maintenance":
      return maintenance(state, command);
    case "custody":
      return sweep(custody(state, command), command.step === "return");
    case "approve":
      return approve(state, command.id);
    case "advance":
      return sweep({ ...state, now: state.now + command.minutes });
  }
}

function apply(state: Campus, ctx: Context): Campus {
  const { command, role } = ctx;
  switch (command.action) {
    case "book":
      return submit(state, role, command);
    case "checkin":
      return checkIn(state, ctx, command);
    case "cancel":
      return cancel(state, role, command);
    case "tick":
      // The adapter supplies the clock independently of the viewing role.
      return sweep({ ...state, now: Math.max(state.now, command.now) });
    default:
      return staffAction(state, role, command);
  }
}

/** Apply a parsed command atomically, including all consequences in one version. */
export function transition(state: Campus, ctx: Context): Campus {
  if (returnsOnly(state) && !canSettle(ctx.command))
    throw new Rejection(403, "This desk is open for returns only.");
  return { ...apply(state, ctx), version: state.version + 1 };
}
