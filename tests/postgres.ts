import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createInterface } from "node:readline";
import { Pool } from "pg";
import { z } from "zod";

const config = z.object({
  user: z.string().min(1),
  password: z.string().min(1),
  port: z.coerce.number().positive(),
});

// Keep pg_virtualenv alive until teardown. EOF also cleans up if Vitest exits.
const bootstrap = `
  const {PGUSER: user, PGPASSWORD: password, PGPORT: port} = process.env;
  console.log(JSON.stringify({user, password, port}));
  process.stdin.resume();
`;

/** Run the real migration exclusively in a fresh PostgreSQL 16 cluster. */
export async function postgres() {
  const child = spawn(
    "/usr/bin/pg_virtualenv",
    ["-v", "16", "-t", process.execPath, "-e", bootstrap],
    {
      env: { ...process.env, PGPORT: undefined },
      stdio: ["pipe", "pipe", "inherit"],
    },
  );
  await once(child, "spawn");
  const closed = once(child, "close");
  const output = createInterface({ input: child.stdout });
  let pool: Pool | undefined;
  async function stop() {
    try {
      await pool?.end();
    } finally {
      child.stdin.end();
      await closed;
    }
  }
  try {
    for await (const line of output) {
      if (!line.startsWith("{")) continue;
      pool = new Pool({
        ...config.parse(JSON.parse(line)),
        host: "localhost",
        database: "postgres",
      });
      await pool.query(await readFile("db/001_ledger.sql", "utf8"));
      return { pool, stop };
    }
    throw new Error("pg_virtualenv did not start PostgreSQL 16.");
  } catch (error) {
    await stop();
    throw error;
  }
}
