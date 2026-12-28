# Security

The scaffold contains synthetic examples only. tests/quality.test.ts checks tracked environment files and unsafe DOM operations. Deployment requires an HTTP test for each control below.

| Risk                         | Required control                                   | Proof before launch                                   |
| ---------------------------- | -------------------------------------------------- | ----------------------------------------------------- |
| Shared URL grants writes     | Separate opaque read token and scoped demo session | Anonymous mutations denied, public response allowlist |
| Cross-site request or script | Same origin writes, external assets, strict CSP    | HTTP headers and Playwright console                   |
| Flood or malformed input     | Rate limits, body limit, strict schemas            | 429, 413 and 400 tests                                |
| Conflicting changes          | Transaction, version check and append-only receipt | Concurrent clients and rollback test                  |

Demo role selection is only for isolated sample campuses. A real rollout needs institutional identity and independently assigned staff permissions.
