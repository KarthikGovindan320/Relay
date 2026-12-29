import { allocate, type PlanRequest } from "./allocation.js";
import { Rejection, type Campus, type Context } from "./campus.js";
import { lastMinute, notices } from "./requests.js";

type Block = Extract<Context["command"], { action: "maintenance" }>;

function interval(state: Campus, request: Block) {
  const start = request.start === "now" ? state.now : request.start;
  const end = start + request.duration;
  if (!Number.isSafeInteger(start) || start < state.now)
    throw new Rejection(422, "Choose Now or a future maintenance start.");
  if (!Number.isSafeInteger(end) || end <= start || end > lastMinute(state))
    throw new Rejection(
      422,
      "Choose a positive duration that ends within the scheduling window.",
    );
  return { start, end };
}

/** Reserve just the space under the same interval rules as a student request, without displacing anyone. */
export function maintenance(state: Campus, request: Block): Campus {
  const reason = request.reason.trim();
  if (!reason) throw new Rejection(422, "Enter a maintenance reason.");
  const space = state.spaces.find((s) => s.id === request.space);
  if (!space) throw new Rejection(422, "Choose a listed space.");
  const plan: PlanRequest = {
    ...interval(state, request),
    id: "closed-" + String(state.version + 1),
    owner: "warden",
    space: space.id,
    pool: null,
    quantity: 0,
  };
  const result = allocate(plan, [], state.bookings);
  if (!result.ok)
    throw new Rejection(
      409,
      "This space already has a booking or closure. Choose a free interval or manage the existing plan.",
    );
  // Maintenance does not require physical check-in and must survive the no-show sweep.
  return {
    ...state,
    bookings: [...state.bookings, { ...result.booking, checkedIn: true }],
    notices: [
      ...state.notices,
      ...notices(plan, `Maintenance · ${space.name} · ${reason}`),
    ],
  };
}
