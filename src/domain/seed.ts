import type { Campus, Role } from "./campus.js";
import type { PlanRequest } from "./allocation.js";

export const labels: Record<Role, string> = {
  a: "Student A",
  b: "Student B",
  warden: "Admin/Warden",
};

/** The first group needs three projectors. A separate checked-out unit leaves only two. */
export function seed(now: number, allFree: boolean): Campus {
  const base: PlanRequest = {
    id: "holder",
    owner: "a",
    start: now,
    end: now + 120,
    space: "seminar",
    pool: null,
    quantity: 0,
  };
  const projector = {
    ...base,
    space: null,
    pool: "projector",
    quantity: 1,
    id: "loan",
    owner: "media",
    checkedIn: true,
    unitIds: ["P3"],
    checkInBy: now + 10,
  };
  return {
    version: 0,
    origin: now,
    now,
    ...catalog(),
    bookings: [
      { ...base, checkedIn: false, checkInBy: now + 10, unitIds: [] },
      ...(allFree ? [] : [projector]),
    ],
    standby: [
      {
        plan: {
          ...base,
          id: "theatre",
          owner: "theatre",
          pool: "projector",
          quantity: 3,
        },
        enqueuedAt: now - 20,
      },
      {
        plan: {
          ...base,
          id: "film",
          owner: "b",
          pool: "projector",
          quantity: 2,
        },
        enqueuedAt: now - 10,
      },
    ],
    pending: [],
    strikes: [],
    notices: [],
  };
}

/** Start with the catalog alone, without reservations or sample identities. */
export function emptyDesk(now: number, deskName: string): Campus {
  return {
    ...catalog(),
    deskName,
    now,
    origin: now,
    version: 0,
    bookings: [],
    standby: [],
    pending: [],
    strikes: [],
    notices: [],
    events: {},
  };
}

function catalog(): Pick<Campus, "spaces" | "inventory" | "events"> {
  return {
    events: {
      holder: { title: "Debate Society", people: 45 },
      theatre: { title: "Theatre Club", people: 70 },
      film: { title: "Film Club", people: 80 },
    },
    spaces: [
      { id: "seminar", name: "Seminar Hall 2", kind: "venue", capacity: 100 },
      {
        id: "auditorium",
        name: "Open Air Auditorium",
        kind: "venue",
        capacity: 400,
      },
      {
        id: "badminton",
        name: "Badminton Court 1",
        kind: "court",
        capacity: 4,
      },
      { id: "squash", name: "Squash Court", kind: "court", capacity: 2 },
      { id: "study", name: "Library Study Room", kind: "court", capacity: 6 },
    ],
    inventory: [
      { id: "P1", pool: "projector" },
      { id: "P2", pool: "projector" },
      { id: "P3", pool: "projector" },
      { id: "C1", pool: "camera" },
      { id: "AV1", pool: "av-kit" },
    ],
  };
}
