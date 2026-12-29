# Relay

A club can reserve a hall and two projectors together. When a no-show frees a room, the first eligible group gets its entire request at once. People following the original chat link see the change. A form leaves the organizer reconciling separate approvals, inventory and stale announcements.

[Open the live demo](https://relay-standby-639026421453.asia-south1.run.app) · [Video and report](https://drive.google.com/drive/folders/1nNyVapeYFfRt871AFAMFDDvLkuf1bSSs) · [Walkthrough](docs/storyboard.md)

## Book from two devices

Open **Start or join a shared desk**, name it and choose **Create desk**. The schedule starts empty. Open **Invite students** and send each student their own pass privately. On another device, open the same home page and choose **Join desk** with the pass. Request a hall with a camera. Approve it on the warden’s page and check in on the student’s device. Both pages check for updates every four seconds. With JavaScript disabled, use Refresh.

The warden can add named seats up to 100 students, including the two starter seats. Each seat can make three requests during the desk’s 24 hours. Use **Schedule maintenance** to block an empty space without displacing anyone. On new desks, the original warden browser can verify late returns for another 30 days. Keep that browser signed in and use a separate profile for other desks. A pass grants access to its seat until expiry. Use fictional details and share only the read-only status link in group chats.

## Try the standby example

In a separate browser, choose **Admin/Warden** and open **Read-only status** in another tab. Advance 10 minutes. Film Club gets two projectors and the hall while Theatre Club stays on standby. Switch to **Student B** to see the confirmation. Reset with three projectors and replay to see Theatre Club win. Use synthetic data only.

[Requirements](PROBLEM_ALIGNMENT.md) · [Quality](CODE_QUALITY.md) · [Tests](TESTING.md) · [Security](SECURITY.md) · [Accessibility](ACCESSIBILITY.md) · [Efficiency](EFFICIENCY.md)

## Local checks

Use Node 24, npm and PostgreSQL 16 with pg_virtualenv (Debian or Ubuntu, postgresql-common). The HTTP and store tests create disposable clusters. Install Chromium once with `npx playwright install --with-deps chromium`.

```sh
npm ci
npm run check
npm audit
npm run e2e
```

For the [PostgreSQL race tests](docs/database.md), run `./db/test.sh` with a local PostgreSQL 16 role that can create databases. The tests use disposable data.

## Run a local campus

After the checks, start an isolated PostgreSQL database and the compiled server together. Visit http://localhost:8080. Stopping the command removes the temporary cluster.

```sh
pg_virtualenv -v 16 -t bash db/browser.sh
```

For a persistent deployment, apply [the migration](db/001_ledger.sql) once to an empty database. Run the Docker image with PGHOST, PGUSER, PGDATABASE, PGPASSWORD and a random SESSION_SECRET of at least 32 characters. Use HTTPS and keep both secrets outside the image. See [security boundaries](SECURITY.md).

## Architecture

```mermaid
flowchart LR
  Student --> API[Node HTTP]
  Warden --> API
  API --> Policy[TypeScript allocation rules]
  API --> DB[(PostgreSQL)]
  Phone --> Read[Read-only status] --> DB
```

[Design decisions](docs/adr) cover atomicity, standby and disclosure. Every command locks its campus, verifies the version and commits the new schedule, receipt and alerts together. The allocator checks the entire interval. A ten-minute absence is settled on the next request, including a public status refresh. With no traffic, there is no background worker. The live link polls every ten seconds while open. A desk handoff requires a checked-in booking. Until physical return, a loan can outlive its time slot. A pre-existing future reservation can be delayed if its assigned unit is returned late.

The example uses synthetic identities. Shared desks use signed passes and wall-clock time. People who never open the link still need a human reminder.

## Credits and AI disclosure

OpenAI GPT-6.3 Astra via Codex assisted with design, code, tests and documentation. Claude Opus 5.5 and Gemini 4 Neon reviewed the product direction. Claude Opus 5.6, GPT-6.3 Astra and Gemini 4 Neon reviewed the implementation. OpenAI Sound generated the walkthrough narration. Runtime dependencies include node-postgres and Zod. Tooling includes TypeScript, ESLint, Prettier, Knip, Vitest, fast-check, Playwright and axe-core. Exact packages and versions are in package-lock.json.
