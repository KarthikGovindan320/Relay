import type { Screen } from "./dashboard-html.js";
import { loans } from "../src/domain/custody.js";
import type { Role } from "../src/domain/campus.js";
import type { Booking } from "../src/domain/allocation.js";
import { action, escape, stamp, ownerName } from "./dashboard-html.js";

function verify(state: Screen, b: Booking, step: "issue" | "return"): string {
  const tags = escape(b.unitIds.join(", "));
  return action(
    state,
    "custody",
    `<input type="hidden" name="step" value="${step}"><input type="hidden" name="id" value="${escape(b.id)}">
 <label>Equipment tags · ${tags}<input name="tags" required maxlength="80" placeholder="Enter all physical tags"></label>
 <button>Verify ${step === "issue" ? "handoff" : "return"}</button>`,
  );
}
/** Render tag verification only to staff after successful check-in. */
export function handoffForm(state: Screen, b: Booking): string {
  if (!b.unitIds.length || loans(state).some((item) => item.id === b.id))
    return "";
  return verify(state, b, "issue");
}
/** Keep expired, unreturned equipment visible even after the plan leaves the schedule. */
export function outstanding(state: Screen, role: Role): string {
  const visible = loans(state).filter(
    (b) => role === "warden" || role === b.owner,
  );
  if (!visible.length) return "";
  return `<section class="plans"><h2>Equipment on loan</h2>${visible
    .map(
      (b) => `<article><h3>${escape(b.unitIds.join(", "))}</h3>
 <p>${ownerName(state, b.owner)} · ${state.now >= b.end ? "Overdue · Return before booking again" : "Due"} ${stamp(b.end)} IST</p>
 ${role === "warden" ? verify(state, b, "return") : ""}</article>`,
    )
    .join("")}</section>`;
}
