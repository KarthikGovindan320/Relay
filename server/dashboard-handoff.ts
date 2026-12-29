import { loans } from "../src/domain/custody.js";
import type { Campus } from "../src/domain/campus.js";
import type { Booking } from "../src/domain/allocation.js";
import { escape, stamp } from "./dashboard-html.js";

const projector = `<svg class="projector" viewBox="0 0 142 105" aria-hidden="true"
  stroke="#132e2a" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
  <path fill="#092724" d="m4 78 61-23 71 25-62 24Z"/>
  <path fill="#3c7065" d="m13 54 59 21 53-21v17L72 92 13 70Z"/>
  <path fill="#ff733d" d="m8 39 64 24 58-22v24L72 88 8 63Z"/>
  <path fill="#ffb259" d="m8 39 57-22 65 24-58 22Z"/>
  <path fill="none" d="M72 63v24M18 51l25 10m-25-3 25 10m10-31 18 7m-11-10 18 7m-11-10 18 7"/>
  <ellipse fill="#fffae8" cx="110" cy="64" rx="16" ry="18"/>
  <ellipse fill="#77c9c9" cx="115" cy="64" rx="12" ry="16"/>
  <path fill="#fffbe1" stroke="none" d="M110 61q0-8 7-9l-4 10Z"/>
  <path fill="#ffa857" d="M24 3q1 14 12 15-11 1-12 15-1-14-12-15Q23 17 24 3Z"/>
  <path stroke="#ffda95" d="m107 21 6-13m3 19 13-9m-4 17 12-3"/>
</svg>`;

const clubs = [
  {
    id: "theatre",
    name: "Theatre Club",
    quantity: 3,
    icon: "M4 4q8 4 16 0v7q0 7-8 10-8-3-8-10ZM8 10h1m6 0h1m-7 4q3 4 6 0",
  },
  {
    id: "film",
    name: "Film Club",
    quantity: 2,
    icon: "M3 10h18v10H3Zm0 0L2 6l18-4 1 4ZM7 5l4 3m2-4 4 3M7 14h10",
  },
];

function roomStatus(booking: Booking | undefined) {
  if (!booking) return "Available now";
  if (booking.owner === "warden") return "Closed until " + stamp(booking.end);
  const holder = clubs.find((club) => club.id === booking.id)?.name;
  const status = booking.checkedIn
    ? `Checked in until ${stamp(booking.end)}`
    : `Check in by ${stamp(booking.checkInBy)}`;
  return holder ? `${holder} · ${status}` : status;
}

function clubStatus(state: Campus, club: (typeof clubs)[number], free: number) {
  if (state.bookings.some((b) => b.id === club.id)) return "Booked";
  if (!state.standby.some(({ plan }) => plan.id === club.id))
    return "Off standby";
  if (state.bookings.some((b) => clubs.some((c) => c.id === b.id)))
    return "On standby";
  return free >= club.quantity
    ? "Gear ready"
    : `${escape(club.quantity - free)} short`;
}

/** Link to aggregate counts only. */
export function shareLinks(share: string): string {
  const url = URL.parse(share);
  if (!url || !["https:", "http:"].includes(url.protocol)) return "";
  return `<nav aria-label="Share the handoff">
    <a href="${escape(url.href)}"><svg class="icon" aria-hidden="true" viewBox="0 0 24 24">
      <path d="M10 7H7a5 5 0 0 0 0 10h3m4 0h3a5 5 0 0 0 0-10h-3M8 12h8"/></svg>Read-only status</a>
    <a href="https://wa.me/?text=${encodeURIComponent(url.href)}">
      Share on WhatsApp<svg class="icon" aria-hidden="true" viewBox="0 0 24 24">
      <path d="M6 18 18 6M7 6h11v11"/></svg></a>
  </nav>`;
}

/** Show only the two demo clubs and the room's live condition, never private event metadata. */
export function handoff(state: Campus, share: string): string {
  const active = state.bookings.filter(
    (b) => b.start <= state.now && state.now < b.end,
  );
  const room = active.find((b) => b.space === "seminar");
  const occupied = new Set(
    [...active, ...loans(state)].flatMap((b) => b.unitIds),
  );
  const stock = state.inventory.filter((unit) => unit.pool === "projector");
  const free = stock.filter((unit) => !occupied.has(unit.id)).length;
  return `<section class="handoff" aria-labelledby="hall">
    <div class="board">
      <div class="eyebrow">Live handoff</div>
      <h1 id="hall">Seminar Hall 2</h1>
      <p>${roomStatus(room)}</p>
      <div class="stock"><strong>${escape(free)} of ${escape(stock.length)}</strong> projectors free now ${projector}</div>
    </div>
    <div class="queue">
      <h2>Standby order</h2>
      <p>The first group whose whole request fits gets the room.</p>
      <ol>${clubs
        .map(
          (club) => `<li>
        <svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="${club.icon}"/></svg>
        <span><b>${club.name}</b><small>${escape(club.quantity)} projectors</small></span>
        <strong>${clubStatus(state, club, free)}</strong></li>`,
        )
        .join("")}</ol>
      ${shareLinks(share)}
    </div>
  </section>`;
}
