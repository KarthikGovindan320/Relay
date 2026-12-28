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
