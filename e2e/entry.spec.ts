import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const roles = [
  { name: "Student A", value: "a", hint: "Request a booking" },
  { name: "Student B", value: "b", hint: "Join standby" },
  { name: "Admin/Warden", value: "warden", hint: "Review requests" },
];

test("entry loads its own CSS, fits the viewport and passes axe", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));

  const stylesheet = page.waitForResponse("**/styles.css");
  const response = await page.goto("/");
  expect(response?.headers()["content-security-policy"]).toContain(
    "default-src 'self'",
  );
  expect((await stylesheet).headers()["content-type"]).toBe(
    "text/css; charset=utf-8",
  );
  await expect(page.locator("script, style, [style]")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toHaveAccessibleName(
    "Room + gear. One booking.",
  );
  await expect(page.getByRole("figure")).toContainText(
    "Film Club gets the seminar room and both projectors.",
  );
  for (const role of roles) {
    const button = page.getByRole("button", { name: role.name, exact: true });
    await expect(button).toHaveAccessibleDescription(role.hint);
    await expect(button).toBeInViewport({ ratio: 1 });
    expect(
      await button.evaluate((el) => el.clientHeight),
    ).toBeGreaterThanOrEqual(44);
  }
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const audit = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(audit.violations).toEqual([]);
  expect(errors).toEqual([]);
});

test("keyboard reaches each role in order at 320 CSS pixels", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to demo roles" });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("form")).toBeFocused();
  for (const role of roles) {
    await page.keyboard.press("Tab");
    const button = page.getByRole("button", { name: role.name, exact: true });
    await expect(button).toBeFocused();
    await expect(button).toHaveCSS("outline-style", "solid");
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
});

test.describe("native demo form", () => {
  test.use({ javaScriptEnabled: false });
  for (const role of roles) {
    test(`submits only ${role.name} without JavaScript`, async ({
      page,
      isMobile,
    }) => {
      // Integration owns the handler. Observe the browser's actual outgoing form.
      await page.route("**/api/demo", (route) =>
        route.fulfill({ status: 204 }),
      );
      await page.goto("/");
      const request = page.waitForRequest("**/api/demo");
      const button = page.getByRole("button", { name: role.name, exact: true });
      if (isMobile) await button.tap();
      else await button.press("Enter");
      const submission = await request;
      expect(submission.url()).toBe(new URL("/api/demo", page.url()).href);
      expect(submission.method()).toBe("POST");
      expect(submission.headers()["content-type"]).toBe(
        "application/x-www-form-urlencoded",
      );
      expect(submission.postData()).toBe(`role=${role.value}`);
    });
  }
});
