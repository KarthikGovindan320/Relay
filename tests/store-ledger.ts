import { hash } from "node:crypto";
import { expect } from "vitest";
import type { Pool } from "pg";

async function rows(pool: Pool, sql: string, id: string) {
  return (await pool.query<Record<string, unknown>>(sql, [id])).rows;
}

/** Inspect physical units without consulting the JSON snapshot. */
export function holds(pool: Pool, id: string) {
  return rows(
    pool,
    `SELECT plan_id, unit_id, period::text FROM allocation
     WHERE campus_id = $1 ORDER BY plan_id, unit_id COLLATE "C"`,
    id,
  );
}

/** Read committed command versions for one tenant. */
export function versions(pool: Pool, id: string) {
  return rows(
    pool,
    "SELECT version FROM receipt WHERE campus_id = $1 ORDER BY version",
    id,
  );
}

/** Verify a failed command left no receipt or alert. */
export async function verifyNoHistory(pool: Pool, id: string) {
  expect(await versions(pool, id)).toEqual([]);
  expect(
    await rows(pool, "SELECT id FROM alert WHERE campus_id = $1", id),
  ).toEqual([]);
}

/** Verify seeded units, approvals, queue order and active holds. */
export async function verifySeed(pool: Pool, id: string) {
  expect(
    await rows(
      pool,
      "SELECT kind, count(*)::int FROM unit WHERE campus_id = $1 GROUP BY kind ORDER BY kind",
      id,
    ),
  ).toEqual([
    { kind: "gear", count: 5 },
    { kind: "space", count: 5 },
  ]);
  expect(
    await rows(
      pool,
      "SELECT id, status, enqueue_order::int FROM plan WHERE campus_id = $1 ORDER BY id",
      id,
    ),
  ).toEqual([
    { id: "film", status: "queued", enqueue_order: 90 },
    { id: "holder", status: "confirmed", enqueue_order: null },
    { id: "loan", status: "checked_in", enqueue_order: null },
    { id: "pending", status: "pending", enqueue_order: null },
    { id: "theatre", status: "queued", enqueue_order: 80 },
  ]);
  expect(await holds(pool, id)).toEqual([
    { plan_id: "holder", unit_id: "seminar", period: "[100,220)" },
    { plan_id: "loan", unit_id: "P3", period: "[100,220)" },
  ]);
}

/** Verify the ledger and history agree after the first no-show. */
export async function verifyPromotion(
  pool: Pool,
  id: string,
  meta: { actor: string; commandId: string; fingerprint: string },
) {
  expect(
    await rows(
      pool,
      "SELECT version::int, now_minute::int FROM campus WHERE id = $1",
      id,
    ),
  ).toEqual([{ version: 1, now_minute: 110 }]);
  expect(await holds(pool, id)).toEqual([
    ...["P1", "P2", "seminar"].map((unit_id) => ({
      plan_id: "film",
      unit_id,
      period: "[110,220)",
    })),
    { plan_id: "loan", unit_id: "P3", period: "[100,220)" },
  ]);
  expect(
    await rows(
      pool,
      "SELECT actor_id, command_id, body FROM receipt WHERE campus_id = $1",
      id,
    ),
  ).toEqual([
    {
      actor_id: meta.actor,
      command_id: meta.commandId,
      body: {
        fingerprint: hash("sha256", meta.fingerprint),
        outcomes: [
          { id: "film", status: "confirmed" },
          { id: "holder", status: "released" },
        ],
      },
    },
  ]);
  expect(
    await rows(
      pool,
      "SELECT recipient_id, body FROM alert WHERE campus_id = $1 ORDER BY id",
      id,
    ),
  ).toEqual([
    { recipient_id: "a", body: { message: "Missed check-in" } },
    { recipient_id: "b", body: { message: "Promoted" } },
  ]);
}

/** Check that retries across versions leave only the original command and its successor. */
export async function verifyRetry(
  pool: Pool,
  id: string,
  [original, next]: [string, string],
) {
  expect(
    await rows(
      pool,
      "SELECT body FROM receipt WHERE campus_id = $1 ORDER BY version",
      id,
    ),
  ).toEqual([
    {
      body: {
        fingerprint: hash("sha256", original),
        outcomes: [{ id: "holder", status: "checked_in" }],
      },
    },
    { body: { fingerprint: hash("sha256", next), outcomes: [] } },
  ]);
  expect(
    await rows(pool, "SELECT id FROM alert WHERE campus_id = $1", id),
  ).toHaveLength(1);
}
