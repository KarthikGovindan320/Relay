import type { PoolClient } from "pg";
import type { PlanRequest } from "../src/domain/allocation.js";
import type { Campus } from "../src/domain/campus.js";

/** The live schedule excludes history and grants units only to active bookings. */
export function schedule(
  state: Campus,
): { request: PlanRequest; status: string; enqueue_order?: number }[] {
  return [
    ...state.bookings.map((request) => ({
      request,
      status:
        request.owner === "warden"
          ? "closed"
          : request.checkedIn
            ? "checked_in"
            : "confirmed",
    })),
    ...state.pending.map((request) => ({ request, status: "pending" })),
    ...state.standby.map(({ plan, enqueuedAt }) => ({
      request: plan,
      status: "queued",
      enqueue_order: enqueuedAt,
    })),
  ];
}

/** Rebuild one locked campus in batches so the ledger checks every hold before commit. */
export async function project(
  client: PoolClient,
  id: string,
  state: Campus,
): Promise<void> {
  await client.query("DELETE FROM allocation WHERE campus_id = $1", [id]);
  await client.query("DELETE FROM plan WHERE campus_id = $1", [id]);
  await client.query("DELETE FROM unit WHERE campus_id = $1", [id]);

  const units = [
    ...state.spaces.map(({ id }) => ({ id, kind: "space", resource: id })),
    ...state.inventory.map(({ id, pool }) => ({
      id,
      kind: "gear",
      resource: pool,
    })),
  ];
  await client.query(
    `INSERT INTO unit (campus_id, id, kind, resource_id)
     SELECT $1, id, kind, resource
     FROM jsonb_to_recordset($2) AS u(id text, kind text, resource text)`,
    [id, JSON.stringify(units)],
  );
  await client.query(
    `INSERT INTO plan (campus_id, id, owner_id, request, status, period, enqueue_order)
     SELECT $1, request->>'id', request->>'owner',
            request - ARRAY['unitIds', 'checkInBy', 'checkedIn'], status,
            int8range((request->>'start')::bigint, (request->>'end')::bigint, '[)'),
            enqueue_order
     FROM jsonb_to_recordset($2) AS p(request jsonb, status text, enqueue_order bigint)`,
    [id, JSON.stringify(schedule(state))],
  );

  const holds = state.bookings.map(({ id, space, unitIds }) => ({
    id,
    units: space === null ? unitIds : [space, ...unitIds],
  }));
  await client.query(
    `INSERT INTO allocation (campus_id, plan_id, unit_id, period)
     SELECT p.campus_id, p.id, unnest(h.units), p.period
     FROM jsonb_to_recordset($2) AS h(id text, units text[])
     JOIN plan p ON p.id = h.id AND p.campus_id = $1`,
    [id, JSON.stringify(holds)],
  );
}
