import { lastMinute } from "../src/domain/requests.js";
import { action, escape, stamp, type Screen } from "./dashboard-html.js";

const HALF_HOUR = 30;
const DEFAULT_MINUTES = 60;
function startTimes(now: number, end: number) {
  const choices = ['<option value="now">Now · when submitted</option>'];
  for (let t = now - (now % HALF_HOUR) + HALF_HOUR; t < end; t += HALF_HOUR)
    choices.push(`<option value="${escape(t)}">${stamp(t)}</option>`);
  return choices.join("");
}

/** Let staff block free intervals while keeping the disruptive override workflow separate. */
export function maintenanceForm(state: Screen): string {
  const end = lastMinute(state);
  const remaining = end - state.now;
  if (remaining < 1) return "";
  const busy = new Set(
    state.bookings
      .filter((b) => b.start <= state.now && state.now < b.end)
      .map((b) => b.space),
  );
  const spaces = state.spaces
    .map(
      (s) =>
        `<option value="${escape(s.id)}">${escape(s.name)} · ${busy.has(s.id) ? "busy" : "free"} now</option>`,
    )
    .join("");
  return `<details class="passes">
 <summary>Schedule maintenance</summary>
 <p id="block-hint">Block a free space until repairs finish. End by ${stamp(end)} IST. Existing bookings stay in place.</p>
 ${action(
   state,
   "maintenance",
   `
 <div class="maintenance-fields">
   <label>Space to block<select name="space">${spaces}</select></label>
   <div class="pair">
     <label>Maintenance start (IST)<select name="start" aria-describedby="block-hint">${startTimes(state.now, end)}</select></label>
     <label>Minutes<input type="number" required name="duration" min="1" max="${escape(remaining)}" value="${escape(Math.min(DEFAULT_MINUTES, remaining))}" aria-describedby="block-hint"></label>
   </div>
   <label>Maintenance reason<input name="reason" required maxlength="120" pattern=".*\\S.*" placeholder="e.g. Court resurfacing"></label>
   <button class="primary">Block space</button>
 </div>`,
 )}
 </details>`;
}
