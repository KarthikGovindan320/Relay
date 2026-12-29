# Testing

npm run coverage runs Vitest with V8 on all TypeScript under src and server. Each of statements, lines, branches and functions must reach 100%. Only declarations and the Node process entry point server/index.ts are excluded. The browser polling tests simulate a network outage, an HTTP error, missing content, a slow response and recovery. tests/interval.test.ts exercises adjacent, overlapping and symmetric intervals. tests/quality.test.ts enforces source boundaries.

Browser projects in playwright.config.ts target light, dark and phone. Run npm run build then npm run e2e against a fresh PostgreSQL cluster. Run `RELAY_URL=https://relay-standby-639026421453.asia-south1.run.app npm run e2e -- e2e/relay.spec.ts` for deployed journeys. These create isolated demo campuses. The suite exercises keyboard entry, anonymous live updates, a change of winner, approval, check-in, gear custody and override alerts.

For parallel checkouts, use `E2E_PORT=4818 npm run e2e` to start a separate server for that build. The [standby suite](tests/standby.test.ts) verifies timeout, replay, eligibility and unit conservation against the [allocation contract](docs/standby.md).

The CI ledger job runs `pg_virtualenv -v 16 ./db/test.sh` in a temporary PostgreSQL cluster. The [two-client proof](docs/database.md#two-client-proof) checks for actual blocking before the first commit, then verifies the losing transaction left no partial allocations. SQL assertions are separate from TypeScript coverage.

The shared-desk journey opens independent browser contexts for staff and a student. It creates a desk, redeems a student pass, submits a venue request and verifies that approval reaches the student without a reload while a draft retains focus. HTTP tests check named and starter seats, staff-only controls, expiration, duplicate fields and method handling. The browser checks cover native forms without JavaScript and axe scans of the expanded entry and authenticated pages.

The [return journey](tests/returns.test.ts) advances a controlled clock through the booking cutoff and final staff expiry. [Roster tests](tests/members.test.ts) redeem 100 distinct passes. [Maintenance checks](tests/maintenance.test.ts) cover adjacent bookings, overlaps, early release and scheduled reopening.
