import { Rejection, type Campus, type Context } from "../src/domain/campus.js";
import { transition } from "../src/domain/transition.js";
import type { Store } from "./store.js";
import { otp, sign } from "./session.js";

interface Clock extends Campus {
  wall?: number;
}
function at(state: Clock, wall: number): Clock {
  const previous = state.wall ?? state.origin;
  return {
    ...state,
    now: state.now + Math.max(0, wall - previous),
    wall: Math.max(wall, previous),
  };
}
function expired(state: Campus): boolean {
  return (
    state.bookings.some(
      (b) => b.end <= state.now || (!b.checkedIn && b.checkInBy <= state.now),
    ) ||
    state.pending.some((p) => p.end <= state.now) ||
    state.standby.some((s) => s.plan.end <= state.now)
  );
}
async function read(store: Store, id: string): Promise<Campus> {
  const state = await store.read(id);
  if (!state) throw new Rejection(409, "Demo unavailable. Open a new demo.");
  return state;
}
/** Account for real elapsed minutes once, independently of simulated time jumps. */
export async function current(
  store: Store,
  id: string,
  wall: number,
): Promise<Campus> {
  const state = at(await read(store, id), wall);
  if (!expired(state)) return state;
  const fingerprint = "sweep-" + String(state.version);
  await store.change(
    id,
    {
      version: state.version,
      actor: "clock",
      commandId: fingerprint,
      fingerprint,
    },
    (old) =>
      transition(at(old, wall), {
        role: "warden",
        otp: "",
        command: { action: "tick", now: state.now },
      }),
  );
  return read(store, id);
}
interface Mutation extends Omit<Context, "otp"> {
  version: number;
  id: string;
  wall: number;
}
/** Commit the exact form once. Never persist the check-in code in receipts. */
export async function mutate(
  store: Store,
  secret: string,
  input: Mutation,
): Promise<void> {
  const { id, role, version, command, wall } = input;
  const fingerprint = sign(
    secret,
    "request",
    JSON.stringify([id, role, version, command]),
  );
  await current(store, id, wall);
  await store.change(
    id,
    { actor: role, version, commandId: fingerprint, fingerprint },
    (state) =>
      transition(at(state, wall), {
        role,
        command,
        otp: otp(
          secret,
          id,
          state.deskName && command.action === "checkin" ? command.id : version,
        ),
      }),
  );
}
