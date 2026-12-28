import { overlaps, type Interval } from "./interval.js";

export interface PlanRequest extends Interval {
  id: string;
  owner: string;
  space: string | null;
  pool: string | null;
  quantity: number;
}

export interface Unit {
  id: string;
  pool: string;
}

export interface Busy extends Interval {
  space: string | null;
  unitIds: readonly string[];
}

export interface Booking extends PlanRequest {
  unitIds: readonly string[];
  checkInBy: number;
  checkedIn: boolean;
}

export type Conflict =
  { reason: "space-busy" } | { reason: "pool-shortage"; available: number };

type Allocation = { ok: true; booking: Booking } | ({ ok: false } & Conflict);

const GRACE_MINUTES = 10;

function validatePlan(plan: PlanRequest): void {
  const { start, end, pool, quantity, space } = plan;
  if (![start, end].every(Number.isSafeInteger) || start >= end)
    throw new RangeError("Expected a positive interval in whole epoch minutes");
  if (!Number.isSafeInteger(quantity) || quantity < 0)
    throw new RangeError("Expected a nonnegative integer quantity");
  if ((pool === null) !== (quantity === 0) || (space === null && pool === null))
    throw new RangeError("Expected a space or a pool with positive quantity");
}

function freeUnits(
  inventory: readonly Unit[],
  pool: string | null,
  occupied: ReadonlySet<string>,
): Set<string> {
  const free = new Set<string>();
  for (const unit of inventory)
    if (unit.pool === pool && !occupied.has(unit.id)) free.add(unit.id);
  return free;
}

/** Select a complete plan against one snapshot, with stable physical IDs across inventory orderings. */
export function allocate(
  plan: PlanRequest,
  inventory: readonly Unit[],
  busy: readonly Busy[],
): Allocation {
  validatePlan(plan);
  const occupied = new Set<string>();
  for (const hold of busy) {
    if (!overlaps(plan, hold)) continue;
    if (plan.space !== null && plan.space === hold.space)
      return { ok: false, reason: "space-busy" };
    for (const id of hold.unitIds) occupied.add(id);
  }

  const free = freeUnits(inventory, plan.pool, occupied);
  if (free.size < plan.quantity)
    return { ok: false, reason: "pool-shortage", available: free.size };

  return {
    ok: true,
    booking: {
      ...plan,
      unitIds: [...free].sort().slice(0, plan.quantity),
      checkedIn: false,
      checkInBy: Math.min(plan.start + GRACE_MINUTES, plan.end),
    },
  };
}
