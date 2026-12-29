# Accessibility

The Relay entry targets **WCAG 2.2 AA**. Run `npm run build` then `npm run e2e`. The projects in `playwright.config.ts` cover 1440 × 900 light, 1280 × 720 dark and 390 × 844 touch in Chromium.

| Need                                       | Implementation                                                                                                            | Evidence in `e2e/entry.spec.ts`                                                                                                                       |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Understand the handoff without the graphic | `public/index.html` gives the Film Club outcome in text. Decorative SVGs are hidden from assistive technology.            | The entry test checks the accessible heading, caption text and role descriptions.                                                                     |
| Navigate by keyboard                       | The skip link targets the named form. `public/styles.css` outlines focused controls. Native buttons follow reading order. | The keyboard test follows Tab and Enter through the skip link, then checks focus and outlines in order at 320 CSS pixels.                             |
| Read and tap on a phone                    | The layout stacks below the desktop breakpoint. The entire role row is a submit button.                                   | The entry test checks overflow, first-screen visibility and a minimum height of 44 CSS pixels. The form tests use taps on touch and Enter on desktop. |
| Use either system theme                    | `public/styles.css` follows the system color preference. No motion or color-coded status is required.                     | The entry test runs axe with WCAG A and AA tags through 2.2 and checks for console and page errors.                                                   |

## Booking and status

The native forms post directly to the Node service. The browser suite disables JavaScript for the role journeys and follows the redirect. The student, warden and anonymous views are tested with axe across desktop light, desktop dark and mobile. The status page offers manual refresh, an automatic ten-second refresh and a text warning if the network fails.

Manual screen-reader and high-zoom review remain open. Automated checks alone cannot establish conformance.

Shared desks retain focus and edited inputs during updates. A status region announces changes and connection failures. The visible Refresh link and native forms remain usable without scripting.
