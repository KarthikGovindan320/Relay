import type { Screen } from "./dashboard-html.js";
import { role, type Role } from "../src/domain/campus.js";
import { labels } from "../src/domain/seed.js";
import { escape, stamp } from "./dashboard-html.js";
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

function header(current: Role, now: number, name?: string) {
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
          ? `<b>${labels[current]}</b><a href="/app">Refresh</a>`
          : `<form method="post" action="/api/demo" aria-label="Switch demo role">
        ${role.options.map((id) => `<button name="role" value="${id}" aria-pressed="${String(current === id)}">${escape(labels[id])}</button>`).join("")}
      </form>`
      }
    </header>`;
}

function workspace(state: Screen, view: View) {
  const codes = view.passes
    ?.map(
      (pass, i) =>
        `<label>Student ${i === 0 ? "A" : "B"} pass<input readonly value="${escape(pass)}"></label>`,
    )
    .join("");
  return `<section class="handoff"><div class="board"><div class="eyebrow">Shared desk</div><h1>Campus availability</h1>
 <p>Refresh to see new requests and check-ins.</p>
 ${shareLinks(view.share)}</div><div class="queue resources">${availability(state)}</div></section>
 ${codes ? `<details class="passes"><summary>Invite students</summary><p>Send each private pass to one student. They can join from the Relay home page. Anyone with a pass can act as that student. Access ends 24 hours after creation. Keep this browser for staff access.</p>${codes}</details>` : ""}`;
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
    <title>${escape(labels[view.role])} · Relay campus bookings</title>
    <link rel="icon" href="/favicon.ico">
    <link rel="stylesheet" href="/dashboard.css">
  </head>
  <body>
    ${header(view.role, state.now, state.deskName)}
    <main id="main" tabindex="-1">
      ${state.deskName ? workspace(state, view) : handoff(state, view.share)}
      ${view.role === "warden" ? desk(state, view.otp) : ""}
      <div class="work">
        <div>
          ${notices(state, view.role)}
          ${plans(state, view.role)}
        </div>
        ${view.role === "warden" ? "" : bookingForm(state)}
      </div>
    </main>
    ${state.deskName ? "" : reset}
  </body>
</html>`;
}
