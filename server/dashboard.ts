import type { Screen } from "./dashboard-html.js";
import { demoRole, type Role } from "../src/domain/campus.js";
import { returnsOnly, seats, seatLimit } from "../src/domain/members.js";
import { maintenanceForm } from "./dashboard-maintenance.js";
import { outstanding } from "./dashboard-loans.js";
import { action, escape, stamp, ownerName } from "./dashboard-html.js";
import { availability } from "./status.js";
import { handoff, shareLinks } from "./dashboard-handoff.js";
import { desk, notices, plans } from "./dashboard-plans.js";
import { bookingForm } from "./dashboard-book.js";

interface View {
  role: Role;
  otp: string | ((plan: string) => string);
  share: string;
  passes?: string[];
}

function header(current: Role, state: Screen) {
  const { now, deskName: name } = state;
  return `<a class="skip" href="#main">Skip to dashboard</a>
    <header>
      <a class="brand" href="/">
        <svg viewBox="0 0 44 40" aria-hidden="true">
          <path fill="currentColor" d="M0 31 13 9h13L13 31Z"/>
          <path fill="#fa642f" d="M17 31 30 9H17l5-8h12l10 19-6 10-5-10-7 11Z"/>
        </svg>Relay
      </a>
      <div class="clock"><b>${escape(name ?? "Demo campus")}</b><small>${stamp(now)} IST</small></div>
      ${
        name
          ? `<b>${ownerName(state, current)}</b><a href="/app">Refresh</a>`
          : `<form method="post" action="/api/demo" aria-label="Switch demo role">
        ${demoRole.options.map((id) => `<button name="role" value="${id}" aria-pressed="${String(current === id)}">${ownerName(state, id)}</button>`).join("")}
      </form>`
      }
    </header>`;
}

function invitations(state: Screen, passes: string[]) {
  const roster = seats(state);
  const codes = passes
    .map(
      (pass, i) =>
        `<details data-seat="${escape(i)}"${i === passes.length - 1 ? ' id="new-seat"' : ""}><summary>Reveal pass for ${ownerName(state, String(roster[i]))}</summary><label>${ownerName(state, String(roster[i]))} pass<input readonly value="${escape(pass)}"></label></details>`,
    )
    .reverse()
    .join("");
  const add =
    passes.length < seatLimit
      ? action(
          state,
          "invite",
          `<label>Student name or alias<input name="name" required maxlength="36" placeholder="e.g. Mira · Film Club"></label><button>Add student</button>`,
        )
      : "<p>Desk capacity reached.</p>";
  return `<div id="invites"><details class="passes"><summary>Invite students</summary>
 <p>${escape(passes.length)} of ${escape(seatLimit)} seats. Share each pass privately with one student. Anyone with their pass can act as them. Student access ends after 24 hours.</p>
 ${add}${codes}</details></div>`;
}
function workspace(state: Screen, view: View) {
  return `<section class="handoff"><div class="board"><div class="eyebrow">Shared desk</div><h1>Campus availability</h1>
 <p>Share current availability without sharing student details.</p>
 ${shareLinks(view.share)}</div><div class="queue resources">${availability(state)}</div></section>
 ${view.passes?.length ? invitations(state, view.passes) : ""}`;
}
function contents(state: Screen, view: View) {
  if (returnsOnly(state))
    return `<h1>Returns only</h1><p>Bookings have ended. Staff can verify late equipment returns for 30 days after closing.</p><div id="schedule">${outstanding(state, view.role) || "<p>All equipment accounted for.</p>"}</div>`;
  return `${state.deskName ? workspace(state, view) : handoff(state, view.share)}
      ${view.role === "warden" ? desk(state, view.otp) + '<div id="maintenance">' + maintenanceForm(state) + "</div>" : ""}
      <div class="work">
        <div>
          ${notices(state, view.role)}
          <div id="schedule">${plans(state, view.role)}</div>
        </div>
        ${view.role === "warden" ? "" : bookingForm(state)}
      </div>`;
}
const reset = `<footer>
  <details>
    <summary>Reset demo</summary>
    <p>Clear this campus’s plans and notices, then restart with the selected number of free projectors.</p>
    <form method="post" action="/api/reset" aria-label="Reset demo">
      <button name="stock" value="2">Reset with 2 projectors</button>
      <button name="stock" value="3">Reset with 3 projectors</button>
    </form>
  </details>
</footer>`;

/** Render a complete dashboard from one version of the signed-in demo campus. */
export function dashboard(snapshot: Screen, view: View): string {
  const state =
    typeof view.otp === "string" ? snapshot : { ...snapshot, code: view.otp };
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <meta name="color-scheme" content="light dark">
    <title>${ownerName(state, view.role)} · Relay campus bookings</title>
    <link rel="icon" href="/favicon.ico">
    <link rel="stylesheet" href="/dashboard.css">
    ${state.deskName ? '<script type="module" src="/desk.js"></script>' : ""}
  </head>
  <body>
    ${header(view.role, state)}
    <main id="main" tabindex="-1" data-version="${escape(state.version)}" data-scope="${escape(state.formKey)}" data-mode="${returnsOnly(state) ? "returns" : "active"}">
      ${state.deskName ? '<p id="sync" role="status">Refresh for the latest changes.</p>' : ""}
      ${contents(state, view)}
    </main>
    ${state.deskName ? "" : reset}
  </body>
</html>`;
}
