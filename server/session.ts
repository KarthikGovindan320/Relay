import { createHmac, timingSafeEqual } from "node:crypto";
import { role, type Role } from "../src/domain/campus.js";

interface Session {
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
/** Ignore malformed or altered cookies, even if a valid share link is supplied. */
export function session(secret: string, cookies: string): Session | null {
  const match = /(?:^|; *)relay=([a-f0-9-]{36})\.(\w+)\.([\w-]+)(?:;|$)/.exec(
    cookies,
  );
  if (!match) return null;
  const [, id, name, mac] = match as unknown as [
    string,
    string,
    string,
    string,
  ];
  const parsed = role.safeParse(name);
  if (!parsed.success || !valid(mac, sign(secret, "demo", id + "." + name)))
    return null;
  return { id, role: parsed.data };
}
/** Set a host-only session for the selected simulation. */
export function cookie(secret: string, user: Session, secure: boolean): string {
  const value = user.id + "." + user.role;
  return (
    "relay=" +
    value +
    "." +
    sign(secret, "demo", value) +
    "; Path=/; Max-Age=86400; HttpOnly; SameSite=Lax" +
    (secure ? "; Secure" : "")
  );
}
/** Rotate the six-digit desk code after every successful change. */
export function otp(secret: string, id: string, version: number): string {
  return String(
    Buffer.from(
      sign(secret, "desk", id + "." + String(version)),
      "base64url",
    ).readUInt32BE() % 1000000,
  ).padStart(6, "0");
}
