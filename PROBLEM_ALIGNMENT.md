# Problem alignment

Dev Duel 2027 · Focus 5 · Shared resources. Evidence and remaining submission checks.

| Requirement                                                                                           | Implementation target                                     | Verification                                                                |
| ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------- | --------------------------------------------------------------------------- |
| Identify one campus workflow and its users. Explain why they would switch.                            | README, storyboard                                        | Follow the organizer, competing student and warden through one disruption   |
| Book rooms, courts and equipment without double bookings                                              | PostgreSQL allocation ledger                              | [Database suite](db/test.sh) covers contention, adjacency and rollback      |
| Handle duplicate entries and misuse                                                                   | Scoped identities, command IDs, daily quotas              | [HTTP replay](tests/app.test.ts) and [policy tests](tests/requests.test.ts) |
| Handle no-shows and users who don't respond                                                           | Ten-minute check-in, First feasible promotion and strikes | [Exact-deadline and queue tests](tests/standby.test.ts)                     |
| Handle overrides and notify displaced users                                                           | Reasoned closure, standby promotion and durable receipt   | [Release and promotion journeys](e2e/relay.spec.ts)                         |
| Work with partial adoption                                                                            | Anonymous status link in the original chat                | [Second browser](e2e/relay.spec.ts), no login or personal fields            |
| Explain limits and failure modes                                                                      | ADRs and README                                           | Review custody, offline and scaling limits                                  |
| Real deployed app with own backend and secure storage                                                 | Node service, PostgreSQL, Cloud Run                       | [Live deployment](https://relay-standby-639026421453.asia-south1.run.app)   |
| Responsive, accessible UI                                                                             | Student, warden and public views                          | Playwright and axe. Manual review remains open.                             |
| Modular documented code, efficient database, version control                                          | Strict TS, migrations, incremental commits                | npm run check and git history                                               |
| Original work after release, credit libraries, disclose AI and use sample identities                  | README and synthetic fixtures                             | Review history, lockfile and public data                                    |
| Register 1–4 people, follow organizer updates                                                         | Team responsibility                                       | Confirm registration and latest notices before submission                   |
| Submit public GitHub source with setup, stack, workflow, architecture and live link                   | README                                                    | Open anonymously and rehearse clean install                                 |
| Show complete workflow in a 2–5 minute video                                                          | Demo storyboard                                           | Check recording duration and playback before Dec 29, 22:00 IST              |
| If shortlisted, demonstrate an edge case and explain design, concurrency, abuse, failure and 10× load | Receipt and ADR walkthrough                               | Each member rehearses before Jan 9                                          |

Wardens can reserve a vacant space for repairs without displacing anyone. [The browser journey](e2e/maintenance.spec.ts) shows a student waiting and then receiving the reopened court. [A separate journey](e2e/members.spec.ts) follows a named third student joining from another browser.
