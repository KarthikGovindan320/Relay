import { cpSync, rmSync } from "node:fs";
rmSync("dist/public", { recursive: true, force: true });
cpSync("public", "dist/public", { recursive: true });
cpSync("dist/src/main.js", "dist/public/live.js");
cpSync("dist/src/desk.js", "dist/public/desk.js");
