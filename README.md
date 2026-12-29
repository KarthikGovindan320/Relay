# Relay

**Relay is a campus booking app for rooms, sports courts and shared equipment.** A club can reserve a venue and the gear it needs in one request. If the first group misses check-in, Relay works out who can actually use the time that’s left.

[Open the live demo](https://relay-standby-639026421453.asia-south1.run.app) · [Video and report](https://drive.google.com/drive/folders/1nNyVapeYFfRt871AFAMFDDvLkuf1bSSs) · [Walkthrough](docs/storyboard.md)

## “Are we still on for six?”

You run Film Club. Eighty people are waiting for an answer. You need Seminar Hall 2 and two projectors for tonight’s screening.

- **Monday · Google Forms.** You request the hall. The receipt says your response was recorded. You still don’t know whether you can announce the screening.
- **6 pm · WhatsApp.** The warden gave the hall to Debate Society. Nobody’s there. You scroll back to find out who asked next. Theatre Club did, but they need three projectors.
- **6:10 pm · Equipment sheet.** A volunteer checks the cupboard. Media Club still has one projector. Two are available. By the time someone confirms both the hall and the gear, how much of the screening slot will be left?

In Relay, the warden has already approved both clubs’ requests. When Debate misses the ten-minute check-in window, Relay checks the queue against the equipment that’s free. **Film Club gets the hall and projectors P1 and P2 together.** Theatre keeps its place. If all three projectors were back, Theatre would get the booking instead.

The campus can keep its WhatsApp group. Share one read-only link there and the next person to open it sees current availability, without a login, student names or check-in codes.

## Try both outcomes in a minute

1. [Open Relay](https://relay-standby-639026421453.asia-south1.run.app) and choose **Admin/Warden**. Open **Read-only status** in a second tab. Two projectors are free.
2. Choose **Advance 10 minutes**, then **Student B**. Look for Film Club’s confirmation and the two equipment tags. The original link now shows zero free.
3. Choose **Reset demo** → **Reset with 3 projectors**. As **Admin/Warden**, advance ten minutes again. Theatre gets the room this time. Reset creates a separate campus, so the first link still describes the original one.

## Book from two devices

Open **Start or join a shared desk**, name it and choose **Create desk**. The schedule starts empty. Open **Invite students** and send each student their own pass privately. On another device, open the same home page and choose **Join desk** with the pass. Request a hall with a camera. Approve it on the warden’s page and check in on the student’s device. Both pages check for updates every four seconds. With JavaScript disabled, use Refresh.

The warden can add named seats up to 100 students, including the two starter seats. Each seat can make three requests during the desk’s 24 hours. Use **Schedule maintenance** to block an empty space without displacing anyone. On new desks, the original warden browser can verify late returns for another 30 days. Keep that browser signed in and use a separate profile for other desks. A pass grants access to its seat until expiry. Use fictional details and share only the read-only status link in group chats.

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
