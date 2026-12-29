import { handoffForm, outstanding } from "./dashboard-loans.js";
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

interface Card {
  viewer: Role;
  heading: string;
}

function cancellation(
  state: Campus,
  plan: PlanRequest,
  { viewer, heading }: Card,
) {
  const id = `<input type="hidden" name="id" value="${escape(plan.id)}">`;
  if (viewer !== "warden")
    return action(
      state.version,
      "cancel",
      `${id}
      <input type="hidden" name="reason" value="">
      <button aria-describedby="${heading}">Cancel plan</button>`,
    );
  return action(
    state.version,
    "cancel",
    `${id}
    <label>Override reason
      <input name="reason" required maxlength="120" aria-describedby="${heading}" pattern=".*\\S.*">
    </label>
    <button aria-describedby="${heading}">Override and cancel</button>`,
  );
}

function bookingDetails(
  state: Campus,
  booking: Booking,
  { viewer, heading }: Card,
) {
  const units = booking.unitIds.length
    ? `<p>Equipment IDs · ${escape(booking.unitIds.join(", "))}</p>`
    : "";
  if (booking.checkedIn)
    return units + (viewer === "warden" ? handoffForm(state, booking) : "");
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
        aria-describedby="${heading} ${heading}-hint" pattern="[0-9]{6}" maxlength="6" placeholder="6 digits">
    </label>
    <button class="primary" aria-describedby="${heading}">Check in</button>
    <small id="${heading}-hint">Ask the warden for the six-digit code.</small>`,
    )
  );
}

interface Row {
  plan: PlanRequest;
  kind: "pending" | "booked" | "standby";
  booking?: Booking;
}

function planStatus({ kind, booking }: Row) {
  if (booking) return booking.checkedIn ? "Checked in" : "Booked";
  return kind === "pending" ? "Pending approval" : "On standby";
}

function planCard(state: Campus, card: Card, row: Row) {
  const { heading, viewer } = card;
  const { plan, kind, booking } = row;
  const event = state.events[plan.id];
  const title = escape(event?.title || resourcesTitle(plan));
  const people = event?.people ? ` · ${escape(event.people)} attending` : "";
  const approve =
    kind === "pending" && viewer === "warden"
      ? action(
          state.version,
          "approve",
          `
    <input type="hidden" name="id" value="${escape(plan.id)}">
    <button class="primary" aria-describedby="${heading}">Approve</button>`,
        )
      : "";
  return `<article aria-labelledby="${heading}">
    <div class="plan-heading"><h3 id="${heading}">${title}</h3><strong>${planStatus(row)}</strong></div>
    <p>${ownerName(plan.owner)}${people}</p>
    <p><b>${resources(state, plan)}</b></p>
    <p>${stamp(plan.start)} – ${stamp(plan.end)} IST</p>
    ${booking ? bookingDetails(state, booking, card) : approve}
    ${cancellation(state, plan, card)}
  </article>`;
}

function resourcesTitle(plan: PlanRequest) {
  return plan.space ? "Space booking" : "Equipment loan";
}

/** Scope both plan details and their action forms before producing any student HTML. */
export function plans(state: Campus, viewer: Role): string {
  const visible = [
    ...state.pending.map((plan): Row => ({ plan, kind: "pending" })),
    ...state.bookings.map((booking): Row => ({
      plan: booking,
      booking,
      kind: "booked",
    })),
    ...state.standby.map(({ plan }): Row => ({ plan, kind: "standby" })),
  ].filter(({ plan }) => viewer === "warden" || viewer === plan.owner);
  const cards = visible
    .map((row, index) =>
      planCard(state, { viewer, heading: `plan-${String(index)}` }, row),
    )
    .join("");
  return `${outstanding(state, viewer)}<section class="plans" aria-labelledby="plans">
    <h2 id="plans">${viewer === "warden" ? "All plans" : "My plans"}</h2>
    ${cards || "<p>No active plans.</p>"}
  </section>`;
}

/** The desk code is only embedded on the warden's page. */
export function desk(state: Campus, otp: string): string {
  return `<section class="desk" aria-labelledby="desk">
    <div><h2 id="desk">Warden desk</h2>
      <p>${state.deskName ? "Give this code to the group when they arrive." : "Advance the demo clock to release missed check-ins."}</p>
    </div>
    <div class="otp">Check-in code <strong>${escape(otp)}</strong></div>
    ${
      state.deskName
        ? ""
        : action(
            state.version,
            "advance",
            `<input type="hidden" name="minutes" value="10">
      <button class="primary">Advance 10 minutes</button>`,
          )
    }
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
