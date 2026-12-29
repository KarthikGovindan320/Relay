import { labels } from "../src/domain/seed.js";
import { role, type Campus, type Context } from "../src/domain/campus.js";

const millisecondsPerMinute = 60_000;
const india = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

/** Keep the demo clock independent of both server and viewer time zones. */
export function stamp(minute: number): string {
  return india.format(minute * millisecondsPerMinute);
}

/** Encode untrusted text in element content and quoted attributes. */
export function escape(value: string | number): string {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** Display the same student names on bookings and custody records. */
export function ownerName(owner: string): string {
  const identity = role.safeParse(owner);
  return escape(identity.success ? labels[identity.data] : owner);
}

export interface Screen extends Campus {
  draft?: Extract<Context["command"], { action: "book" }>;
  code?: (plan: string) => string;
  formKey: string;
}
/** Bind every write to the snapshot the user actually saw. */
export function action(
  { version, formKey }: Screen,
  name: Exclude<Context["command"]["action"], "tick">,
  fields: string,
): string {
  return `<form method="post" action="/api/action" class="${name}">
    <input type="hidden" name="scope" value="${escape(formKey)}">
    <input type="hidden" name="version" value="${escape(version)}">
    <input type="hidden" name="action" value="${name}">
    ${fields}
  </form>`;
}

/** Use readable catalog names and safely display any newly introduced pool. */
export function gear(pool: string): string {
  switch (pool) {
    case "projector":
      return "Projector";
    case "camera":
      return "Camera";
    case "av-kit":
      return "AV kit";
    default:
      return escape(pool);
  }
}
