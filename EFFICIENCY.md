# Efficiency

| Entry asset                                  | Gzip bytes |
| -------------------------------------------- | ---------: |
| HTML including the original SVG illustration |      3,078 |
| External CSS                                 |      1,595 |
| Browser JavaScript                           |          0 |
| **Total**                                    |  **4,673** |

Measured with Node 24 on the entry build. `npm run check` builds the site and runs `scripts/budget.mjs`, which gzips each file in `dist/public` separately and fails above 100 KiB combined. These are build sizes. HTTP compression and deployed latency have yet to be measured.

- `server/index.ts` reads the HTML and CSS once at startup. `server/routes.ts` serves the stylesheet at a fixed path. `tests/routes.test.ts` checks routing and `e2e/entry.spec.ts` verifies the CSS media type over HTTP.
- `public/index.html` reuses SVG shapes for the chairs, projectors and windows. The entry uses system fonts and a native form. The browser tests exercise all three submissions with JavaScript disabled. The entry adds no dependencies.

For the standby scan, measure queue depth and query plans before increasing demo limits. A campus row lock serializes changes within a demo. Measure lock waits before partitioning by independent resource groups.

## Integrated service

All static assets together cost 10,047 bytes gzipped in the integrated build. Dashboard and status HTML are generated per request and excluded from that static budget. Status readers poll once every ten seconds per open page. At 100 concurrent readers, expect about ten snapshot reads per second before interactive traffic. A deadline triggers a write on access. The demo caps Cloud Run at three instances with four pooled database connections each.

A command rebuilds the small live schedule and appends the new receipts and alerts. Large campus histories would make snapshot reads and full rewrites expensive. At ten times the load, measure lock waits, snapshot size, query latency and database connections. Move historical notices out of the live snapshot and update only changed allocations before increasing the connection limit.

Each shared tab fetches the rendered dashboard four seconds after its previous check completes. At 100 open tabs this approaches 25 requests per second. The roster cap is a functional limit. Sustained throughput at that size is unmeasured.
