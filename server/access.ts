import { randomUUID } from "node:crypto";
import { z } from "zod";
import { command, Rejection, demoRole } from "../src/domain/campus.js";
import { emptyDesk, seed } from "../src/domain/seed.js";
import { formKey, redeem, type Session } from "./session.js";
import type { Store } from "./store.js";

const entry = z.union([
  z.strictObject({ path: z.literal("/api/demo"), role: demoRole }),
  z.strictObject({ path: z.literal("/api/reset"), stock: z.enum(["2", "3"]) }),
  z.strictObject({
    path: z.literal("/api/create"),
    name: z.string().trim().min(1).max(48),
  }),
  z.strictObject({ path: z.literal("/api/join"), pass: z.string().trim() }),
]);
interface Visit {
  store: Store;
  wall: number;
  secret: string;
  path: string;
  user: Session | null;
}

/** Create isolated desks and never switch or reset a signed shared role. */
export async function enter(
  v: Visit,
  data: Record<string, string>,
): Promise<Session> {
  const result = entry.safeParse({ ...data, path: v.path });
  if (!result.success)
    throw new Rejection(422, "Check the workspace or example details.");
  const input = result.data;
  if (input.path === "/api/join") return redeem(v.secret, input.pass);
  const id = randomUUID();
  const expires = Date.now() + 86400000;
  if (input.path === "/api/create") {
    await v.store.create(id, emptyDesk(v.wall, input.name));
    return {
      id,
      expires: expires + 30 * 86400000,
      role: "warden",
      mode: "desk",
    };
  }
  if (v.user?.mode === "desk")
    throw new Rejection(403, "Open the example in a separate browser.");
  return example(v, input, { id, expires });
}
type Example = Extract<
  z.infer<typeof entry>,
  { path: "/api/demo" | "/api/reset" }
>;
async function example(
  v: Visit,
  input: Example,
  base: Pick<Session, "id" | "expires">,
): Promise<Session> {
  if (input.path === "/api/demo" && v.user)
    return { ...v.user, role: input.role };
  const selected = input.path === "/api/demo" ? input.role : v.user?.role;
  if (!selected) throw new Rejection(422, "Open the example first.");
  await v.store.create(
    base.id,
    seed(v.wall, "stock" in input && input.stock === "3"),
  );
  return { ...base, mode: "demo", role: selected };
}

/** Bind validated actions to the desk and role that rendered the form. */
export function parseAction(
  user: Session,
  data: Record<string, string>,
  secret: string,
): { version: number; scope: string; input: z.infer<typeof command> } {
  const { version, scope, ...fields } = data;
  const parsed = command.safeParse(fields);
  if (!parsed.success || !/^\d{1,10}$/.test(version ?? ""))
    throw new Rejection(422, "Check the booking details.");
  if (user.mode === "desk" && parsed.data.action === "advance")
    throw new Rejection(403, "Shared desks use real time.");
  if (scope !== formKey(secret, user))
    throw new Rejection(
      409,
      "This form belongs to a different desk or role. Refresh before continuing.",
    );
  return { version: Number(version), scope, input: parsed.data };
}
