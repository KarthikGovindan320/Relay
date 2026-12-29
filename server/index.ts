import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { Pool } from "pg";
import { createStore } from "./store.js";
import { application } from "./app.js";
import { loadConfig } from "./config.js";
const { port, secure, secret } = loadConfig(process.env);
const pool = new Pool({
  max: 4,
  connectionTimeoutMillis: 5000,
  idleTimeoutMillis: 15000,
});
pool.on("error", () => {
  console.error("Database connection closed");
});
const assets = new Map(
  [
    "index.html",
    "styles.css",
    "dashboard.css",
    "status.css",
    "live.js",
    "desk.js",
  ].map((name) => [
    name === "index.html" ? "/" : "/" + name,
    readFileSync("dist/public/" + name, "utf8"),
  ]),
);
application({
  assets,
  store: createStore(pool),
  secure,
  secret: secret ?? randomBytes(32).toString("hex"),
}).listen(port, "0.0.0.0");
