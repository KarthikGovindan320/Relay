import {
  allocate,
  type Booking,
  type Conflict,
  type PlanRequest,
  type Unit,
} from "./allocation.js";

export interface StandbyEntry {
  plan: PlanRequest;
  enqueuedAt: number;
}

export interface Schedule {
  bookings: readonly Booking[];
  standby: readonly StandbyEntry[];
}

interface Settlement extends Schedule {
  strikes: { id: string; owner: string }[];
  promoted: Booking[];
  skipped: ({ id: string } & Conflict)[];
  lapsed: string[];
}

function byArrival(a: StandbyEntry, b: StandbyEntry): number {
  if (a.enqueuedAt !== b.enqueuedAt) return a.enqueuedAt - b.enqueuedAt;
  return Number(a.plan.id > b.plan.id) - Number(a.plan.id < b.plan.id);
}

function privateReason(
  id: string,
  conflict: Conflict,
): { id: string } & Conflict {
  const { reason } = conflict;
  return reason === "space-busy"
    ? { id, reason }
    : { id, reason, available: conflict.available };
}

function releaseExpired(current: readonly Booking[], now: number) {
  const bookings: Booking[] = [];
  const strikes: Settlement["strikes"] = [];
  for (const booking of current) {
    if (!booking.checkedIn && now >= booking.checkInBy)
      strikes.push({ id: booking.id, owner: booking.owner });
    else if (now < booking.end) bookings.push(booking);
  }

  return { bookings, strikes };
}

/** Release missed check-ins before scanning approved standby entries against the evolving schedule. */
export function settle(
  schedule: Schedule,
  inventory: readonly Unit[],
  now: number,
): Settlement {
  if (!Number.isSafeInteger(now))
    throw new RangeError("Expected a whole epoch minute");
  const { bookings, strikes } = releaseExpired(schedule.bookings, now);

  const standby: StandbyEntry[] = [];
  const promoted: Booking[] = [];
  const skipped: Settlement["skipped"] = [];
  const lapsed: string[] = [];
  for (const entry of schedule.standby.toSorted(byArrival)) {
    const { plan } = entry;
    if (now >= plan.end) {
      lapsed.push(plan.id);
      continue;
    }
    // An elapsed conflict cannot block a grant for the remaining minutes.
    const remaining = { ...plan, start: Math.max(now, plan.start) };
    const result = allocate(remaining, inventory, bookings);
    if (result.ok) {
      bookings.push(result.booking);
      promoted.push(result.booking);
    } else {
      standby.push(entry);
      skipped.push(privateReason(plan.id, result));
    }
  }
  return { bookings, standby, strikes, promoted, skipped, lapsed };
}
