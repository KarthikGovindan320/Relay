# Relay allocation ledger

Apply [001_ledger.sql](../db/001_ledger.sql) once to an empty PostgreSQL 16 database. The migration runs in a transaction and needs permission to install the trusted `btree_gist` extension. Use a separate owner for migrations. Give the application only the table privileges it needs, including only SELECT and INSERT on history.

```sh
psql -X -v ON_ERROR_STOP=1 -d relay -f db/001_ledger.sql
```

Run `./db/test.sh` from the repository root with Bash and a local PostgreSQL role that can create databases. It connects through `postgres`, creates a uniquely named database from `template0`, runs the migration and tests, then drops that database even on test failure. The script uses standard libpq connection settings. No application server or Node driver is required.

## Command contract

Use one connection for each transaction. Bind values as parameters. Every lookup, update and delete must include the authenticated campus ID. Composite keys prevent cross-campus references. They do not authorize reads.

1. Start `BEGIN` at READ COMMITTED. Run `SELECT version, now_minute, state FROM campus WHERE id = $1 FOR UPDATE` before reading inventory or queue state. Abort on a missing campus. Keep the lock through commit.
2. Look up `receipt` by `(campus_id, command_id)`. For a retry, verify actor and request against the saved result before returning it. Reject mismatched reuse. For a new command compare the locked version with the caller's expected version. Roll back a stale command.
3. Read plans and units. Each `unit.id` is a physical item. Rooms and courts use kind `space` with one unit per resource. Gear uses kind `gear` with one or more units per resource. Form the period with `int8range($1, $2, '[)')` using epoch minutes. Adjacent periods can share a unit.
4. Delete all allocations of a released plan before changing its status or period. Update the replacement plan, clear its queue position and insert every selected unit with the same period. On any failure roll back the entire transaction. SQLSTATE `23P01` from `unit_available` means a conflicting reservation.
5. Run `UPDATE campus SET version = version + 1 WHERE id = $1 RETURNING version` once. Write one private `receipt` with that version, command ID, actor ID and JSON body, then zero or more recipient `alert` rows referencing it. Commit before acknowledging the command.

The application owns request validation, eligibility, bundle completeness, clock advancement and version checks. Store the original resource requirements in `plan.request` and campus-specific metadata in `campus.state`, both JSON objects. Include the request identity and outcome in the receipt body for retries. The database allows allocations only for `confirmed`, `checked_in` and `closed` (maintenance) plans. Pending approvals and queued plans hold nothing. Use the enqueue minute for `enqueue_order` and keep it unchanged on a skip. Equal minutes are ordered by plan ID. A maintenance closure replaces the confirmed booking with a space-only hold for its interval. Reopening releases that hold and runs standby selection in the same transaction.

```sql
SELECT id, request, period FROM plan
WHERE campus_id = $1 AND status = 'queued'
ORDER BY enqueue_order, id;
```

The [ledger tests](../db/tests/ledger.sql) exercise tenant keys, period bounds and adjacency, queue ordering, release and replacement with rollback, duplicate command IDs, and append-only receipts and alerts. The replacement fixture supplies the chosen plan directly. Selection policy belongs to the domain layer.

## Two-client proof

[The runner](../db/test.sh) launches two independent psql clients against the [race fixture](../db/tests/race.sql). Client A inserts a booking and keeps its transaction open. After A signals readiness, client B asks for the same last projector with one minute of overlap. A commits only after `pg_blocking_pids` shows it blocking another backend in the disposable database. An eight-second statement timeout fails the test if contention never occurs.

| Case             | Expected result for B                                                             |
| ---------------- | --------------------------------------------------------------------------------- |
| Campus lock      | Wait for A, read version 1 instead of 0, roll back as stale                       |
| No explicit lock | Insert the court and spare, then fail on the last projector with SQLSTATE `23P01` |

In the second case psql exits on the expected error and PostgreSQL rolls back the open transaction on disconnect. [Post-commit assertions](../db/tests/outcome.sql) use a fresh connection to check that each campus has version 1, one winning plan, its single allocation, one receipt and one alert. Neither the losing plan nor either earlier unit reservation survives.
