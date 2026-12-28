import type { Booking, PlanRequest } from "../src/domain/allocation.js";
import { role, type Campus, type Role } from "../src/domain/campus.js";
import { labels } from "../src/domain/seed.js";
import { action, escape, gear, stamp } from "./dashboard-html.js";

function ownerName(owner: string) {
  const identity = role.safeParse(owner);
  return escape(identity.success ? labels[identity.data] : owner);
}

function resources(state: Campus, plan: PlanRequest) {
  const space = state.spaces.find((item) => item.id === plan.space);
  return [
    space && escape(space.name),
    plan.pool && `${gear(plan.pool)} × ${escape(plan.quantity)}`,
  ]
    .filter(Boolean)
    .join(" + ");
}

function cancellation(state: Campus, plan: PlanRequest, viewer: Role) {
  const id = `<input type="hidden" name="id" value="${escape(plan.id)}">`;
  if (viewer !== "warden")
    return action(
      state.version,
      "cancel",
      `${id}
      <input type="hidden" name="reason" value="">
      <button>Cancel plan</button>`,
    );
  return action(
    state.version,
    "cancel",
    `${id}
    <label>Override reason
      <input name="reason" required maxlength="120" pattern=".*\\S.*">
    </label>
    <button>Override and cancel</button>`,
  );
}

function bookingDetails(state: Campus, booking: Booking, viewer: Role) {
  const units = booking.unitIds.length
    ? `<p>Equipment IDs · ${escape(booking.unitIds.join(", "))}</p>`
    : "";
  if (booking.checkedIn) return units;
  const deadline = `<p>Check in by ${stamp(booking.checkInBy)} IST</p>`;
  if (
    viewer === "warden" ||
    state.now < booking.start ||
    state.now >= booking.checkInBy
  )
    return units + deadline;
  return (
    units +
    deadline +
    action(
      state.version,
      "checkin",
      `
    <input type="hidden" name="id" value="${escape(booking.id)}">
    <label>Check-in code
      <input name="code" type="text" required inputmode="numeric" autocomplete="one-time-code"
        pattern="[0-9]{6}" maxlength="6" placeholder="6 digits">
    </label>
    <button class="primary">Check in</button>
    <small>Ask the warden for the six-digit code.</small>`,
    )
  );
}

interface Row {
  plan: PlanRequest;
  status: string;
  booking?: Booking;
}

function planCard(state: Campus, viewer: Role, { plan, status, booking }: Row) {
  const event = state.events[plan.id];
  const title = escape(event?.title || resourcesTitle(plan));
  const people = event?.people ? ` · ${escape(event.people)} attending` : "";
  const approve =
    status === "Pending approval" && viewer === "warden"
      ? action(
          state.version,
          "approve",
          `
    <input type="hidden" name="id" value="${escape(plan.id)}">
    <button class="primary">Approve</button>`,
        )
      : "";
  return `<article>
    <div class="plan-heading"><h3>${title}</h3><strong>${status}</strong></div>
    <p>${ownerName(plan.owner)}${people}</p>
    <p><b>${resources(state, plan)}</b></p>
    <p>${stamp(plan.start)} – ${stamp(plan.end)} IST</p>
    ${booking ? bookingDetails(state, booking, viewer) : approve}
    ${cancellation(state, plan, viewer)}
  </article>`;
}

function resourcesTitle(plan: PlanRequest) {
  return plan.space ? "Space booking" : "Equipment loan";
}

/** Scope both plan details and their action forms before producing any student HTML. */
export function plans(state: Campus, viewer: Role): string {
  const visible = [
    ...state.pending.map((plan) => ({ plan, status: "Pending approval" })),
    ...state.bookings.map((booking) => ({
      plan: booking,
      booking,
      status: booking.checkedIn ? "Checked in" : "Booked",
    })),
    ...state.standby.map(({ plan }) => ({ plan, status: "On standby" })),
  ].filter(({ plan }) => viewer === "warden" || viewer === plan.owner);
  const cards = visible.map((row) => planCard(state, viewer, row)).join("");
  return `<section class="plans" aria-labelledby="plans">
    <h2 id="plans">${viewer === "warden" ? "All plans" : "My plans"}</h2>
    ${cards || "<p>No active plans.</p>"}
  </section>`;
}

/** The desk code is only embedded on the warden's page. */
export function desk(state: Campus, otp: string): string {
  return `<section class="desk" aria-labelledby="desk">
    <div><h2 id="desk">Warden desk</h2>
      <p>Advance the demo clock to release missed check-ins.</p>
    </div>
    <div class="otp">Check-in code <strong>${escape(otp)}</strong></div>
    ${action(
      state.version,
      "advance",
      `<input type="hidden" name="minutes" value="10">
      <button class="primary">Advance 10 minutes</button>`,
    )}
  </section>`;
}

/** Keep personal alerts separate from the shared handoff. */
export function notices(state: Campus, viewer: Role): string {
  const alerts = state.notices.filter((item) => item.recipient === viewer);
  const strikes = state.strikes.filter(
    (item) => viewer === "warden" || item.owner === viewer,
  );
  return `<section class="notices" aria-labelledby="notices">
    <h2 id="notices">Notices</h2>
    ${alerts.map((item) => `<p>${escape(item.message)}</p>`).join("") || "<p>No new notices.</p>"}
    ${strikes.length ? `<p><b>Missed check-ins · ${escape(strikes.length)}</b></p>` : ""}
  </section>`;
}
