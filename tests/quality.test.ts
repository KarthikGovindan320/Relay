import { expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
it("keeps the domain independent of runtime adapters", () => {
  const files = readdirSync("src/domain", {
    recursive: true,
    encoding: "utf8",
  }).filter((f) => f.endsWith(".ts"));
  expect(files.length).toBeGreaterThan(0);
  for (const file of files)
    expect(readFileSync("src/domain/" + file, "utf8")).not.toMatch(
      /node:|fetch\(|process\.env|\/server\/|from ['"]react/,
    );
});
it("keeps secrets and unsafe DOM operations out of application files", () => {
  const paths = execFileSync("git", ["ls-files"], { encoding: "utf8" }).split(
    "\n",
  );
  for (const path of paths) {
    expect(path).not.toMatch(/(^|\/)\.env/);
    if (/^(src|server|public)\//.test(path))
      expect(readFileSync(path, "utf8")).not.toMatch(
        /\.innerHTML\s*=|\beval\(|BEGIN .*PRIVATE KEY/,
      );
  }
});
