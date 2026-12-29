# Code quality

## Trace a booking

1. [The HTTP adapter](server/app.ts) checks the method, origin, form size and duplicate keys. [Access](server/access.ts) handles entry separately from booking commands. Role and campus come from a signed cookie.
2. [Command schemas](src/domain/campus.ts) parse the input before [the clock](server/clock.ts) settles expired plans. A command carries the version the visitor saw.
3. [The store](server/store.ts) locks one campus. It checks for an exact replay before rejecting a stale version. The [domain transition](src/domain/transition.ts) computes the next schedule without database or network access.
4. [The projection](server/schedule.ts) writes allocations for individual units. PostgreSQL checks interval conflicts. A transaction commits the schedule, receipt and notices together or rolls them back together.
5. The redirect reads a committed snapshot. The [public display](server/status.ts) projects counts separately so a link never needs private booking data.

## Change safely

| Change         | Check                                                                                               |
| -------------- | --------------------------------------------------------------------------------------------------- |
| Add a policy   | Keep time and identity explicit. Extend the domain tests with a refusal and success case.           |
| Change storage | Run the [two-client database test](docs/database.md) and verify the loser leaves no partial writes. |
| Add a form     | Use a closed schema, native submission, encoded output and a stale-version test.                    |
| Add a role     | Update access, command authorization and privacy tests in independent browser contexts.             |

Run `npm run check` for formatting, lint, strict type checking, Knip, V8 coverage, build and the compressed asset budget. The [lint configuration](eslint.config.js) limits source complexity to eight, nesting to three levels and functions to three parameters. [Architecture tests](tests/quality.test.ts) reject infrastructure imports in the domain. See [testing](TESTING.md) for database and browser checks outside that command.

The campus lock deliberately serializes even unrelated bookings on the same desk. This makes multi-resource commits easy to reason about at campus scale. No claim of sustained throughput follows from passing the race tests.

The server applies the same version check to roster changes, maintenance and custody. Browser updates can carry a new version into a draft booking. They never silently retarget an approval or return.
