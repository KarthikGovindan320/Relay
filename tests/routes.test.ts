import { expect, it } from "vitest";
import { route } from "../server/routes.js";
import { loadConfig } from "../server/config.js";
it("validates the listener port", () => {
  expect(loadConfig({}).port).toBe(8080);
  expect(loadConfig({ PORT: "4817" }).port).toBe(4817);
  expect(() => loadConfig({ PORT: "65536" })).toThrow();
});
it.each([
  ["/", 200, "entry"],
  ["/styles.css", 200, "styles"],
  ["/public/styles.css", 404, "Not found"],
  ["/api/health", 200, '{"ok":true}'],
  ["/favicon.ico", 204, ""],
  ["/missing", 404, "Not found"],
] as const)("serves %s with a strict policy", (path, status, body) => {
  const result = route(path, "entry", "styles");
  expect(result).toMatchObject({ status, body });
  expect(result.headers["Content-Security-Policy"]).toContain(
    "form-action 'self'",
  );
  expect(result.headers["X-Content-Type-Options"]).toBe("nosniff");
  expect(result.headers["Content-Security-Policy"]).not.toMatch(
    /unsafe-inline|unsafe-eval/,
  );
});
