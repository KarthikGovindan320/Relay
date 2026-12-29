import * as ledger from "./store-ledger.js";
import { beforeAll, expect, it, vi } from "vitest";
import type { Pool } from "pg";
import { createStore, type Store } from "../server/store.js";
import { Rejection, type Campus } from "../src/domain/campus.js";
import { seed } from "../src/domain/seed.js";
import { settle } from "../src/domain/standby.js";
import { postgres } from "./postgres.js";

let pool: Pool;
let store: Store;
beforeAll(async () => {
  const cluster = await postgres();
  pool = cluster.pool;
  store = createStore(pool);
  return cluster.stop;
}, 30000);

const meta = {
  actor: "warden",
  commandId: "one",
  version: 0,
  fingerprint: "advance-10",
};
const advance = (state: Campus) => ({
  ...state,
  version: state.version + 1,
  now: state.now + 1,
});

it("persists the entire campus, but only bookings hold physical units", async () => {
  const id = "east";
  const state = seed(100, false);
  state.pending.push({
    id: "pending",
    owner: "b",
    start: 100,
    end: 120,
    space: "seminar",
    pool: null,
    quantity: 0,
  });
  await store.create(id, state);
  expect(await store.read(id)).toEqual(state);
  await ledger.verifySeed(pool, id);
});

it("commits the promotion, clock, receipt and only newly appended alerts together", async () => {
  const id = "promotion";
  const state = seed(100, false);
  state.notices.push({ recipient: "a", message: "Previous" });
  await store.create(id, state);
  await store.create("independent", state);
  const original = await ledger.holds(pool, "independent");
  await store.change(id, meta, (current) => {
    const { bookings, standby, strikes } = settle(
      current,
      current.inventory,
      110,
    );
    return {
      ...current,
      bookings: [...bookings],
      standby: [...standby],
      strikes,
      version: 1,
      now: 110,
      notices: [
        ...current.notices,
        { recipient: "a", message: "Missed check-in" },
        { recipient: "b", message: "Promoted" },
      ],
    };
  });
  expect(await store.read(id)).toMatchObject({
    strikes: [{ id: "holder", owner: "a" }],
  });
  await ledger.verifyPromotion(pool, id, meta);
  expect(await store.read("independent")).toEqual(state);
  expect(await ledger.holds(pool, "independent")).toEqual(original);
});

it("serializes concurrent retries, checks actor and body before stale version, and omits the code", async () => {
  const id = "retry";
  const command = {
    ...meta,
    actor: "a",
    fingerprint: '{"action":"checkin","code":"102938"}',
  };
  await store.create(id, seed(100, true));
  const apply = vi.fn((state: Campus) => ({
    ...advance(state),
    bookings: state.bookings.map((booking) => ({
      ...booking,
      checkedIn: true,
    })),
    notices: [{ recipient: "a", message: "Checked in" }],
  }));
  await Promise.all([
    store.change(id, command, apply),
    store.change(id, command, apply),
  ]);
  await store.change(id, { ...meta, commandId: "later", version: 1 }, advance);
  await store.change(id, command, apply);
  for (const mismatch of [{ actor: "b" }, { fingerprint: "different" }])
    await expect(
      store.change(id, { ...command, ...mismatch }, apply),
    ).rejects.toMatchObject({
      status: 409,
      message: "Command ID already used.",
    });
  expect(apply).toHaveBeenCalledTimes(1);
  expect((await store.read(id))?.version).toBe(2);
  await ledger.verifyRetry(pool, id, [command.fingerprint, meta.fingerprint]);
});

it("accepts only one of two concurrent commands with the same expected version", async () => {
  const id = "race";
  const apply = vi.fn(advance);
  await store.create(id, seed(100, false));
  const results = await Promise.allSettled(
    ["first", "second"].map((commandId) =>
      store.change(id, { ...meta, commandId }, apply),
    ),
  );
  expect(results).toContainEqual({ status: "fulfilled", value: undefined });
  expect(results.find((result) => result.status === "rejected")).toMatchObject({
    reason: { status: 409 },
  });
  expect(apply).toHaveBeenCalledTimes(1);
  expect(await ledger.versions(pool, id)).toEqual([{ version: "1" }]);
});

it("rejects absent campuses, failed commands and invalid version increments", async () => {
  const id = "missing";
  expect(await store.read(id)).toBeNull();
  await expect(store.change(id, meta, advance)).rejects.toMatchObject({
    status: 409,
  });
  const original = seed(100, true);
  await store.create(id, original);
  const denied = new Rejection(403, "Forbidden");
  await expect(
    store.change(id, meta, () => {
      throw denied;
    }),
  ).rejects.toBe(denied);
  await expect(store.change(id, meta, (state) => state)).rejects.toMatchObject({
    status: 409,
  });
  expect(await store.read(id)).toEqual(original);
});

it("rolls back initial and replacement schedules on real exclusion and foreign key failures", async () => {
  const id = "rollback";
  const state = seed(100, true);
  const duplicate = {
    ...state,
    bookings: [
      ...state.bookings,
      ...state.bookings.map((b) => ({ ...b, id: "collision" })),
    ],
  };
  await expect(store.create(id, duplicate)).rejects.toMatchObject({
    status: 409,
  });
  expect(await store.read(id)).toBeNull();

  await store.create(id, state);
  const original = await ledger.holds(pool, id);
  await expect(
    store.change(id, meta, () => advance(duplicate)),
  ).rejects.toMatchObject({ status: 409 });
  await expect(
    store.change(id, meta, (current) => ({ ...advance(current), spaces: [] })),
  ).rejects.toMatchObject({ code: "23503" });
  expect(await store.read(id)).toEqual(state);
  expect(await ledger.holds(pool, id)).toEqual(original);
  await ledger.verifyNoHistory(pool, id);
  await store.change(id, meta, advance);
  expect(await store.read(id)).toEqual(advance(state));
});

it("undoes schedule, version and receipt when the final alert write fails", async () => {
  const id = "alert-failure";
  const initial = seed(100, false);
  await store.create(id, initial);
  const original = await ledger.holds(pool, id);
  await pool.query(
    "ALTER TABLE alert ADD CONSTRAINT reject_test_alert CHECK (campus_id <> 'alert-failure')",
  );
  await expect(
    store.change(id, meta, (current) => ({
      ...advance(current),
      bookings: [],
      notices: [{ recipient: "a", message: "Released" }],
    })),
  ).rejects.toMatchObject({ code: "23514", constraint: "reject_test_alert" });
  expect(await store.read(id)).toEqual(initial);
  expect(await ledger.holds(pool, id)).toEqual(original);
  await ledger.verifyNoHistory(pool, id);
});

it("survives a lost PostgreSQL session in a transaction and accepts the next write", async () => {
  // Only the disposable test cluster runs this trigger, on this fixture's connection.
  await pool.query(`CREATE FUNCTION interrupt_fixture() RETURNS trigger LANGUAGE plpgsql AS $$
 BEGIN
 PERFORM pg_terminate_backend(pg_backend_pid());
 RETURN NEW;
 END $$;
 CREATE TRIGGER interrupt_write BEFORE INSERT ON campus FOR EACH ROW
 WHEN (NEW.id='interrupted') EXECUTE FUNCTION interrupt_fixture()`);
  const state = seed(100, true);
  await expect(store.create("interrupted", state)).rejects.toThrow();
  expect(await store.read("interrupted")).toBeNull();
  await store.create("recovered", state);
  expect(await store.read("recovered")).toEqual(state);
});
