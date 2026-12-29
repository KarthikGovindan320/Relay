import type { Screen } from "./dashboard-html.js";

import { action, escape, gear, stamp } from "./dashboard-html.js";

import { lastMinute } from "../src/domain/requests.js";
const halfHour = 30;
const durations = [60, 120, 180, 240];

type Value = string | number | undefined;
function selected(value: Value, choice: Value) {
  return value === choice ? " selected" : "";
}
function option(value: string | number, label: string, choice: Value) {
  return `<option value="${escape(value)}"${selected(value, choice)}>${label}</option>`;
}

function starts(now: number, latest: number, choice: Value) {
  const options = [option("now", "Now · when submitted", choice)];
  // Half-hour marks in India also fall on UTC half-hours.
  for (
    let start = now - (now % halfHour) + halfHour;
    start <= latest;
    start += halfHour
  )
    options.push(option(start, stamp(start), choice));
  if (typeof choice === "number" && choice <= now)
    options.unshift(
      '<option value="" selected disabled>Previous start passed · choose a new time</option>',
    );
  return options.join("");
}

function equipment(state: Screen) {
  const counts = new Map<string, number>();
  for (const { pool } of state.inventory)
    counts.set(pool, (counts.get(pool) ?? 0) + 1);
  const options = Array.from(counts, ([pool, count]) =>
    option(pool, `${gear(pool)} · ${escape(count)} total`, state.draft?.pool),
  );
  const quantities = Array.from(
    { length: Math.max(0, ...counts.values()) + 1 },
    (_, i) => option(i, String(i), state.draft?.quantity),
  );
  return `<div class="pair">
    <label>Equipment<select name="pool" aria-describedby="gear-hint">
      <option value="">No equipment</option>${options.join("")}
    </select></label>
    <label>Quantity<select name="quantity" aria-describedby="gear-hint">
      ${quantities.join("")}
    </select></label>
  </div>
  <small id="gear-hint">Choose equipment and a quantity together. For no equipment, use 0.</small>`;
}

/** Submit epoch minutes while keeping campus dates and capacity visible in the picker. */
export function bookingForm(state: Screen): string {
  const end = lastMinute(state);
  const latest = state.deskName ? end - 60 : end;
  if (latest < state.now)
    return '<section class="request"><h2>Bookings closed</h2><p>Less than an hour remains before desk expiry. Existing bookings can still be managed.</p></section>';
  const spaces = state.spaces.map(
    (space) =>
      `<option data-kind="${escape(space.kind)}" value="${escape(space.id)}"${selected(space.id, state.draft?.space)}>${escape(space.name)} · up to ${escape(space.capacity)}</option>`,
  );
  const lengths = durations.map((minutes) =>
    option(minutes, `${escape(minutes)} min`, state.draft?.duration),
  );
  return `<section class="request" aria-labelledby="request">
    <h2 id="request">New booking</h2>
    <p>Request a space, equipment or both. Venues need warden approval.${state.deskName ? " Finish by " + stamp(end) + " IST when this desk expires." : ""}</p>
    ${action(
      state,
      "book",
      `
      <label>Space<select name="space" aria-describedby="length-hint">
        ${spaces.join("")}
        <option value=""${selected("", state.draft?.space)}>Equipment only</option>
      </select></label>
      ${eventFields(state)}
      <div class="pair">
        <label>Start (IST)<select name="start" required>${starts(state.now, latest, state.draft?.start)}</select></label>
        <label>Duration<select name="duration" aria-describedby="length-hint">${lengths.join("")}</select></label>
      </div>
      <small id="length-hint">Courts and the study room take 60-minute bookings only.</small>
      ${equipment(state)}
      <button class="primary">Request booking</button>`,
    )}
  </section>`;
}

function eventFields(state: Screen) {
  return `<div class="pair">
        <label>Event title (venues only)<input name="title" maxlength="60" value="${escape(state.draft?.title ?? "")}"></label>
        <label>People (spaces only)<input type="number" name="people" min="1" value="${escape(state.draft?.people ?? 1)}" required></label>
      </div>`;
}
