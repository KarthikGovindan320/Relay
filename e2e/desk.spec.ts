import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

async function create(page: Page) {
  await page.goto("/");
  await page.locator(".access summary").click();
  await page.getByLabel("Desk name").fill("Campus live desk");
  await page.getByRole("button", { name: "Create desk" }).click();
}

test("updates staff and student schedules without reloading or taking focus from a booking draft", async ({
  page,
  browser,
}) => {
  const { colorScheme, isMobile, hasTouch } = test.info().project.use;
  const guest = await browser.newContext({
    viewport: page.viewportSize(),
    colorScheme: colorScheme ?? "light",
    isMobile: isMobile ?? false,
    hasTouch: hasTouch ?? false,
  });
  const student = await guest.newPage();
  const errors: string[] = [];
  for (const tab of [page, student]) {
    tab.on("pageerror", (error) => errors.push(error.message));
    tab.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
  }
  const live = { timeout: 12000 };
  try {
    await create(page);
    await page.getByText("Invite students", { exact: true }).click();
    const pass = await page.getByLabel("Student A pass").inputValue();
    await student.goto("/");
    await student.locator(".access summary").click();
    await student.getByLabel("Private student pass").fill(pass);
    await student.getByRole("button", { name: "Join desk" }).click();
    const title = student.getByLabel("Event title");
    await title.fill("Evening recital");
    await student.locator('[name="pool"]').selectOption("projector");
    await student.locator('[name="quantity"]').selectOption("2");
    await student.getByRole("button", { name: "Request booking" }).click();
    await expect(student.locator("#schedule")).toContainText(
      "Pending approval",
    );
    await title.fill("Second event");
    const recital = page.getByRole("article", { name: "Evening recital" });
    await expect(recital).toBeVisible(live);
    await recital.getByRole("button", { name: "Approve" }).click();
    await expect(student.locator("#schedule")).toContainText("Booked", live);
    await expect(student.locator(".resources")).toContainText("1 of 3 free");
    await expect(student.locator("#sync")).toContainText("Booking confirmed");
    await expect(title).toBeFocused();
    await expect(title).toHaveValue("Second event");
    const audit = await new AxeBuilder({ page: student })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(audit.violations).toEqual([]);
    await recital.getByLabel("Override reason").fill("Lighting repair");
    await recital.getByRole("button", { name: "Override and cancel" }).click();
    await expect(student.locator("#sync")).toContainText(
      "Lighting repair",
      live,
    );
    await expect(student.locator("#schedule")).toContainText("No active plans");
    await expect(student.locator(".resources")).toContainText("3 of 3 free");
    await expect(title).toBeFocused();
    await expect(title).toHaveValue("Second event");
    await student.getByRole("button", { name: "Request booking" }).click();
    await expect(student.locator("#schedule")).toContainText("Second event");
    expect(errors).toEqual([]);
  } finally {
    await guest.close();
  }
});
