import { hash } from "node:crypto";
import { DatabaseError, type Pool, type PoolClient } from "pg";
import { Rejection, type Campus } from "../src/domain/campus.js";
import { project, schedule } from "./schedule.js";

interface CommandMeta {
  actor: string;
  commandId: string;
  version: number;
  fingerprint: string;
}

export interface Store {
  create(id: string, state: Campus): Promise<void>;
  read(id: string): Promise<Campus | null>;
  change(
    id: string,
    meta: CommandMeta,
    apply: (state: Campus) => Campus,
  ): Promise<void>;
}

const CONFLICT = 409;

async function transaction(
  pool: Pool,
  run: (client: PoolClient) => Promise<void>,
) {
  const client = await pool.connect();
  // pg-pool listens only while a client is idle. During checkout the pending
  // query rejects on disconnect and the client also emits an error event.
  let disconnected = false;
  const onDisconnect = () => {
    disconnected = true;
  };
  client.on("error", onDisconnect);
  let discard = true;
  try {
    await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
    await run(client);
    await client.query("COMMIT");
    discard = false;
  } catch (error) {
    await client.query("ROLLBACK");
    discard = false;
    if (error instanceof DatabaseError && error.code === "23P01")
      throw new Rejection(CONFLICT, "A requested unit is already booked.");
    throw error;
  } finally {
    // A failed rollback must never return a broken session to the pool.
    client.off("error", onDisconnect);
    client.release(discard || disconnected);
  }
}

async function lockedState(client: PoolClient, id: string, meta: CommandMeta) {
  const {
    rows: [campus],
  } = await client.query<{ version: string; state: Campus }>(
    "SELECT version, state FROM campus WHERE id = $1 FOR UPDATE",
    [id],
  );
  if (!campus) throw new Rejection(CONFLICT, "Campus unavailable.");

  const {
    rows: [receipt],
  } = await client.query<{ actor_id: string; fingerprint: string }>(
    `SELECT actor_id, body->>'fingerprint' AS fingerprint
     FROM receipt WHERE campus_id = $1 AND command_id = $2`,
    [id, meta.commandId],
  );
  if (receipt) {
    if (
      receipt.actor_id !== meta.actor ||
      receipt.fingerprint !== meta.fingerprint
    )
      throw new Rejection(CONFLICT, "Command ID already used.");
    return null;
  }
  if (Number(campus.version) !== meta.version)
    throw new Rejection(CONFLICT, "Schedule changed. Refresh and try again.");
  return campus.state;
}

function statuses(state: Campus) {
  return new Map(
    schedule(state).map(({ request, status }) => [request.id, status]),
  );
}

function outcomes(before: Map<string, string>, state: Campus) {
  const after = statuses(state);
  const changes = [];
  for (const [id, status] of after)
    if (before.get(id) !== status) changes.push({ id, status });
  for (const id of before.keys())
    if (!after.has(id)) changes.push({ id, status: "released" });
  return changes;
}

async function record(
  client: PoolClient,
  command: CommandMeta & { id: string },
  result: { state: Campus; before: Map<string, string>; noticeCount: number },
) {
  const { id, actor, commandId, fingerprint } = command;
  const { state, before, noticeCount } = result;
  await client.query(
    `INSERT INTO receipt (campus_id, version, command_id, actor_id, body)
     VALUES ($1, $2, $3, $4, $5)`,
    [
      id,
      state.version,
      commandId,
      actor,
      { fingerprint, outcomes: outcomes(before, state) },
    ],
  );
  await client.query(
    `INSERT INTO alert (campus_id, version, id, recipient_id, body)
     SELECT $1, $2, ordinal::text, notice->>'recipient',
            jsonb_build_object('message', notice->>'message')
     FROM jsonb_array_elements($3) WITH ORDINALITY AS n(notice, ordinal)`,
    [id, state.version, JSON.stringify(state.notices.slice(noticeCount))],
  );
}

/** Serialize each command under its campus lock, including the retry decision. */
export function createStore(pool: Pool): Store {
  return {
    create: (id, state) =>
      transaction(pool, async (client) => {
        await client.query(
          "INSERT INTO campus (id, version, now_minute, state) VALUES ($1, $2, $3, $4)",
          [id, state.version, state.now, state],
        );
        await project(client, id, state);
      }),

    async read(id) {
      const { rows } = await pool.query<{ state: Campus }>(
        "SELECT state FROM campus WHERE id = $1",
        [id],
      );
      return rows[0]?.state ?? null;
    },

    change: (id, meta, apply) =>
      transaction(pool, async (client) => {
        const command = {
          ...meta,
          id,
          fingerprint: hash("sha256", meta.fingerprint),
        };
        const current = await lockedState(client, id, command);
        if (!current) return;

        const before = statuses(current);
        const noticeCount = current.notices.length;
        const state = apply(current);
        if (state.version !== meta.version + 1)
          throw new Rejection(CONFLICT, "Expected one version increment.");
        await project(client, id, state);
        await client.query(
          "UPDATE campus SET version = $2, now_minute = $3, state = $4 WHERE id = $1",
          [id, state.version, state.now, state],
        );
        await record(client, command, { state, before, noticeCount });
      }),
  };
}
