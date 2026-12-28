# Accessibility

The Relay entry targets **WCAG 2.2 AA**. Run `npm run build` then `npm run e2e`. The projects in `playwright.config.ts` cover 1440 × 900 light, 1280 × 720 dark and 390 × 844 touch in Chromium.

| Need                                       | Implementation                                                                                                            | Evidence in `e2e/entry.spec.ts`                                                                                                                       |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Understand the handoff without the graphic | `public/index.html` gives the Film Club outcome in text. Decorative SVGs are hidden from assistive technology.            | The entry test checks the accessible heading, caption text and role descriptions.                                                                     |
| Navigate by keyboard                       | The skip link targets the named form. `public/styles.css` outlines focused controls. Native buttons follow reading order. | The keyboard test follows Tab and Enter through the skip link, then checks focus and outlines in order at 320 CSS pixels.                             |
| Read and tap on a phone                    | The layout stacks below the desktop breakpoint. The entire role row is a submit button.                                   | The entry test checks overflow, first-screen visibility and a minimum height of 44 CSS pixels. The form tests use taps on touch and Enter on desktop. |
| Use either system theme                    | `public/styles.css` follows the system color preference. No motion or color-coded status is required.                     | The entry test runs axe with WCAG A and AA tags through 2.2 and checks for console and page errors.                                                   |

## Integration boundary

The form posts one URL-encoded field to `/api/demo` with `role=a`, `role=b` or `role=warden`. The native form tests disable JavaScript and intercept the outgoing POST. The integration layer must implement the handler, validate the role and establish the isolated demo session. Until then, the static server returns 404 for that path.

Before claiming conformance, review zoom, keyboard operation and screen-reader announcements manually. After integration, test focus on the destination or error message and confirm that cancellation and stale status are expressed in text.
