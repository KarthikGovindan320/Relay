import { onShelf, requireClearance } from "./custody.js";
import { allocate, type Conflict, type PlanRequest } from "./allocation.js";
import { Rejection, type Campus, type Context, type Role } from "./campus.js";
import { overlaps } from "./interval.js";

type Book = Extract<Context["command"], { action: "book" }>;
type Space = Campus["spaces"][number];
const HOUR = 60;
const DAY = 24 * HOUR;
const START_TOLERANCE = 2;
const DAILY_LIMIT = 3;
const DURATIONS = [HOUR, 2 * HOUR, 3 * HOUR, 4 * HOUR];

// Keep usage on the serialized snapshot even after plans leave the schedule.
interface WithUsage extends Campus {
  dailyRequests?: { day: number; owners: Role[] };
}

function countRequest(state: WithUsage, owner: Role): WithUsage {
  const day = Math.floor((state.now - state.origin) / DAY);
  const owners =
    state.dailyRequests?.day === day ? state.dailyRequests.owners : [];
  if (owners.filter((role) => role === owner).length >= DAILY_LIMIT)
    throw new Rejection(409, "Daily limit of three requests reached.");
  return { ...state, dailyRequests: { day, owners: [...owners, owner] } };
}

function validateEquipment(state: Campus, request: Book): void {
  const { pool, quantity, space } = request;
  if (!pool) {
    if (!space || quantity !== 0)
      throw new Rejection(
        422,
        "Choose a space or request equipment with a quantity.",
      );
    return;
  }
  const stock = state.inventory.filter((unit) => unit.pool === pool).length;
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > stock)
    throw new Rejection(
      422,
      "Choose an available equipment type and a valid quantity.",
    );
}

function requestedStart(now: number, request: Book) {
  return request.start === "now" ? now : request.start;
}
function validateTime(
  now: number,
  request: Book,
  space: Space | undefined,
): void {
  const { duration } = request;
  const start = requestedStart(now, request);
  if (
    !Number.isSafeInteger(start) ||
    start < now - START_TOLERANCE ||
    start > now + DAY
  )
    throw new Rejection(422, "Start within the next 24 hours.");
  if (space?.kind === "court" && duration !== HOUR)
    throw new Rejection(422, "Court bookings last one hour.");
  if (!DURATIONS.includes(duration))
    throw new Rejection(422, "Choose one to four whole hours.");
}

function validateEvent(request: Book, space: Space): void {
  if (!request.title.trim()) throw new Rejection(422, "Enter an event title.");
  if (
    !Number.isInteger(request.people) ||
    request.people < 1 ||
    request.people > space.capacity
  )
    throw new Rejection(
      422,
      `Enter an attendance of 1 to ${String(space.capacity)}.`,
    );
}

/** Keep every shared reservation inside the lifetime of its staff and student access. */
export function lastMinute(state: Campus): number {
  return (state.deskName ? state.origin : state.now) + DAY;
}
function validateRequest(state: Campus, request: Book): Space | undefined {
  const space = state.spaces.find(({ id }) => id === request.space);
  if (request.space && !space)
    throw new Rejection(422, "Choose a listed space.");
  validateEquipment(state, request);
  validateTime(state.now, request, space);
  if (space?.kind === "venue") validateEvent(request, space);
  if (space?.kind === "court" && request.people > space.capacity)
    throw new Rejection(422, "Attendance exceeds the space capacity.");
  return space;
}

/** Include unallocated plans when checking for duplicates and cancellations. */
export function activePlans(state: Campus): PlanRequest[] {
  return [
    ...state.bookings,
    ...state.pending,
    ...state.standby.map(({ plan }) => plan),
  ];
}

function duplicates(current: PlanRequest, plan: PlanRequest): boolean {
  if (current.owner !== plan.owner || !overlaps(current, plan)) return false;
  if (plan.space) return current.space === plan.space;
  return current.space === null && current.pool === plan.pool;
}

/** Pair each private outcome with the warden's audit copy. */
export function notices(
  plan: Pick<PlanRequest, "id" | "owner">,
  outcome: string,
): Campus["notices"] {
  const message = `${plan.id} · ${outcome}`;
  if (plan.owner === "warden") return [{ recipient: "warden", message }];
  return [
    { recipient: plan.owner, message },
    { recipient: "warden", message },
  ];
}

/** Explain a skipped plan without naming the current holder. */
export function conflictReason(conflict: Conflict): string {
  return conflict.reason === "space-busy"
    ? "Space is busy."
    : `Available units: ${String(conflict.available)}.`;
}

/** Allocate the remaining interval against current holds, including on late approval. */
export function admit(state: Campus, plan: PlanRequest): Campus {
  const remaining = { ...plan, start: Math.max(state.now, plan.start) };
  const result = allocate(remaining, onShelf(state), state.bookings);
  if (result.ok)
    return {
      ...state,
      bookings: [...state.bookings, result.booking],
      notices: [...state.notices, ...notices(plan, "Booking confirmed.")],
    };
  return {
    ...state,
    standby: [...state.standby, { plan, enqueuedAt: state.now }],
    notices: [
      ...state.notices,
      ...notices(plan, `Approved standby. ${conflictReason(result)}`),
    ],
  };
}

function makePlan(state: Campus, owner: Role, request: Book) {
  const start = Math.max(state.now, requestedStart(state.now, request));
  const plan: PlanRequest = {
    // Lexical ID order breaks equal enqueue times by request order.
    id: `p-${String(state.version + 1).padStart(10, "0")}`,
    owner,
    space: request.space || null,
    pool: request.pool || null,
    quantity: request.quantity,
    start,
    end: start + request.duration,
  };
  if (state.deskName && plan.end > lastMinute(state))
    throw new Rejection(
      422,
      "Choose a shorter booking that finishes before the desk expires.",
    );
  return plan;
}
/** Validate a student request before charging quota or reserving resources. */
export function submit(state: Campus, owner: Role, request: Book): Campus {
  if (owner === "warden")
    throw new Rejection(403, "Only students can request bookings.");
  requireClearance(state, owner);
  const space = validateRequest(state, request);
  const plan = makePlan(state, owner, request);
  if (activePlans(state).some((current) => duplicates(current, plan)))
    throw new Rejection(
      409,
      "You already requested that resource for this time.",
    );
  const next = countRequest(state, owner);
  if (space?.kind !== "venue") return admit(next, plan);
  const event = { title: request.title.trim(), people: request.people };
  return {
    ...next,
    events: { ...state.events, [plan.id]: event },
    pending: [...state.pending, plan],
    notices: [...state.notices, ...notices(plan, "Pending warden approval.")],
  };
}
