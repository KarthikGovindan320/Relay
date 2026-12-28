import type { Campus } from "../src/domain/campus.js";
import { action, escape, gear, stamp } from "./dashboard-html.js";

const halfHour = 30;
const day = 24 * 60;
const durations = [60, 120, 180, 240];

function option(value: string | number, label: string) {
  return `<option value="${escape(value)}">${label}</option>`;
}

function starts(now: number) {
  const options = [option(now, `Now · ${stamp(now)}`)];
  // Half-hour marks in India also fall on UTC half-hours.
  for (
    let start = now - (now % halfHour) + halfHour;
    start <= now + day;
    start += halfHour
  )
    options.push(option(start, stamp(start)));
  return options.join("");
}

function equipment(state: Campus) {
  const counts = new Map<string, number>();
  for (const { pool } of state.inventory)
    counts.set(pool, (counts.get(pool) ?? 0) + 1);
  const options = Array.from(counts, ([pool, count]) =>
    option(pool, `${gear(pool)} · ${escape(count)} total`),
  );
  const quantities = Array.from(
    { length: Math.max(0, ...counts.values()) + 1 },
    (_, i) => option(i, String(i)),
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
export function bookingForm(state: Campus): string {
  const spaces = state.spaces.map(
    (space) =>
      `<option data-kind="${escape(space.kind)}" value="${escape(space.id)}">${escape(space.name)} · up to ${escape(space.capacity)}</option>`,
  );
  const lengths = durations.map((minutes) =>
    option(minutes, `${escape(minutes)} min`),
  );
  return `<section class="request" aria-labelledby="request">
    <h2 id="request">New booking</h2>
    <p>Request a space, equipment or both. Venues need warden approval.</p>
    ${action(
      state.version,
      "book",
      `
      <label>Space<select name="space" aria-describedby="length-hint">
        ${spaces.join("")}
        <option value="">Equipment only</option>
      </select></label>
      <div class="pair">
        <label>Event title<input name="title" maxlength="60" required></label>
        <label>People<input type="number" name="people" min="1" value="1" required></label>
      </div>
      <div class="pair">
        <label>Start (IST)<select name="start">${starts(state.now)}</select></label>
        <label>Duration<select name="duration" aria-describedby="length-hint">${lengths.join("")}</select></label>
      </div>
      <small id="length-hint">Courts and the study room take 60-minute bookings only.</small>
      ${equipment(state)}
      <button class="primary">Request booking</button>`,
    )}
  </section>`;
}
