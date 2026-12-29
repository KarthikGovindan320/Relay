import { createHmac, timingSafeEqual } from "node:crypto";
import { seats, returnsOnly } from "../src/domain/members.js";
import { lastMinute } from "../src/domain/requests.js";
import type { Campus } from "../src/domain/campus.js";
import { z } from "zod";
import { Rejection, role, type Role } from "../src/domain/campus.js";

export interface Session {
  mode: "demo" | "desk";
  expires: number;
  id: string;
  role: Role;
}
/** Separate read links, command receipts and role cookies by purpose. */
export function sign(secret: string, purpose: string, value: string): string {
  return createHmac("sha256", secret)
    .update(purpose + "|" + value)
    .digest("base64url");
}
function valid(value: string, expected: string): boolean {
  const bytes = Buffer.from(value);
  const target = Buffer.from(expected);
  return bytes.length === target.length && timingSafeEqual(bytes, target);
}
/** Only accept a campus identifier with a read-only signature. */
export function publicId(secret: string, token: string): string | null {
  const id = token.slice(0, 36);
  return valid(token, id + "." + sign(secret, "share", id)) ? id : null;
}
const credential = z.tuple([
  z.uuid(),
  role,
  z.enum(["demo", "desk"]),
  z.coerce.number().int().positive(),
]);
function encode(secret: string, user: Session, purpose: string) {
  const value = [user.id, user.role, user.mode, user.expires].join(".");
  return value + "." + sign(secret, purpose, value);
}
function decode(
  secret: string,
  token: string,
  purpose: string,
): Session | null {
  const parts = token.split(".");
  const mac = parts.pop();
  const parsed = credential.safeParse(parts);
  if (
    !parsed.success ||
    !valid(String(mac), sign(secret, purpose, parts.join(".")))
  )
    return null;
  const [id, name, mode, expires] = parsed.data;
  if (expires <= Date.now()) return null;
  return { id, role: name, mode, expires };
}
/** Verify the scope and expiry even when a client retains a stale cookie. */
export function session(secret: string, cookies: string): Session | null {
  const token = /(?:^|; *)relay=([^;]+)/.exec(cookies)?.[1];
  return token ? decode(secret, token, "session") : null;
}
/** Students keep the original booking cutoff even while staff can accept late returns. */
export function passes(secret: string, user: Session, state: Campus): string[] {
  if (user.mode !== "desk" || user.role !== "warden" || returnsOnly(state))
    return [];
  const expires = lastMinute(state) * 60_000;
  return seats(state).map((seat) =>
    encode(secret, { ...user, role: seat, expires }, "seat"),
  );
}
/** Redeeming a pass preserves its absolute expiry. */
export function redeem(secret: string, token: string): Session {
  const user = decode(secret, token, "seat");
  if (!user)
    throw new Rejection(403, "This student pass is invalid or expired.");
  return user;
}
/** Scope sessions to this host and require HTTPS in production. */
export function cookie(secret: string, user: Session, secure: boolean): string {
  return (
    "relay=" +
    encode(secret, user, "session") +
    "; Path=/; Max-Age=" +
    String(Math.ceil((user.expires - Date.now()) / 1000)) +
    "; HttpOnly; SameSite=Lax" +
    (secure ? "; Secure" : "")
  );
}
/** Tie an open form to the desk and role that rendered it, even across tabs. */
export function formKey(secret: string, user: Session): string {
  return sign(
    secret,
    "form",
    JSON.stringify([user.id, user.role, user.mode, user.expires]),
  );
}
/** Shared codes follow a booking. The role-switching example uses the schedule version. */
export function otp(
  secret: string,
  id: string,
  version: number | string,
): string {
  return String(
    Buffer.from(
      sign(secret, "desk", id + "." + String(version)),
      "base64url",
    ).readUInt32BE() % 1000000,
  ).padStart(6, "0");
}
