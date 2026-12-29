import type { Booking, PlanRequest, Unit } from "./allocation.js";
import type { StandbyEntry } from "./standby.js";
import { z } from "zod";

export const demoRole = z.enum(["a", "b", "warden"]);
export const role = z.union([demoRole, z.string().regex(/^seat-[1-9]\d?$/)]);
export type Role = z.infer<typeof role>;
interface Space {
  id: string;
  name: string;
  kind: "venue" | "court";
  capacity: number;
}
interface EventInfo {
  title: string;
  people: number;
}
interface Notice {
  recipient: string;
  message: string;
}
export interface Campus {
  deskName?: string;
  members?: string[];
  version: number;
  loans?: Booking[];
  now: number;
  origin: number;
  spaces: Space[];
  inventory: Unit[];
  bookings: Booking[];
  standby: StandbyEntry[];
  pending: PlanRequest[];
  events: Record<string, EventInfo>;
  strikes: { id: string; owner: string }[];
  notices: Notice[];
}
const id = z.string().regex(/^[a-z0-9-]{1,40}$/);
const number = z
  .string()
  .regex(/^\d{1,10}$/)
  .transform(Number);
export const command = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("invite"),
    name: z.string().trim().min(1).max(36),
  }),
  z.strictObject({
    action: z.literal("maintenance"),
    space: id,
    start: z.union([z.literal("now"), number]),
    duration: number,
    reason: z.string().trim().min(1).max(120),
  }),
  z.strictObject({
    action: z.literal("custody"),
    id,
    step: z.enum(["issue", "return"]),
    tags: z.string().trim().min(1).max(80),
  }),
  z.strictObject({
    action: z.literal("book"),
    space: id.or(z.literal("")),
    pool: id.or(z.literal("")),
    quantity: number,
    start: z.union([z.literal("now"), number]),
    duration: number,
    title: z.string().trim().max(60),
    people: number,
  }),
  z.strictObject({ action: z.literal("approve"), id }),
  z.strictObject({
    action: z.literal("cancel"),
    close: z.literal("space").optional(),
    id,
    reason: z.string().trim().max(120),
  }),
  z.strictObject({
    action: z.literal("checkin"),
    id,
    code: z.string().regex(/^\d{6}$/),
  }),
  z.strictObject({
    action: z.literal("advance"),
    minutes: z.enum(["1", "10", "60"]).transform(Number),
  }),
  z.strictObject({ action: z.literal("tick"), now: z.number().int() }),
]);
type Command = z.infer<typeof command>;
export interface Context {
  role: Role;
  command: Command;
  otp: string;
}
export class Rejection extends Error {
  constructor(
    public status: 403 | 409 | 422,
    message: string,
  ) {
    super(message);
  }
}
