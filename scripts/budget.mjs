import { readdirSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
const files = readdirSync("dist/public", {
  recursive: true,
  withFileTypes: true,
}).filter((f) => f.isFile());
const bytes = files.reduce(
  (n, f) => n + gzipSync(readFileSync(f.parentPath + "/" + f.name)).length,
  0,
);
console.info("Compressed browser assets (bytes)", bytes);
if (!bytes || bytes > 100 * 1024) process.exitCode = 1;
