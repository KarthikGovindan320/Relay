# Efficiency

| Entry asset                                  | Gzip bytes |
| -------------------------------------------- | ---------: |
| HTML including the original SVG illustration |      2,774 |
| External CSS                                 |      1,461 |
| Browser JavaScript                           |          0 |
| **Total**                                    |  **4,235** |

Measured with Node 24 on the entry build. `npm run check` builds the site and runs `scripts/budget.mjs`, which gzips each file in `dist/public` separately and fails above 100 KiB combined. These are build sizes. HTTP compression and deployed latency have yet to be measured.

- `server/index.ts` reads the HTML and CSS once at startup. `server/routes.ts` serves the stylesheet at a fixed path. `tests/routes.test.ts` checks routing and `e2e/entry.spec.ts` verifies the CSS media type over HTTP.
- `public/index.html` reuses SVG shapes for the chairs, projectors and windows. The entry uses system fonts and a native form. The browser tests exercise all three submissions with JavaScript disabled. The entry adds no dependencies.

For the planned standby scan, measure queue depth and query plans before increasing demo limits. A campus row lock serializes changes within a demo. Measure lock waits before partitioning by independent resource groups.
