export const headers = {
  "Content-Security-Policy":
    "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "same-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Cross-Origin-Opener-Policy": "same-origin",
};
/** Serve the built entry and health probe without exposing filesystem paths. */
export function route(
  path: string,
  html: string,
  css: string,
): { status: number; headers: Record<string, string>; body: string } {
  if (path === "/")
    return {
      status: 200,
      headers: { ...headers, "Content-Type": "text/html; charset=utf-8" },
      body: html,
    };
  if (path === "/styles.css")
    return {
      status: 200,
      headers: { ...headers, "Content-Type": "text/css; charset=utf-8" },
      body: css,
    };
  if (path === "/api/health")
    return {
      status: 200,
      headers: { ...headers, "Content-Type": "application/json" },
      body: '{"ok":true}',
    };
  if (path === "/favicon.ico") return { status: 204, headers, body: "" };
  return { status: 404, headers, body: "Not found" };
}
