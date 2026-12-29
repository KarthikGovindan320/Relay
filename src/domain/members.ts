import { Rejection, type Campus, type Context } from "./campus.js";
import { lastMinute } from "./requests.js";
import { labels } from "./seed.js";

export const seatLimit = 100;

/** Keep old passes stable by assigning an immutable index to every added seat. */
export function seats(state: Campus): string[] {
  return [
    "a",
    "b",
    ...(state.members ?? []).map((_, i) => "seat-" + String(i + 1)),
  ];
}

/** Resolve a private student alias only in the owning desk. */
export function memberName(state: Campus, owner: string): string {
  if (owner.startsWith("seat-"))
    return state.members?.[Number(owner.slice(5)) - 1] ?? owner;
  return Object.hasOwn(labels, owner) ? String(labels[owner]) : owner;
}

/** Append an alias under the same version lock as the rest of the roster. */
export function invite(state: Campus, name: string): Campus {
  if (!state.deskName)
    throw new Rejection(403, "Create a shared desk to invite students.");
  const roster = seats(state);
  if (roster.length >= seatLimit)
    throw new Rejection(409, "This desk already has 100 students.");
  const key = (text: string) =>
    text.normalize("NFKC").toLowerCase().replace(/\s+/g, " ");
  if (
    [...roster, "warden"].some((id) => key(memberName(state, id)) === key(name))
  )
    throw new Rejection(422, "Choose a distinct student name.");
  return { ...state, members: [...(state.members ?? []), name] };
}

/** Booking rights end at minute precision even if the staff cookie still exists. */
export function returnsOnly(state: Campus): boolean {
  return Boolean(state.deskName) && state.now >= lastMinute(state);
}

/** The internal clock may expire holds while the warden reconciles outstanding tags. */
export function canSettle(command: Context["command"]): boolean {
  return (
    command.action === "tick" ||
    (command.action === "custody" && command.step === "return")
  );
}
