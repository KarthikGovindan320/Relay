import { returnsOnly } from "../src/domain/members.js";
import { loans } from "../src/domain/custody.js";
import type { Campus } from "../src/domain/campus.js";
import { escape } from "./dashboard-html.js";
/** Render only current resource counts. Event metadata and queue entries stay private. */
export function availability(state: Campus): string {
  const current = state.bookings.filter(
    (b) => b.start <= state.now && state.now < b.end,
  );
  const taken = new Set(
    [...current, ...loans(state)].flatMap((b) => b.unitIds),
  );
  const rooms = state.spaces.map((s) =>
    row(s.name, roomState(current.find((b) => b.space === s.id)?.owner)),
  );
  const pools = [...new Set(state.inventory.map((u) => u.pool))];
  const gear = pools.map((pool) => {
    const units = state.inventory.filter((u) => u.pool === pool);
    return row(
      pool.replaceAll("-", " "),
      String(units.filter((u) => !taken.has(u.id)).length) +
        " of " +
        String(units.length) +
        " free",
    );
  });
  if (returnsOnly(state))
    return `<h2>Bookings have ended</h2><p>This desk is closed. Equipment counts reflect returns only.</p><h2>Equipment</h2><dl>${gear.join("")}</dl>`;
  return `<h2>Spaces</h2><dl>${rooms.join("")}</dl><h2>Equipment</h2><dl>${gear.join("")}</dl>`;
}
/** Keep workspace names private on the public link. */
export function statusPage(state: Campus): string {
  const time = new Date(state.now * 60000).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  });
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Campus availability · Relay</title><link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/status.css"><script type="module" src="/live.js" defer></script></head>
 <body><header><strong class="brand">Relay</strong>Campus · Read only</header>
 <main><h1>Campus availability</h1><p role="status">Refresh for the latest counts.</p>
 <section aria-label="Current availability"${returnsOnly(state) ? ' data-closed="true"' : ""}><p>Updated · ${time} IST</p>
 ${availability(state)}</section>
 <a href="">Refresh now</a> <a href="/">Open Relay</a></main></body></html>`;
}
function roomState(owner?: string) {
  if (owner === "warden") return "Closed";
  return owner ? "In use" : "Available";
}
function row(name: string, value: string): string {
  return `<div><dt>${escape(name)}</dt><dd>${value}</dd></div>`;
}
