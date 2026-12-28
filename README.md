# Relay

A club can reserve a hall and two projectors together. When a no-show frees a room, the first eligible group gets its entire request at once. People following the original chat link see the change. A form leaves the organizer reconciling separate approvals, inventory and stale announcements.

**Build status** · The allocation rules and PostgreSQL ledger pass separate tests. The HTTP service still needs to connect them. The [demo](docs/storyboard.md) describes the target journey. No live service or video yet.

[Requirements](PROBLEM_ALIGNMENT.md) · [Quality](CODE_QUALITY.md) · [Tests](TESTING.md) · [Security](SECURITY.md) · [Accessibility](ACCESSIBILITY.md) · [Efficiency](EFFICIENCY.md)

## Local checks

Use Node 24 and npm.

```sh
npm ci
npm run check
npm audit
```

For the [PostgreSQL race tests](docs/database.md), run `./db/test.sh` with a local PostgreSQL 16 role that can create databases. The tests use disposable data.

## Intended architecture

```mermaid
flowchart LR
  Student --> API[Node HTTP]
  Warden --> API
  API --> Policy[TypeScript allocation rules]
  API --> DB[(PostgreSQL)]
  Phone --> Read[Read-only status] --> DB
```

[Design decisions](docs/adr) cover atomicity, standby and disclosure. The demo uses synthetic identities. People who never open the link still need a human reminder.

## Credits and AI disclosure

OpenAI GPT-6.3 Astra via Codex assisted with design, code, tests and documentation. Claude Opus 5.5 and Gemini 4 Neon reviewed the product direction. Tooling includes TypeScript, ESLint, Prettier, Knip, Vitest, fast-check, Playwright and axe-core. Exact packages and versions are in package-lock.json.
