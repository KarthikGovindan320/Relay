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
  ["/api/health", 200, '{"ok":true}'],
  ["/favicon.ico", 204, ""],
  ["/missing", 404, "Not found"],
] as const)("serves %s with a strict policy", (path, status, body) => {
  const result = route(path, "entry");
  expect(result).toMatchObject({ status, body });
  expect(result.headers["Content-Security-Policy"]).not.toMatch(
    /unsafe-inline|unsafe-eval/,
  );
});
